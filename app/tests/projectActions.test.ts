import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ kv: null as null | import('../src/project/kv').KV }));

vi.mock('../src/audio/transport', () => ({ transport: { load: vi.fn(), pause: vi.fn(), unload: vi.fn() } }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));
vi.mock('../src/project/kv', async (orig) => {
  const actual = await orig<typeof import('../src/project/kv')>();
  h.kv = actual.memoryKV();
  return { ...actual, idbKV: () => h.kv };
});
vi.mock('../src/project/files', async (orig) => ({ ...(await orig<typeof import('../src/project/files')>()), finishOpen: vi.fn(), saveProjectFile: vi.fn() }));

import { completeOpen, draftStore, handleStore, saveProject, startSessionDraft, useProjectFlow } from '../src/ui/projectActions';
import { finishOpen, saveProjectFile, type Resolution } from '../src/project/files';
import { defaultProject } from '../src/model/types';
import { useStore } from '../src/state/store';
import type { FileRef } from '../src/project/schema';

const kv = () => h.kv!;
const file = (name: string, size: number): File => ({ name, size, type: 'x', lastModified: 1 } as unknown as File);
const view = { ratio: '9:16', grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false } } as never;
const ref = (id: string, role: 'track' | 'media'): FileRef => ({ id, role, name: `${id}.x`, size: 1, type: 'x', lastModified: 1, ...(role === 'media' ? { kind: 'image' as const } : {}) });
const loaded = (files: FileRef[] = []) => ({ ok: true as const, name: 'P', project: defaultProject, files, view });
const resolution = (over: Partial<Resolution> = {}): Resolution => ({ audio: null, media: new Map(), unresolved: [], sizeMismatch: new Map(), ...over });
const old = { savedAt: 5, name: 'old', file: { app: 'mvt' } };
const flow = () => useProjectFlow.getState();

// A finishOpen stand-in that installs a restored project the way applyLoaded does (clean baseline included).
const fakeApply = (ok: boolean) => vi.mocked(finishOpen).mockImplementation(async () => {
  if (ok) useStore.getState().applyLoaded({ project: { ...defaultProject, accent: '#112233' }, name: 'Restored', view, audio: null, media: [] });
  return ok;
});

describe('completeOpen', () => {
  let stop: () => void;
  beforeEach(async () => {
    for (const k of await kv().keys()) await kv().delete(k);
    useStore.setState({ ...useStore.getState(), project: defaultProject, projectName: '', media: [] });
    useStore.getState().markClean();
    useProjectFlow.setState({ relink: null, busy: false, savedOnce: false, fileHandle: undefined });
    stop = startSessionDraft();
  });
  afterEach(() => { stop(); vi.clearAllMocks(); });

  it('a successful draft restore leaves the session dirty with a draft under this tab and none under the old one', async () => {
    await kv().set('draft:oldtab', old);
    fakeApply(true);
    expect(await completeOpen(loaded(), resolution(), { template: false }, undefined, old)).toBe(true);
    await Promise.resolve();
    expect(useStore.getState().dirty).toBe(true);
    const mine = (await kv().keys()).filter((k) => k !== 'draft:oldtab' && k.startsWith('draft:'));
    expect(mine).toHaveLength(1);
    expect((await kv().get(mine[0]) as { name: string }).name).toBe('Restored');
    expect(await kv().get('draft:oldtab')).toBeUndefined();
  });

  it('a failed open clears nothing and keeps the old draft', async () => {
    await kv().set('draft:oldtab', old);
    await draftStore.schedule(() => ({ savedAt: 9, name: 'mine', file: {} }));
    await draftStore.flush();
    const mineKey = (await kv().keys()).find((k) => k !== 'draft:oldtab')!;
    fakeApply(false);
    expect(await completeOpen(loaded(), resolution(), { template: false }, undefined, old)).toBe(false);
    expect(await kv().get('draft:oldtab')).toBeDefined();
    expect(await kv().get(mineKey)).toBeDefined();
    expect(flow().fileHandle).toBeUndefined();
  });

  it('a plain open ends clean with no draft and remembers the handle', async () => {
    await draftStore.schedule(() => ({ savedAt: 9, name: 'mine', file: {} }));
    await draftStore.flush();
    const handle = { name: 'f' } as unknown as FileSystemFileHandle;
    fakeApply(true);
    expect(await completeOpen(loaded(), resolution(), { template: false }, handle)).toBe(true);
    await Promise.resolve();
    expect(useStore.getState().dirty).toBe(false);
    expect((await kv().keys()).filter((k) => k.startsWith('draft:'))).toEqual([]);
    expect(flow().fileHandle).toBe(handle);
  });

  it('drops the save handle for a template open and for a lossy open', async () => {
    const handle = { name: 'f' } as unknown as FileSystemFileHandle;
    fakeApply(true);
    await completeOpen(loaded(), resolution(), { template: true }, handle);
    expect(flow().fileHandle).toBeUndefined();
    // a media ref that was skipped
    await completeOpen(loaded([ref('a', 'media')]), resolution(), { template: false }, handle);
    expect(flow().fileHandle).toBeUndefined();
    // a track of another size
    await completeOpen(loaded([ref('track', 'track')]), resolution({ audio: { file: file('track.x', 2) } }), { template: false }, handle);
    expect(flow().fileHandle).toBeUndefined();
    // everything matched
    await completeOpen(loaded([ref('track', 'track')]), resolution({ audio: { file: file('track.x', 1) } }), { template: false }, handle);
    expect(flow().fileHandle).toBe(handle);
  });

  it('drops the save handle after a skipped or undecodable stem, keeps it when the stem came back', async () => {
    const handle = { name: 'f' } as unknown as FileSystemFileHandle;
    const stemRef: FileRef = { id: 'stem:drums', role: 'stem', stem: 'drums', name: 'drums.x', size: 1, type: 'x', lastModified: 1 };
    const drums = { id: 'drums' as const, fileName: 'drums.x', duration: 1, sampleRate: 44100, buffer: {} as AudioBuffer, peaks: {} as never, file: file('drums.x', 1) };
    const applyWith = (stems: object) => vi.mocked(finishOpen).mockImplementation(async () => {
      useStore.getState().applyLoaded({ project: defaultProject, name: 'P', view, audio: null, media: [], stems: stems as never });
      return true;
    });
    // skipped
    applyWith({});
    await completeOpen(loaded([stemRef]), resolution(), { template: false }, handle);
    expect(flow().fileHandle).toBeUndefined();
    // resolved but could not be decoded (not in the store)
    await completeOpen(loaded([stemRef]), resolution({ stems: new Map([['drums', { file: file('drums.x', 1) }]]) }), { template: false }, handle);
    expect(flow().fileHandle).toBeUndefined();
    // loaded
    applyWith({ drums });
    await completeOpen(loaded([stemRef]), resolution({ stems: new Map([['drums', { file: file('drums.x', 1) }]]) }), { template: false }, handle);
    expect(flow().fileHandle).toBe(handle);
  });
});

