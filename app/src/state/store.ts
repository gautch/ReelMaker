import { create } from 'zustand';
import type { MediaItem } from '../media/mediaTypes';
import { releaseMedia } from '../media/sources';
import type { Peaks } from '../audio/peaks';
import { defaultProject, type Project, type Ratio, type RatioOverride } from '../model/types';

export type NoticeKind = 'success' | 'error' | 'warning';
export type TabId = 'audio' | 'layout' | 'text' | 'background' | 'style' | 'direct' | 'export';
export interface AudioState { fileName: string; duration: number; sampleRate: number; peaks: Peaks; buffer: AudioBuffer }

interface AppState {
  project: Project;
  updateProject: (fn: (p: Project) => Project) => void;
  setOverride: (ratio: Ratio, patch: RatioOverride) => void;
  clearOverride: (ratio: Ratio, keys: (keyof RatioOverride)[]) => void;
  audio: AudioState | null; setAudio: (a: AudioState | null) => void;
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
  media: [],
  addMedia: (items) => set((s) => ({ media: [...s.media, ...items] })),
  removeMedia: (id) => set((s) => {
    releaseMedia(id);
    const mediaId = s.project.background.mediaId === id ? null : s.project.background.mediaId;
    return { media: s.media.filter((m) => m.id !== id), project: { ...s.project, background: { ...s.project.background, mediaId } } };
  }),
  updateMedia: (id, patch) => set((s) => ({ media: s.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
  ratio: '9:16', setRatio: (ratio) => set({ ratio }),
  tab: 'audio', setTab: (tab) => set({ tab }),
  notice: null, noticeKind: 'error', setNotice: (notice, kind = 'error') => set({ notice, noticeKind: notice === null ? 'error' : kind }),
  exporting: false, setExporting: (exporting) => set({ exporting }),
  exportProgress: null, setExportProgress: (exportProgress) => set({ exportProgress }),
  exportAbort: null, setExportAbort: (exportAbort) => set({ exportAbort }),
  exportNames: {}, setExportNames: (exportNames) => set({ exportNames }),
}));
