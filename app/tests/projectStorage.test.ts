import { describe, it, expect, vi, afterEach } from 'vitest';
import { memoryKV, type KV } from '../src/project/kv';
import { createHandleStore, handleKey, readWithPermission } from '../src/project/handles';
import { createDraftStore } from '../src/project/draft';

const failing = (): KV => ({
  get: () => Promise.reject(new Error('x')), set: () => Promise.reject(new Error('x')),
  delete: () => Promise.reject(new Error('x')), keys: () => Promise.reject(new Error('x')),
});
afterEach(() => { vi.useRealTimers(); });

describe('memoryKV', () => {
  it('stores, lists and deletes', async () => {
    const kv = memoryKV();
    await kv.set('a', 1); await kv.set('b', 2);
    expect(await kv.get('a')).toBe(1);
    expect((await kv.keys()).sort()).toEqual(['a', 'b']);
    await kv.delete('a');
    expect(await kv.get('a')).toBeUndefined();
  });
});

describe('handle store', () => {
  it('keys by NFC-normalised, lower-cased name and size', () => {
    expect(handleKey('A.WAV', 5)).toBe('h:a.wav|5');
    expect(handleKey('Cafe\u0301.wav', 5)).toBe(handleKey('Caf\u00e9.wav', 5));
  });
  it('round trips and reports absence as null', async () => {
    const s = createHandleStore(memoryKV());
    const h = { kind: 'file' };
    await s.put('Song.wav', 10, h);
    expect(await s.get('song.WAV', 10)).toBe(h);
    expect(await s.get('song.wav', 11)).toBeNull();
  });
  it('never throws when storage fails', async () => {
    const s = createHandleStore(failing());
    await expect(s.put('a', 1, {})).resolves.toBeUndefined();
    await expect(s.get('a', 1)).resolves.toBeNull();
  });
});

describe('readWithPermission', () => {
  const fileObj = { name: 'a' } as unknown as File;
  it('reads when permission is granted', async () => {
    const h = { queryPermission: async () => 'granted', getFile: async () => fileObj };
    expect(await readWithPermission(h)).toBe(fileObj);
  });
  it('asks once when the state is prompt, and returns null when denied', async () => {
    let asked = 0;
    const denied = { queryPermission: async () => 'prompt', requestPermission: async () => { asked++; return 'denied'; }, getFile: async () => fileObj };
    expect(await readWithPermission(denied)).toBeNull();
    expect(asked).toBe(1);
    const allowed = { queryPermission: async () => 'prompt', requestPermission: async () => 'granted', getFile: async () => fileObj };
    expect(await readWithPermission(allowed)).toBe(fileObj);
  });
  it('returns null for garbage and for a handle whose file is gone', async () => {
    expect(await readWithPermission(null)).toBeNull();
    expect(await readWithPermission({})).toBeNull();
    const gone = { queryPermission: async () => 'granted', getFile: async () => { throw new Error('NotFound'); } };
    expect(await readWithPermission(gone)).toBeNull();
  });
});

