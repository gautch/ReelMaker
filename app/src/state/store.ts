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
import type { HelpTopicId } from '../help/types';
import { bumpStemGeneration } from './stemGeneration';
import { sameStemFiles, stemFilesOf, type StemFiles, type StemId } from '../model/stems';
import {
  EMPTY_HISTORY, DANGLING_NOTICE, breakMerge, interruptGestures, rebase, record, redo as redoStep, sanitizeMediaRefs, undo as undoStep, type History, type Restored,
} from './history';

export type NoticeKind = 'success' | 'error' | 'warning';
export type TabId = 'audio' | 'layout' | 'text' | 'lyrics' | 'textstyle' | 'motion' | 'background' | 'style' | 'direct' | 'export';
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

export interface EditOpts { label?: string; key?: string; record?: boolean }

/** The tempo change setTempo makes (re-snapped clip start, automatic tempo text), as a pure function. */
export function withTempo(p: Project, tempo: Tempo | null, duration: number | null): Project {
  let project: Project = { ...p, tempo };
  if (duration !== null && project.clip.length !== 'full') project = { ...project, clip: { ...project.clip, start: clipWindow(project, duration).start } };
  if (tempo && project.text.tempoAuto) project = { ...project, text: { ...project.text, tempo: `${formatBpm(tempo.bpm)} BPM` } };
  return project;
}

