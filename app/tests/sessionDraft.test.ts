import { describe, it, expect, vi, afterEach } from 'vitest';
import { create } from 'zustand';
import { memoryKV } from '../src/project/kv';
import { createDraftStore } from '../src/project/draft';
import { watchSessionDraft, isSessionDirty, type DraftWatchState } from '../src/ui/sessionDraft';
import { defaultProject } from '../src/model/types';
import { stemFilesOf } from '../src/model/stems';

const NO_MEDIA: never[] = [];
const NO_STEMS = {};
const DRUMS = new File(['x'], 'drums.wav');

function setup() {
  const base: DraftWatchState = {
    projectName: '', project: defaultProject, ratio: '9:16', grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false },
    audio: null, media: NO_MEDIA, exporting: false, cleanProject: defaultProject, cleanName: '', cleanMedia: NO_MEDIA,
    stems: NO_STEMS, cleanStemFiles: {},
  };
  const store = create<DraftWatchState>(() => base);
  const kv = memoryKV();
  const drafts = createDraftStore(kv, 'me', { delayMs: 2000 });
  const build = vi.fn((s: DraftWatchState) => ({ savedAt: 1, name: s.projectName, file: { name: s.projectName } }));
  const unsub = watchSessionDraft(store, drafts, build);
  const edit = (name: string) => store.setState({ projectName: name });
  const markClean = () => store.setState((s) => ({ cleanProject: s.project, cleanName: s.projectName, cleanMedia: s.media, cleanStemFiles: stemFilesOf(s.stems) }));
  return { store, kv, build, unsub, edit, markClean };
}

afterEach(() => { vi.useRealTimers(); });

describe('watchSessionDraft', () => {
  it('writes once, about two seconds after the last change', async () => {
    vi.useFakeTimers();
    const { kv, build, edit } = setup();
    edit('a');
    await vi.advanceTimersByTimeAsync(1000);
    edit('ab');
    await vi.advanceTimersByTimeAsync(1900);
    expect(await kv.get('draft:me')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect((await kv.get('draft:me') as { name: string }).name).toBe('ab');
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('ignores changes outside project, media, track and name', async () => {
    vi.useFakeTimers();
    const { store, kv } = setup();
    store.setState({ ratio: '16:9', grid: 'none' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('pauses while exporting and drafts the change when the export ends', async () => {
    vi.useFakeTimers();
    const { store, kv, edit } = setup();
    store.setState({ exporting: true });
    edit('during');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await kv.get('draft:me')).toBeUndefined();
    store.setState({ exporting: false });
    await vi.advanceTimersByTimeAsync(2100);
    expect((await kv.get('draft:me') as { name: string }).name).toBe('during');
  });

  it('does not write a draft scheduled before an export that is running at fire time', async () => {
    vi.useFakeTimers();
    const { store, kv, edit } = setup();
    edit('x');
    store.setState({ exporting: true });
    await vi.advanceTimersByTimeAsync(2100);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('a clean baseline (open, save, tempo settling) clears the pending and stored draft', async () => {
    vi.useFakeTimers();
    const { kv, edit, markClean } = setup();
    edit('x');
    await vi.advanceTimersByTimeAsync(2100);
    expect(await kv.get('draft:me')).toBeDefined();
    edit('y');
    markClean();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('applyLoaded-style change (project and baseline together) schedules nothing', async () => {
    vi.useFakeTimers();
    const { store, kv } = setup();
    const p = { ...defaultProject, accent: '#111111' };
    store.setState({ project: p, cleanProject: p, projectName: 'opened', cleanName: 'opened' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('skips the write when the session is clean at fire time', async () => {
    vi.useFakeTimers();
    const { store, kv, edit } = setup();
    edit('x');
    // back to the baseline value without moving the baseline
    store.setState({ projectName: '' });
    await vi.advanceTimersByTimeAsync(2100);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('keeps a pending draft when only part of the session was saved', async () => {
    vi.useFakeTimers();
    const { store, kv, edit } = setup();
    edit('saved');
    const snap = store.getState();
    edit('edited during the write');
    store.setState({ cleanProject: snap.project, cleanName: snap.projectName, cleanMedia: snap.media });
    await vi.advanceTimersByTimeAsync(2100);
    expect((await kv.get('draft:me') as { name: string }).name).toBe('edited during the write');
  });

  it('stops after unsubscribe', async () => {
    vi.useFakeTimers();
    const { kv, edit, unsub } = setup();
    unsub();
    edit('x');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await kv.get('draft:me')).toBeUndefined();
  });

  it('isSessionDirty compares project, name and media by reference', () => {
    const { store } = setup();
    expect(isSessionDirty(store.getState())).toBe(false);
    store.setState({ media: [] });
    expect(isSessionDirty(store.getState())).toBe(true);
  });

  it('isSessionDirty counts a stems-only change', () => {
    const { store } = setup();
    store.setState({ stems: { drums: { file: DRUMS } } });
    expect(isSessionDirty(store.getState())).toBe(true);
    store.setState((s) => ({ cleanStemFiles: stemFilesOf(s.stems) }));
    expect(isSessionDirty(store.getState())).toBe(false);
  });

  it('drafts a stems-only change and clears it when the stems baseline moves', async () => {
    vi.useFakeTimers();
    const { store, kv, markClean } = setup();
    store.setState({ stems: { drums: { file: DRUMS } } });
    await vi.advanceTimersByTimeAsync(2100);
    expect(await kv.get('draft:me')).toBeDefined();
    markClean();
    await vi.advanceTimersByTimeAsync(100);
    expect(await kv.get('draft:me')).toBeUndefined();
  });
});
