import { create } from 'zustand';
import type { MediaItem } from '../media/mediaTypes';
import { releaseMedia, retainMedia } from '../media/sources';
import type { Peaks } from '../audio/peaks';
import type { AnalysisResult } from '../analysis/types';
import { formatBpm } from '../analysis/tempoMath';
import { pruneFromPool } from '../cuts/edit';
import { clipWindow } from '../model/clip';
import { defaultProject, type Project, type Tempo, type Ratio, type RatioOverride } from '../model/types';
import type { ViewState } from '../project/schema';
import { bumpStemGeneration } from './stemGeneration';
import { sameStemFiles, stemFilesOf, type StemFiles, type StemId } from '../model/stems';

export type NoticeKind = 'success' | 'error' | 'warning';
export type TabId = 'audio' | 'layout' | 'text' | 'background' | 'style' | 'direct' | 'export';
export interface AudioState { fileName: string; duration: number; sampleRate: number; peaks: Peaks; buffer: AudioBuffer; file: File; handle?: FileSystemFileHandle }

export type AnalysisStatus =
  | { state: 'idle' }
  | { state: 'running'; stage: 'spectrum' | 'stems' | 'tempo' | 'hits' | 'sections'; fraction: number }
  | { state: 'done' }
  | { state: 'failed'; message: string };
export type GridMode = 'none' | 'bars' | 'beats';
export type LaneName = 'kick' | 'snare' | 'hat';
export interface StemState { id: StemId; fileName: string; duration: number; sampleRate: number; buffer: AudioBuffer; peaks: Peaks; file: File; handle?: FileSystemFileHandle }
export type StemsState = Partial<Record<StemId, StemState>>;

interface AppState {
  project: Project;
  updateProject: (fn: (p: Project) => Project) => void;
  setOverride: (ratio: Ratio, patch: RatioOverride) => void;
  clearOverride: (ratio: Ratio, keys: (keyof RatioOverride)[]) => void;
  audio: AudioState | null; setAudio: (a: AudioState | null) => void;
  /** Loaded stems; replacing the mix keeps them, opening a project replaces them. Always a new object on change. */
  stems: StemsState;
  setStem: (id: StemId, s: StemState | null) => void;
  clearStems: () => void;
  /** Whether the timeline shows the stem lanes (view only, not saved). */
  showStemLanes: boolean; setShowStemLanes: (v: boolean) => void;
  media: MediaItem[]; addMedia: (items: MediaItem[]) => void; removeMedia: (id: string) => void;
  updateMedia: (id: string, patch: Partial<Pick<MediaItem, 'tags' | 'inPoint' | 'outPoint'>>) => void;
  ratio: Ratio; setRatio: (r: Ratio) => void;
  tab: TabId; setTab: (t: TabId) => void;
  notice: string | null; noticeKind: NoticeKind; setNotice: (n: string | null, kind?: NoticeKind) => void;
  exporting: boolean; setExporting: (v: boolean) => void;
  exportProgress: { overall: number; label: string; remaining: number | null } | null;
  setExportProgress: (p: { overall: number; label: string; remaining: number | null } | null) => void;
  exportAbort: AbortController | null; setExportAbort: (a: AbortController | null) => void;
  exportNames: Partial<Record<Ratio, string>>; setExportNames: (n: Partial<Record<Ratio, string>>) => void;
  analysis: AnalysisResult | null; setAnalysis: (a: AnalysisResult | null) => void;
  analysisStatus: AnalysisStatus; setAnalysisStatus: (s: AnalysisStatus) => void;
  tempoUserEdited: boolean; setTempoUserEdited: (v: boolean) => void;
  setTempo: (tempo: Tempo | null, userEdited?: boolean) => void;
  beginNewTrack: () => void;
  grid: GridMode; setGrid: (g: GridMode) => void;
  mutedLanes: Record<LaneName, boolean>; toggleLane: (lane: LaneName) => void;
  projectName: string; setProjectName: (n: string) => void;
  /**
   * The project, name, media and stems as of the last open or save. `dirty` is true when any of them differs by
   * reference (kept in sync by a subscription).
   */
  cleanProject: Project | null;
  cleanName: string;
  cleanMedia: MediaItem[];
  /** The File of each stem at the last open or save (not the buffers, which are dropped with the stem). */
  cleanStemFiles: StemFiles;
  dirty: boolean;
  markClean: () => void;
  /** Replaces the session with an opened project in one step; leaves the store clean. */
  applyLoaded: (args: { project: Project; name: string; view: ViewState; audio: AudioState | null; media: MediaItem[]; stems?: StemsState }) => void;
}

const NO_MEDIA: MediaItem[] = [];
const NO_STEMS: StemsState = {};
const NO_STEM_FILES: StemFiles = {};