describe('draft store', () => {
  const payload = (savedAt: number, name = 'p') => ({ savedAt, name, file: { app: 'mvt' } });
  it('debounces: only the last scheduled draft is written, after the delay', async () => {
    vi.useFakeTimers();
    const kv = memoryKV();
    const d = createDraftStore(kv, 'tabA', { delayMs: 2000, now: () => 1000 });
    const build = vi.fn(() => payload(1000, 'first'));
    d.schedule(build);
    await vi.advanceTimersByTimeAsync(1500);
    d.schedule(() => payload(1000, 'second'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(await kv.get('draft:tabA')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(600);
    expect((await kv.get('draft:tabA') as { name: string }).name).toBe('second');
    expect(build).not.toHaveBeenCalled();
  });
  it('latest picks the most recent draft across tabs; discardAll removes all', async () => {
    const kv = memoryKV();
    await kv.set('draft:old', payload(1, 'old'));
    await kv.set('draft:new', payload(9, 'new'));
    await kv.set('other', 5);
    const d = createDraftStore(kv, 'me', { now: () => 10 });
    expect((await d.latest())!.name).toBe('new');
    await d.discardAll();
    expect(await d.latest()).toBeNull();
    expect(await kv.get('other')).toBe(5);
  });
  it('clearMine deletes this tab only and cancels a pending write', async () => {
    vi.useFakeTimers();
    const kv = memoryKV();
    await kv.set('draft:other', payload(5, 'other'));
    const d = createDraftStore(kv, 'me', { delayMs: 100 });
    d.schedule(() => payload(7, 'mine'));
    await d.clearMine();
    await vi.advanceTimersByTimeAsync(500);
    expect(await kv.get('draft:me')).toBeUndefined();
    expect(await kv.get('draft:other')).toBeDefined();
  });
  it('forget removes the drafts with that timestamp from other tabs only', async () => {
    const kv = memoryKV();
    await kv.set('draft:old', payload(4, 'old'));
    await kv.set('draft:keep', payload(6, 'keep'));
    await kv.set('draft:me', payload(4, 'mine'));
    const d = createDraftStore(kv, 'me');
    await d.forget(payload(4));
    expect(await kv.get('draft:old')).toBeUndefined();
    expect(await kv.get('draft:keep')).toBeDefined();
    expect(await kv.get('draft:me')).toBeDefined();
  });
  it('skips the write when the build returns null at fire time', async () => {
    const kv = memoryKV();
    const d = createDraftStore(kv, 'me', { delayMs: 60000 });
    d.schedule(() => null);
    await d.flush();
    expect(await kv.get('draft:me')).toBeUndefined();
  });
  it('has reports whether a draft with that timestamp is stored', async () => {
    const kv = memoryKV();
    await kv.set('draft:x', payload(4));
    const d = createDraftStore(kv, 'me');
    expect(await d.has(payload(4))).toBe(true);
    expect(await d.has(payload(5))).toBe(false);
    expect(await createDraftStore(failing(), 'me').has(payload(4))).toBe(false);
  });
  it('flush writes immediately', async () => {
    const kv = memoryKV();
    const d = createDraftStore(kv, 'me', { delayMs: 60000 });
    d.schedule(() => payload(3, 'now'));
    await d.flush();
    expect((await kv.get('draft:me') as { name: string }).name).toBe('now');
  });
  it('never throws when storage fails', async () => {
    const d = createDraftStore(failing(), 'me', { delayMs: 1 });
    d.schedule(() => payload(1));
    await expect(d.flush()).resolves.toBeUndefined();
    await expect(d.latest()).resolves.toBeNull();
    await expect(d.clearMine()).resolves.toBeUndefined();
    await expect(d.discardAll()).resolves.toBeUndefined();
    await expect(d.forget(payload(1))).resolves.toBeUndefined();
  });
  it('latest skips malformed values, a failing get and a NaN savedAt', async () => {
    const kv = memoryKV();
    await kv.set('draft:str', 'junk'); await kv.set('draft:nul', null);
    await kv.set('draft:nan', { savedAt: Number.NaN, name: 'nan', file: {} });
    await kv.set('draft:inf', { savedAt: Infinity, name: 'inf', file: {} });
    await kv.set('draft:bad', payload(8, 'bad')); await kv.set('draft:good', payload(7, 'good'));
    const flaky: KV = { ...kv, get: (k) => (k === 'draft:bad' ? Promise.reject(new Error('x')) : kv.get(k)) };
    const d = createDraftStore(flaky, 'me', { now: () => 10 });
    expect((await d.latest())!.name).toBe('good');
  });
  it('latest deletes drafts older than 14 days and keeps only the newest 10', async () => {
    const DAY = 86400000;
    const kv = memoryKV();
    const now = 100 * DAY;
    await kv.set('draft:ancient', payload(now - 15 * DAY, 'ancient'));
    for (let i = 0; i < 12; i++) await kv.set(`draft:n${i}`, payload(now - i * 1000, `n${i}`));
    const d = createDraftStore(kv, 'me', { now: () => now });
    expect((await d.latest())!.name).toBe('n0');
    const left = (await kv.keys()).sort();
    expect(left).toHaveLength(10);
    expect(left).not.toContain('draft:ancient');
    expect(left).not.toContain('draft:n10');
    expect(left).not.toContain('draft:n11');
    expect(left).toContain('draft:n9');
  });
  it('latest returns null when every draft is expired', async () => {
    const kv = memoryKV();
    await kv.set('draft:old', payload(1, 'old'));
    expect(await createDraftStore(kv, 'me', { now: () => 15 * 86400000 }).latest()).toBeNull();
    expect(await kv.get('draft:old')).toBeUndefined();
  });
  it('a failing storage write from the timer causes no unhandled rejection', async () => {
    vi.useFakeTimers();
    const seen: unknown[] = [];
    const onRej = (e: unknown) => { seen.push(e); };
    const proc = (globalThis as unknown as { process: { on(e: string, f: (x: unknown) => void): void; off(e: string, f: (x: unknown) => void): void } }).process;
    proc.on('unhandledRejection', onRej);
    const d = createDraftStore(failing(), 'me', { delayMs: 10 });
    d.schedule(() => payload(1));
    await vi.advanceTimersByTimeAsync(50);
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 5));
    proc.off('unhandledRejection', onRej);
    expect(seen).toEqual([]);
  });
});
