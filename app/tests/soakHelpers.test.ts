import { describe, it, expect } from 'vitest';
import { trendSummary, type FrameSample } from '../src/soak/trend';
import { createCountingDir } from '../src/soak/sink';

/** One sample per frame; `cost(i)` is the ms spent on frame i (1-based). */
function series(total: number, cost: (i: number) => number): FrameSample[] {
  const out: FrameSample[] = [];
  let t = 1000;
  for (let i = 1; i <= total; i++) { t += cost(i); out.push({ frame: i, t }); }
  return out;
}

describe('trendSummary', () => {
  it('gives a ratio close to 1 for a flat series', () => {
    const s = trendSummary(series(1000, () => 20), 1000);
    expect(s.firstMs).toBeCloseTo(20, 5);
    expect(s.lastMs).toBeCloseTo(20, 5);
    expect(s.ratio).toBeCloseTo(1, 5);
    for (const b of s.buckets) expect(b.msPerFrame).toBeCloseTo(20, 5);
  });
  it('gives a ratio near 2 when the cost doubles over the run', () => {
    const s = trendSummary(series(1000, (i) => 10 + (10 * (i - 1)) / 999), 1000);
    expect(s.ratio).toBeGreaterThan(1.8);
    expect(s.ratio).toBeLessThan(2.1);
    expect(s.buckets[9].msPerFrame).toBeGreaterThan(s.buckets[0].msPerFrame);
  });
  it('has 10 buckets by default covering 0..100 %', () => {
    const s = trendSummary(series(500, () => 5), 500);
    expect(s.buckets).toHaveLength(10);
    expect(s.buckets[0].fromPct).toBe(0);
    expect(s.buckets[9].toPct).toBe(100);
    for (let i = 1; i < 10; i++) expect(s.buckets[i].fromPct).toBe(s.buckets[i - 1].toPct);
  });
  it('honours a custom bucket count', () => {
    const s = trendSummary(series(100, () => 5), 100, 4);
    expect(s.buckets.map((b) => [b.fromPct, b.toPct])).toEqual([[0, 25], [25, 50], [50, 75], [75, 100]]);
  });
  it('does not crash with fewer frames than buckets', () => {
    const s = trendSummary(series(3, () => 7), 3);
    expect(s.buckets).toHaveLength(10);
    for (const b of s.buckets) expect(Number.isFinite(b.msPerFrame)).toBe(true);
    expect(s.firstMs).toBeCloseTo(7, 5);
    expect(s.lastMs).toBeCloseTo(7, 5);
  });
  it('handles sparse samples (several frames per callback)', () => {
    const samples: FrameSample[] = [];
    for (let f = 10; f <= 1000; f += 10) samples.push({ frame: f, t: f * 4 });
    const s = trendSummary(samples, 1000);
    expect(s.firstMs).toBeCloseTo(4, 5);
    expect(s.lastMs).toBeCloseTo(4, 5);
  });
  it('returns zeros for empty input', () => {
    const s = trendSummary([], 0);
    expect(s.firstMs).toBe(0);
    expect(s.lastMs).toBe(0);
    expect(s.ratio).toBe(0);
    for (const b of s.buckets) expect(b.msPerFrame).toBe(0);
  });
});

describe('createCountingDir', () => {
  it('counts bytes written and the furthest position', async () => {
    const c = createCountingDir();
    const h = await c.dir.getFileHandle('a.mp4', { create: true });
    const w = await h.createWritable();
    await w.write({ type: 'write', data: new Uint8Array(100), position: 0 });
    await w.write({ type: 'write', data: new Uint8Array(50), position: 100 });
    await w.write({ type: 'write', data: new Uint8Array(10), position: 20 });
    await w.close();
    expect(c.bytes()).toBe(150);
    expect(c.written()).toBe(160);
    expect(c.files).toEqual(['a.mp4']);
  });
  it('rejects a lookup of an unknown name without create', async () => {
    const c = createCountingDir();
    await expect(c.dir.getFileHandle('missing.mp4')).rejects.toMatchObject({ name: 'NotFoundError' });
  });
  it('finds a created file without create afterwards', async () => {
    const c = createCountingDir();
    await c.dir.getFileHandle('a.mp4', { create: true });
    await expect(c.dir.getFileHandle('a.mp4')).resolves.toBeTruthy();
  });
  it('removeEntry forgets the file', async () => {
    const c = createCountingDir();
    await c.dir.getFileHandle('a.mp4', { create: true });
    await c.dir.removeEntry('a.mp4');
    expect(c.files).toEqual([]);
    await expect(c.dir.getFileHandle('a.mp4')).rejects.toMatchObject({ name: 'NotFoundError' });
  });
  it('abort keeps the count and does not throw', async () => {
    const c = createCountingDir();
    const w = await (await c.dir.getFileHandle('a.mp4', { create: true })).createWritable();
    await w.write(new Uint8Array(30));
    await expect(w.abort()).resolves.toBeUndefined();
    expect(c.bytes()).toBe(30);
  });
});

describe('createCountingDir with a backing directory', () => {
  it('returns a Proxy that still passes the instanceof check of the real stream class', async () => {
    class RealWritable {
      #written = 0;
      async write(c: unknown) { this.#written += (c as Uint8Array).byteLength; }
      async close() { /* nothing */ }
      async abort() { /* nothing */ }
      get written() { return this.#written; }
    }
    const made: RealWritable[] = [];
    const backing = {
      async getFileHandle() { return { async createWritable() { const w = new RealWritable(); made.push(w); return w; } }; },
      async removeEntry() { /* nothing */ },
    };
    const c = createCountingDir(backing);
    const h = await c.dir.getFileHandle('a.mp4', { create: true });
    const w = await h.createWritable();
    expect(w instanceof RealWritable).toBe(true);
    await w.write({ type: 'write', data: new Uint8Array(40), position: 0 });
    await w.write({ type: 'write', data: new Uint8Array(8), position: 4 });
    expect(c.bytes()).toBe(40);
    expect(c.written()).toBe(48);
    expect(c.files).toEqual(['a.mp4']);
    expect(made).toHaveLength(1);
  });
});