/** Frees the object URL of a media item that left the session (guarded for environments without it). */
function revokeMediaUrl(item: MediaItem | undefined): void {
  try {
    if (item && item.url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(item.url);
  } catch { /* ignore */ }
}

export const useStore = create<AppState>((set) => ({
  project: defaultProject,
  updateProject: (fn) => set((s) => ({ project: fn(s.project) })),
  setOverride: (ratio, patch) => set((s) => ({
    project: { ...s.project, overrides: { ...s.project.overrides, [ratio]: { ...s.project.overrides[ratio], ...patch } } },
  })),
  clearOverride: (ratio, keys) => set((s) => {
    const next = { ...s.project.overrides[ratio] };
    for (const k of keys) delete next[k];
    const overrides = { ...s.project.overrides };
    if (Object.keys(next).length === 0) delete overrides[ratio]; else overrides[ratio] = next;
    return { project: { ...s.project, overrides } };
  }),
  audio: null, setAudio: (audio) => set({ audio }),
  stems: NO_STEMS,
  setStem: (id, stem) => set((s) => {
    bumpStemGeneration(id);
    if (!stem && !(id in s.stems)) return s;
    const stems = { ...s.stems };
    if (stem) stems[id] = stem; else delete stems[id];
    // A removed stem stops contributing at once (the re-analysis that follows rebuilds the rest).
    if (!stem && s.analysis && id in s.analysis.stemLevels) {
      const stemLevels = { ...s.analysis.stemLevels };
      delete stemLevels[id];
      return { stems, analysis: { ...s.analysis, stemLevels } };
    }
    return { stems };
  }),
  clearStems: () => set((s) => {
    bumpStemGeneration();
    return Object.keys(s.stems).length ? { stems: {}, ...(s.analysis ? { analysis: { ...s.analysis, stemLevels: {} } } : {}) } : s;
  }),
  showStemLanes: true, setShowStemLanes: (showStemLanes) => set({ showStemLanes }),
  media: NO_MEDIA,
  addMedia: (items) => set((s) => ({ media: [...s.media, ...items] })),
  removeMedia: (id) => set((s) => {
    releaseMedia(id);
    revokeMediaUrl(s.media.find((m) => m.id === id));
    const mediaId = s.project.background.mediaId === id ? null : s.project.background.mediaId;
    return { media: s.media.filter((m) => m.id !== id), project: { ...s.project, background: { ...s.project.background, mediaId }, cuts: pruneFromPool(s.project.cuts, id) } };
  }),
  updateMedia: (id, patch) => set((s) => {
    const cur = s.media.find((m) => m.id === id);
    // A patch that changes nothing (for example a tags field blurred without an edit) keeps the array, so the session stays clean.
    if (!cur || (Object.keys(patch) as (keyof typeof patch)[]).every((k) => (k === 'tags' ? JSON.stringify(patch.tags ?? []) === JSON.stringify(cur.tags) : patch[k] === cur[k]))) return s;
    return { media: s.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
  }),
  ratio: '9:16', setRatio: (ratio) => set({ ratio }),
  tab: 'audio', setTab: (tab) => set({ tab }),
  notice: null, noticeKind: 'error', setNotice: (notice, kind = 'error') => set({ notice, noticeKind: notice === null ? 'error' : kind }),
  exporting: false, setExporting: (exporting) => set({ exporting }),
  exportProgress: null, setExportProgress: (exportProgress) => set({ exportProgress }),
  exportAbort: null, setExportAbort: (exportAbort) => set({ exportAbort }),
  exportNames: {}, setExportNames: (exportNames) => set({ exportNames }),
  analysis: null, setAnalysis: (analysis) => set({ analysis }),
  analysisStatus: { state: 'idle' }, setAnalysisStatus: (analysisStatus) => set({ analysisStatus }),
  tempoUserEdited: false, setTempoUserEdited: (tempoUserEdited) => set({ tempoUserEdited }),
  setTempo: (tempo, userEdited = false) => set((s) => {
    let project: Project = { ...s.project, tempo };
    if (s.audio && project.clip.length !== 'full') {
      project = { ...project, clip: { ...project.clip, start: clipWindow(project, s.audio.duration).start } };
    }
    if (tempo && project.text.tempoAuto) project = { ...project, text: { ...project.text, tempo: `${formatBpm(tempo.bpm)} BPM` } };
    return { project, tempoUserEdited: userEdited || s.tempoUserEdited };
  }),
  beginNewTrack: () => set((s) => ({
    analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false,
    project: { ...s.project, tempo: null, text: { ...s.project.text, tempo: defaultProject.text.tempo, tempoAuto: true } },
  })),
  grid: 'bars', setGrid: (grid) => set({ grid }),
  mutedLanes: { kick: false, snare: false, hat: false },
  toggleLane: (lane) => set((s) => ({ mutedLanes: { ...s.mutedLanes, [lane]: !s.mutedLanes[lane] } })),
  projectName: '', setProjectName: (projectName) => set({ projectName }),
  cleanProject: defaultProject,
  cleanName: '',
  cleanMedia: NO_MEDIA,
  cleanStemFiles: NO_STEM_FILES,
  dirty: false,
  markClean: () => set((s) => ({ cleanProject: s.project, cleanName: s.projectName, cleanMedia: s.media, cleanStemFiles: sameStemFiles(s.stems, s.cleanStemFiles) ? s.cleanStemFiles : stemFilesOf(s.stems), dirty: false })),
  applyLoaded: ({ project, name, view, audio, media, stems = {} }) => set((s) => {
    bumpStemGeneration();
    const kept = new Set(media);
    const before = new Set(s.media);
    // release what the opened project drops (or replaces under the same id); ids it brings back may have been released before
    for (const m of s.media) if (!kept.has(m)) { releaseMedia(m.id); revokeMediaUrl(m); }
    for (const m of media) if (!before.has(m)) retainMedia(m.id);
    return {
      project, projectName: name, ratio: view.ratio, grid: view.grid, mutedLanes: { ...view.mutedLanes },
      audio, media, stems,
      analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: project.tempo !== null,
      notice: null, noticeKind: 'error',
      cleanProject: project, cleanName: name, cleanMedia: media, cleanStemFiles: stemFilesOf(stems), dirty: false,
    };
  }),
}));

useStore.subscribe((s) => {
  const dirty = s.project !== s.cleanProject || s.projectName !== s.cleanName || s.media !== s.cleanMedia || !sameStemFiles(s.stems, s.cleanStemFiles);
  if (dirty !== s.dirty) useStore.setState({ dirty });
});