interface AppState {
  project: Project;
  updateProject: (fn: (p: Project) => Project, opts?: EditOpts) => void;
  setOverride: (ratio: Ratio, patch: RatioOverride, opts?: EditOpts) => void;
  clearOverride: (ratio: Ratio, keys: (keyof RatioOverride)[], opts?: EditOpts) => void;
  /** Undo/redo stacks of project snapshots (session only, not saved). */
  history: History; undo: () => void; redo: () => void; clearHistory: () => void;
  audio: AudioState | null; setAudio: (a: AudioState | null) => void;
  /** Loaded stems; replacing the mix keeps them, opening a project replaces them. Always a new object on change. */
  stems: StemsState;
  setStem: (id: StemId, s: StemState | null) => void;
  clearStems: () => void;
  /** Whether the timeline shows the stem lanes (view only, not saved). */
  showStemLanes: boolean; setShowStemLanes: (v: boolean) => void;
  /** Whether the timeline shows the Markers rows: null means by project type (shown for Reel, hidden for Lyrics). View only, not saved. */
  showMarkers: boolean | null; setShowMarkers: (v: boolean) => void;
  media: MediaItem[]; addMedia: (items: MediaItem[]) => void; removeMedia: (id: string) => void;
  updateMedia: (id: string, patch: Partial<Pick<MediaItem, 'tags' | 'inPoint' | 'outPoint'>>) => void;
  ratio: Ratio; setRatio: (r: Ratio) => void;
  tab: TabId; setTab: (t: TabId) => void;
  /** The Help drawer: view state only (never saved, never in the undo history). */
  helpOpen: boolean; helpTopic: HelpTopicId;
  /** Bumped by every openHelp, so asking for the same topic again scrolls to it again. */
  helpSeq: number;
  /** Whether closing gives focus back to the control that opened Help (false after a pointer click). */
  helpReturnFocus: boolean;
  openHelp: (topic?: HelpTopicId) => void;
  closeHelp: (opts?: { returnFocus?: boolean }) => void;
  toggleHelp: (opts?: { returnFocus?: boolean }) => void;
  notice: string | null; noticeKind: NoticeKind; setNotice: (n: string | null, kind?: NoticeKind) => void;
  /** How many times the user has dismissed a notice; a background job that started before a dismissal keeps its follow-up note to itself. */
  noticeDismissals: number; dismissNotice: () => void;
  exporting: boolean; setExporting: (v: boolean) => void;
  exportProgress: { overall: number; label: string; remaining: number | null } | null;
  setExportProgress: (p: { overall: number; label: string; remaining: number | null } | null) => void;
  exportAbort: AbortController | null; setExportAbort: (a: AbortController | null) => void;
  exportNames: Partial<Record<Ratio, string>>; setExportNames: (n: Partial<Record<Ratio, string>>) => void;
  exportDecodeLine: string | null; setExportDecodeLine: (line: string | null) => void;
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

export const useStore = create<AppState>((set, get) => {
  /** Sets the edited project and records the previous one as an undo step (unless opts.record is false). */
  const commit = (s: AppState, next: Project, opts: EditOpts = {}): Partial<AppState> | AppState => {
    if (next === s.project) return s;
    // An unrecorded edit still ends a merge run, so a later edit of the same field is its own step.
    if (opts.record === false) return { project: next, history: breakMerge(s.history) };
    return { project: next, history: record(s.history, s.project, next, Date.now(), { label: opts.label, key: opts.key, tempoUserEdited: s.tempoUserEdited }) };
  };
  /** Applies an undo/redo result, clearing references to media that has left the session since. */
  const restore = (s: AppState, r: Restored | null): Partial<AppState> | AppState => {
    if (!r) return s;
    const { project, dropped } = sanitizeMediaRefs(r.project, new Set(s.media.map((m) => m.id)));
    const flag = r.tempoUserEdited === undefined ? {} : { tempoUserEdited: r.tempoUserEdited };
    return dropped ? { project, history: r.history, ...flag, notice: DANGLING_NOTICE, noticeKind: 'warning' } : { project, history: r.history, ...flag };
  };
  return {
  project: defaultProject,
  updateProject: (fn, opts) => set((s) => commit(s, fn(s.project), opts)),
  setOverride: (ratio, patch, opts) => set((s) => {
    const cur = s.project.overrides[ratio];
    if ((Object.keys(patch) as (keyof RatioOverride)[]).every((k) => cur !== undefined && k in cur && cur[k] === patch[k])) return s;
    return commit(s, { ...s.project, overrides: { ...s.project.overrides, [ratio]: { ...cur, ...patch } } }, opts);
  }),
  clearOverride: (ratio, keys, opts) => set((s) => {
    const cur = s.project.overrides[ratio];
    if (!cur || !keys.some((k) => k in cur)) return s;
    const next = { ...cur };
    for (const k of keys) delete next[k];
    const overrides = { ...s.project.overrides };
    if (Object.keys(next).length === 0) delete overrides[ratio]; else overrides[ratio] = next;
    return commit(s, { ...s.project, overrides }, opts);
  }),
  history: EMPTY_HISTORY,
  undo: () => { if (get().exporting) return; interruptGestures(); set((s) => restore(s, undoStep(s.history, s.project, s.tempoUserEdited))); },
  redo: () => { if (get().exporting) return; interruptGestures(); set((s) => restore(s, redoStep(s.history, s.project, s.tempoUserEdited))); },
  clearHistory: () => set({ history: EMPTY_HISTORY }),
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
  showMarkers: null, setShowMarkers: (showMarkers) => set({ showMarkers }),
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
  helpOpen: false, helpTopic: 'start', helpSeq: 0, helpReturnFocus: true,
  openHelp: (topic) => set((s) => ({ helpOpen: true, helpTopic: topic ?? s.helpTopic, helpSeq: s.helpSeq + 1 })),
  closeHelp: (opts) => set((s) => (s.helpOpen ? { helpOpen: false, helpReturnFocus: opts?.returnFocus ?? true } : s)),
  toggleHelp: (opts) => { if (get().helpOpen) get().closeHelp(opts); else get().openHelp(); },
  notice: null, noticeKind: 'error', setNotice: (notice, kind = 'error') => set({ notice, noticeKind: notice === null ? 'error' : kind }),
  noticeDismissals: 0, dismissNotice: () => set((s) => ({ notice: null, noticeKind: 'error', noticeDismissals: s.noticeDismissals + 1 })),
  exporting: false, setExporting: (exporting) => set({ exporting }),
  exportProgress: null, setExportProgress: (exportProgress) => set({ exportProgress }),
  exportAbort: null, setExportAbort: (exportAbort) => set({ exportAbort }),
  exportNames: {}, setExportNames: (exportNames) => set({ exportNames }),
  exportDecodeLine: null, setExportDecodeLine: (exportDecodeLine) => set({ exportDecodeLine }),
  analysis: null, setAnalysis: (analysis) => set({ analysis }),
  analysisStatus: { state: 'idle' }, setAnalysisStatus: (analysisStatus) => set({ analysisStatus }),
  tempoUserEdited: false, setTempoUserEdited: (tempoUserEdited) => set({ tempoUserEdited }),
  setTempo: (tempo, userEdited = false) => set((s) => {
    const old = s.project.tempo;
    // A user edit to the tempo already in place changes nothing (no step, same project); it still marks the tempo as the user's.
    if (userEdited && (old === tempo || (old !== null && tempo !== null && old.bpm === tempo.bpm && old.offset === tempo.offset))) {
      return s.tempoUserEdited ? s : { tempoUserEdited: true };
    }
    const apply = (p: Project) => withTempo(p, tempo, s.audio ? s.audio.duration : null);
    const project = apply(s.project);
    // A user edit is an undo step; the analysis tempo is rebased into every snapshot so undo never brings back the old one.
    const history = userEdited ? record(s.history, s.project, project, Date.now(), { label: 'Changed tempo', tempoUserEdited: s.tempoUserEdited }) : rebase(s.history, apply);
    return { project, history, tempoUserEdited: userEdited || s.tempoUserEdited };
  }),
  beginNewTrack: () => set((s) => ({
    analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false, history: EMPTY_HISTORY,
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
      history: EMPTY_HISTORY,
    };
  }),
  };
});

useStore.subscribe((s) => {
  const dirty = s.project !== s.cleanProject || s.projectName !== s.cleanName || s.media !== s.cleanMedia || !sameStemFiles(s.stems, s.cleanStemFiles);
  if (dirty !== s.dirty) useStore.setState({ dirty });
});
