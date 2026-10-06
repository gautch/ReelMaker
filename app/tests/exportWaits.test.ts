import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitForQueue, type QueueLike } from '../src/export/waits';

afterEach(() => { vi.useRealTimers(); });

function fakeEncoder(initial: number) {
  const listeners = new Set<() => void>();
  const enc = {
    encodeQueueSize: initial,
    ondequeue: null,
    addEventListener: (_t: 'dequeue', fn: () => void) => { listeners.add(fn); },
    removeEventListener: (_t: 'dequeue', fn: () => void) => { listeners.delete(fn); },
    dequeue() { this.encodeQueueSize -= 1; [...listeners].forEach((f) => f()); },
    get listenerCount() { return listeners.size; },
  };
  return enc as QueueLike & { dequeue(): void; listenerCount: number; encodeQueueSize: number };
}

describe('waitForQueue', () => {
  it('returns immediately when the queue is already small', async () => {
    const enc = fakeEncoder(3);
    await expect(waitForQueue(enc, 6)).resolves.toBeUndefined();
    expect(enc.listenerCount).toBe(0);
  });
  it('waits for dequeue events until the queue is small enough', async () => {
    const enc = fakeEncoder(9);
    let done = false;
    const p = waitForQueue(enc, 6).then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    enc.dequeue(); enc.dequeue(); await Promise.resolve();
    expect(done).toBe(false);          // 7 > 6
    enc.dequeue(); await p;
    expect(done).toBe(true);
    expect(enc.listenerCount).toBe(0); // listener removed
  });
  it('wakes on the safety timeout when no event arrives, and keeps waiting while still too big', async () => {
    vi.useFakeTimers();
    const enc = fakeEncoder(8);
    let done = false;
    const p = waitForQueue(enc, 6, undefined, 1000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(false);          // queue still 8 after the first wake-up
    enc.encodeQueueSize = 2;           // queue drained without an event
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(done).toBe(true);
    expect(enc.listenerCount).toBe(0);
  });
  it('polls with a short timer when the encoder has no dequeue support', async () => {
    vi.useFakeTimers();
    const enc = { encodeQueueSize: 9, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    let done = false;
    const p = waitForQueue(enc, 6, undefined, 60000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(10);
    expect(done).toBe(false);
    enc.encodeQueueSize = 4;
    await vi.advanceTimersByTimeAsync(10);
    await p;
    expect(done).toBe(true);
    expect(enc.addEventListener).not.toHaveBeenCalled();
  });
  it('returns promptly when aborted', async () => {
    const enc = fakeEncoder(50);
    const ctl = new AbortController();
    const p = waitForQueue(enc, 6, ctl.signal);
    ctl.abort();
    await expect(p).resolves.toBeUndefined();
    expect(enc.listenerCount).toBe(0);
  });
  it('an already-aborted signal returns at once', async () => {
    const enc = fakeEncoder(50);
    const ctl = new AbortController(); ctl.abort();
    await expect(waitForQueue(enc, 6, ctl.signal)).resolves.toBeUndefined();
  });
});
