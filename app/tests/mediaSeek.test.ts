import { describe, it, expect, vi, afterEach } from 'vitest';
import { seekTo } from '../src/media/sources';

afterEach(() => { vi.useRealTimers(); });

function fakeVideo(opts: { completeOnAssign: (n: number) => boolean; start?: number }) {
  const listeners = new Map<string, Set<() => void>>();
  let assigns = 0;
  let cur = opts.start ?? 0;
  const fire = (t: string) => [...(listeners.get(t) ?? [])].forEach((f) => f());
  const el = {
    readyState: 4,
    get currentTime() { return cur; },
    set currentTime(v: number) {
      assigns += 1; const n = assigns;
      if (opts.completeOnAssign(n)) { cur = v; queueMicrotask(() => fire('seeked')); }
    },
    addEventListener: (t: string, f: () => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(f); },
    removeEventListener: (t: string, f: () => void) => { listeners.get(t)?.delete(f); },
    get assigns() { return assigns; },
  };
  return el as unknown as HTMLVideoElement & { assigns: number };
}

describe('seekTo', () => {
  it('returns at once when already at the time', async () => {
    const el = fakeVideo({ completeOnAssign: () => true, start: 2 });
    await seekTo(el, 2);
    expect(el.assigns).toBe(0);
  });
  it('retries once after a timeout and succeeds', async () => {
    vi.useFakeTimers();
    const el = fakeVideo({ completeOnAssign: (n) => n === 2 });
    const p = seekTo(el, 3, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(el.assigns).toBe(2);
  });
  it('fails after the second timeout', async () => {
    vi.useFakeTimers();
    const el = fakeVideo({ completeOnAssign: () => false });
    const p = seekTo(el, 3, 1000);
    const caught = p.then(() => new Error("no error"), (e: Error) => e);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await caught).message).toBe('Video seek failed');
    expect(el.assigns).toBe(2);
  });
});