describe('saveProject and stems', () => {
  const stem = (id: 'drums' | 'bass') => ({ id, fileName: `${id}.wav`, duration: 60, sampleRate: 44100, buffer: {} as AudioBuffer, peaks: {} as never, file: file(`${id}.wav`, 1) });
  const handle = { name: 'p.json' } as unknown as FileSystemFileHandle;
  beforeEach(() => {
    useStore.setState({ ...useStore.getState(), project: defaultProject, projectName: 'P', media: [], stems: {}, audio: null, exporting: false });
    useStore.getState().markClean();
    useProjectFlow.setState({ relink: null, busy: false, savedOnce: true, fileHandle: handle });
  });
  afterEach(() => { vi.clearAllMocks(); });

  it('a stem added while the save is writing stays unsaved', async () => {
    useStore.getState().setStem('bass', stem('bass'));
    const written = useStore.getState().stems;
    vi.mocked(saveProjectFile).mockImplementation(async () => {
      useStore.getState().setStem('drums', stem('drums'));
      return { handle, name: 'p.json' };
    });
    await saveProject(false);
    const s = useStore.getState();
    expect(s.cleanStemFiles).toEqual({ bass: written.bass!.file });
    expect(s.dirty).toBe(true);
  });

  it('remembers the handles of the saved stems', async () => {
    const sh = { name: 'bass.wav', kind: 'file' } as unknown as FileSystemFileHandle;
    useStore.getState().setStem('bass', { ...stem('bass'), handle: sh });
    vi.mocked(saveProjectFile).mockImplementation(async () => ({ handle, name: 'p.json' }));
    await saveProject(false);
    expect(await handleStore.get('bass.wav', 1)).toBe(sh);
  });

  it('a project edit during the save still takes the written stems as clean', async () => {
    useStore.getState().setStem('bass', stem('bass'));
    const written = useStore.getState().stems;
    vi.mocked(saveProjectFile).mockImplementation(async () => {
      useStore.getState().updateProject((p) => ({ ...p, accent: '#abcdef' }));
      return { handle, name: 'p.json' };
    });
    await saveProject(false);
    const s = useStore.getState();
    expect(s.cleanStemFiles).toEqual({ bass: written.bass!.file });
    expect(s.stems).toBe(written);
    expect(s.dirty).toBe(true);
    expect(s.cleanProject).not.toBe(s.project);
  });
});
