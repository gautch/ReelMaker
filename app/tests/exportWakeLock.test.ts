import { describe, expect, it, vi } from 'vitest';
import { acquireWakeLock, shouldWarnKeepAwake, type WakeDeps } from '../src/export/wakeLock';

function fakeSentinel() {
  let onRelease: (() => void) | null = null;
  return {
    release: vi.fn(async () => {}),
    addEventListener: (_t: 'release', fn: () => void) => { onRelease = fn; },
    fire: () => onRelease?.(),
  };
}

function fakeDoc() {
  const listeners = new Set<() => void>();
  return {
    visibilityState: 'visible',
    addEventListener: vi.fn((_t: 'visibilitychange', fn: () => void) => { listeners.add(fn); }),
    removeEventListener: vi.fn((_t: 'visibilitychange', fn: () => void) => { listeners.delete(fn); }),
    listeners,
    emit() { for (const fn of [...listeners]) fn(); },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('acquireWakeLock', () => {
  it('holds a screen lock and releases it on release()', async () => {
    const s = fakeSentinel();
    const request = vi.fn(async () => s);
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc: fakeDoc() });
    expect(request).toHaveBeenCalledWith('screen');
    expect(h.held).toBe(true);
    await h.release();
    expect(s.release).toHaveBeenCalled();
    expect(h.held).toBe(false);
  });

  it('reports held false when the request is refused, without throwing', async () => {
    const h = await acquireWakeLock({ nav: { wakeLock: { request: async () => { throw new Error('denied'); } } }, doc: fakeDoc() });
    expect(h.held).toBe(false);
    await expect(h.release()).resolves.toBeUndefined();
  });

  it('reports held false when the API is missing', async () => {
    const h = await acquireWakeLock({ nav: {}, doc: fakeDoc() });
    expect(h.held).toBe(false);
    await expect(h.release()).resolves.toBeUndefined();
  });

  it('held becomes false when the browser releases the sentinel', async () => {
    const s = fakeSentinel();
    const h = await acquireWakeLock({ nav: { wakeLock: { request: async () => s } }, doc: fakeDoc() });
    s.fire();
    expect(h.held).toBe(false);
  });

  it('re-requests when the tab becomes visible again', async () => {
    const s1 = fakeSentinel(); const s2 = fakeSentinel();
    const request = vi.fn().mockResolvedValueOnce(s1).mockResolvedValueOnce(s2);
    const doc = fakeDoc();
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc } as WakeDeps);
    doc.visibilityState = 'hidden'; s1.fire(); doc.emit();
    expect(request).toHaveBeenCalledTimes(1);
    expect(h.held).toBe(false);
    doc.visibilityState = 'visible'; doc.emit();
    await tick();
    expect(request).toHaveBeenCalledTimes(2);
    expect(h.held).toBe(true);
  });

  it('release() stops re-requesting and removes the listener', async () => {
    const s = fakeSentinel();
    const request = vi.fn(async () => s);
    const doc = fakeDoc();
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc });
    await h.release();
    expect(doc.removeEventListener).toHaveBeenCalled();
    expect(doc.listeners.size).toBe(0);
    doc.emit(); await tick();
    expect(request).toHaveBeenCalledTimes(1);
    expect(h.held).toBe(false);
  });
});

describe('acquireWakeLock in-flight requests', () => {
  function deferred<T>() {
    let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
    const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
  }

  it('releases a late sentinel when release() was called while the request was pending', async () => {
    const s1 = fakeSentinel(); const s2 = fakeSentinel();
    const d = deferred<ReturnType<typeof fakeSentinel>>();
    const request = vi.fn().mockResolvedValueOnce(s1).mockReturnValueOnce(d.promise);
    const doc = fakeDoc();
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc });
    s1.fire(); doc.emit();
    expect(request).toHaveBeenCalledTimes(2);
    await h.release();
    d.resolve(s2); await tick();
    expect(s2.release).toHaveBeenCalled();
    expect(h.held).toBe(false);
  });

  it('issues one request for two quick visible events while one is pending', async () => {
    const s1 = fakeSentinel(); const s2 = fakeSentinel();
    const d = deferred<ReturnType<typeof fakeSentinel>>();
    const request = vi.fn().mockResolvedValueOnce(s1).mockReturnValueOnce(d.promise);
    const doc = fakeDoc();
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc });
    s1.fire(); doc.emit(); doc.emit();
    d.resolve(s2); await tick();
    expect(request).toHaveBeenCalledTimes(2);
    expect(h.held).toBe(true);
  });

  it('retries once when the in-flight request fails and the tab is visible', async () => {
    const s1 = fakeSentinel(); const s3 = fakeSentinel();
    const d = deferred<ReturnType<typeof fakeSentinel>>();
    const request = vi.fn().mockResolvedValueOnce(s1).mockReturnValueOnce(d.promise).mockResolvedValueOnce(s3);
    const doc = fakeDoc();
    const h = await acquireWakeLock({ nav: { wakeLock: { request } }, doc });
    s1.fire(); doc.emit(); doc.emit();
    d.reject(new Error('hidden')); await tick(); await tick();
    expect(request).toHaveBeenCalledTimes(3);
    expect(h.held).toBe(true);
  });
});

describe('shouldWarnKeepAwake', () => {
  it('warns only for long clips without a held lock', () => {
    expect(shouldWarnKeepAwake(89, false)).toBe(false);
    expect(shouldWarnKeepAwake(91, false)).toBe(true);
    expect(shouldWarnKeepAwake(300, true)).toBe(false);
  });
});
