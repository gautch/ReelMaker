import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ kv: null as null | import('../src/project/kv').KV }));

vi.mock('../src/audio/transport', () => ({ transport: { load: vi.fn(), pause: vi.fn(), unload: vi.fn() } }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));
vi.mock('../src/project/kv', async (orig) => {
  const actual = await orig<typeof import('../src/project/kv')>();
  h.kv = actual.memoryKV();
  return { ...actual, idbKV: () => h.kv };
});
vi.mock('../src/project/files', async (orig) => ({ ...(await orig<typeof import('../src/project/files')>()), finishOpen: vi.fn() }));

import { completeOpen, draftStore, startSessionDraft, useProjectFlow } from '../src/ui/projectActions';
import { finishOpen, type Resolution } from '../src/project/files';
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
});
