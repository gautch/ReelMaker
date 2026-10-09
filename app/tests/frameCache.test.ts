import { describe, it, expect } from 'vitest';
import { ptsUs, type Mp4Index } from '../src/media/fastDecode';
import { MAX_WINDOW_BYTES, windowLimits } from '../src/media/decodePlan';
import { MIN_REORDER_ALLOWANCE, REORDER_ALLOWANCE, REORDER_SLACK, SlotDecoder, type SlotOptions } from '../src/media/frameCache';
import { fakeEnv, indexFrom, linearIndex, type FakeOptions } from './helpers/fakeDecoder';

const CONFIG = { codec: 'avc1.640028' } as VideoDecoderConfig;
const FAST: SlotOptions = { pollMs: 1, stallMs: 200 };
/** A poll so long that a test relying on it would time out: whatever finishes quickly did not wait for a poll. */
const SLOW_POLL: SlotOptions = { pollMs: 3000, stallMs: 6000 };
/** Outputs arrive 2 ms after decode (like a real decoder); the poll is longer than that, as in the browser. */
const LAT: SlotOptions = { pollMs: 20, stallMs: 2000 };
function slot(index: Mp4Index, maxFrames = 48, o: FakeOptions = {}, opts: SlotOptions = FAST) {
  const env = fakeEnv(o);
  return { s: new SlotDecoder(index, CONFIG, { maxFrames }, env.deps, opts), ...env };
}
const ts = (ix: Mp4Index, i: number) => ptsUs(ix.samples[i]);
// Decode order with B-frames; keyframes at presentation frames 0 and 7 (decode positions 0 and 7).
const BF_ORDER = [0, 3, 1, 2, 6, 4, 5, 7, 10, 8, 9, 11];

describe('SlotDecoder', () => {
  it('plays forward decoding every frame once and keeping a bounded window', async () => {
    const ix = linearIndex(90, 30);
    const { s, log, decoders } = slot(ix, 12);
    for (let i = 0; i < 90; i++) {
      const f = await s.frame(i);
      expect(f.timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(12 + s.reorderAllowance);
    }
    expect(decoders).toHaveLength(1);
    expect(decoders[0].resets).toBe(0);
    expect(s.stats.fed).toBe(90);
    expect(decoders[0].fed).toEqual(ix.samples.map((x) => ptsUs(x)));
    s.close();
    expect(log.open).toBe(0);
  });
  it('a 60 fps export over 30 fps footage gets the same frame twice without extra decoding', async () => {
    const ix = linearIndex(90, 30);
    const { s } = slot(ix);
    for (let i = 0; i < 60; i += 2) {
      const a = await s.frame(i / 2);
      const b = await s.frame(i / 2);
      expect(b).toBe(a);
    }
    expect(s.stats.fed).toBeLessThanOrEqual(39);
  });
  it('a jump resets the decoder at the keyframe before the target', async () => {
    const ix = linearIndex(90, 30);
    const { s, decoders } = slot(ix);
    for (let i = 0; i <= 5; i++) await s.frame(i);
    const before = decoders[0].fed.length;
    expect((await s.frame(75)).timestamp).toBe(ts(ix, 75));
    expect(decoders[0].resets).toBe(1);
    expect(decoders[0].fed[before]).toBe(ts(ix, 60));
  });
  it('plays backwards from blocks, never one seek per frame', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix, 48);
    for (let i = 89; i >= 0; i--) {
      expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(48);
    }
    expect(s.stats.fed).toBeLessThanOrEqual(140);
    s.close();
    expect(log.open).toBe(0);
  });
  it('a small window still serves every frame backwards and never holds more than it allows', async () => {
    const ix = linearIndex(60, 30);
    const { s } = slot(ix, 6);
    for (let i = 59; i >= 0; i--) {
      expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(6);
    }
  });
  it('frames stored out of order (B-frames) come out right forwards and backwards', async () => {
    const ix = indexFrom(BF_ORDER, [0, 7]);
    const fwd = slot(ix, 48, { reorder: 2 });
    for (let i = 0; i < 12; i++) expect((await fwd.s.frame(i)).timestamp).toBe(ts(ix, i));
    const back = slot(ix, 48, { reorder: 2 });
    for (let i = 11; i >= 0; i--) expect((await back.s.frame(i)).timestamp).toBe(ts(ix, i));
    fwd.s.close(); back.s.close();
    expect(fwd.log.open + back.log.open).toBe(0);
  });
  it('waits for the decoder queue instead of piling chunks into it', async () => {
    const ix = linearIndex(60, 30);
    const { s, decoders } = slot(ix, 48, { queued: true }, { ...FAST, maxQueue: 2 });
    for (let i = 0; i < 40; i++) expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
    expect(decoders[0].maxQueueSeen).toBeLessThanOrEqual(3);
  });
  it('a decoder error rejects this and every later request, and everything is released', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix, 48, { failOnTs: ts(ix, 10) });
    await expect(s.frame(20)).rejects.toThrow(/fake decode error|decode in state/);
    expect(log.open).toBe(0);
    await expect(s.frame(0)).rejects.toThrow();
    s.close();
    expect(log.open).toBe(0);
  });
  it('a decoder that stops producing frames is reported as stalled', async () => {
    const { s, log } = slot(linearIndex(90, 30), 8, { silent: true });
    await expect(s.frame(3)).rejects.toThrow('decoder stalled');
    await expect(s.frame(4)).rejects.toThrow('decoder stalled');
    expect(log.open).toBe(0);
  });
  it('close during a request rejects it and releases every frame', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix);
    await s.frame(0);
    const p = s.frame(40);
    s.close();
    await expect(p).rejects.toThrow('decoder closed');
    expect(log.open).toBe(0);
    await expect(s.frame(1)).rejects.toThrow('decoder closed');
  });

  it('a repeated frame while playing backwards keeps the reverse block instead of re-decoding it', async () => {
    const ix = linearIndex(90, 30);
    const { s, decoders } = slot(ix, 48);
    for (let i = 89; i >= 50; i--) {
      const a = await s.frame(i);
      expect(a.timestamp).toBe(ts(ix, i));
      expect(await s.frame(i)).toBe(a);
    }
    // 89 starts at the keyframe 60 (30 chunks); 88 decodes one reverse block 41..88 from the keyframe 30 (59 chunks).
    expect(decoders[0].resets).toBe(1);
    expect(s.stats.fed).toBe(30 + 59);
  });
  it('a loop restart (a large step back) jumps and decodes ahead instead of building a reverse block', async () => {
    const ix = linearIndex(90, 30);
    const { s, decoders } = slot(ix, 12);
    for (let i = 0; i < 60; i++) await s.frame(i);
    const fedBefore = s.stats.fed;
    expect((await s.frame(0)).timestamp).toBe(ts(ix, 0));
    expect(decoders[0].resets).toBe(1);
    expect(s.stats.flushes).toBe(0);
    // Topped up to LOOKAHEAD past the target, like any forward request.
    expect(s.stats.fed - fedBefore).toBe(9);
    expect((await s.frame(1)).timestamp).toBe(ts(ix, 1));
    expect(s.stats.fed - fedBefore).toBe(10);
  });
  it('B-frames still inside the decoder are waited for, not jumped to, and the last ones come out without a poll', async () => {
    const ix = indexFrom(BF_ORDER, [0, 7]);
    const { s, decoders } = slot(ix, 48, { reorder: 2 }, SLOW_POLL);
    const t0 = Date.now();
    for (let i = 0; i < 12; i++) expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(decoders[0].resets).toBe(0);
    expect(s.stats.fed).toBe(12);
    expect(s.stats.flushes).toBe(1);
  });
  it('every reverse block is flushed, so frames held for reordering come out without a poll', async () => {
    const ix = indexFrom(BF_ORDER, [0, 7]);
    const { s } = slot(ix, 48, { reorder: 2 }, SLOW_POLL);
    const t0 = Date.now();
    await s.frame(11);
    const flushes = s.stats.flushes;
    expect((await s.frame(10)).timestamp).toBe(ts(ix, 10));
    expect(s.stats.flushes).toBe(flushes + 1);
    const fed = s.stats.fed;
    for (let i = 9; i >= 0; i--) expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
    expect(s.stats.fed).toBe(fed);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('a keyframe whose first picture is not the keyframe (open GOP) fails the slot so the clip can fall back', async () => {
    // Keyframe 5 is followed in decode order by the leading B-frames 3 and 4, which come out first.
    const ix = indexFrom([0, 1, 2, 5, 3, 4, 8, 6, 7, 9], [0, 5]);
    const { s, log } = slot(ix, 48, { reorder: 2 });
    await expect(s.frame(7)).rejects.toThrow(/open GOP/);
    expect(log.open).toBe(0);
    await expect(s.frame(0)).rejects.toThrow(/open GOP/);
    s.close();
    expect(log.open).toBe(0);
  });
  it('with output latency, forward play in small windows decodes every frame once and never resets', async () => {
    const all = Array.from({ length: 120 }, (_, i) => i);
    for (const maxFrames of [4, 10, 48]) {
      const ix = indexFrom(all, [0, 60]);
      const { s, log, decoders } = slot(ix, maxFrames, { latency: 2 }, LAT);
      for (let i = 0; i < 120; i++) {
        expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
        expect(s.held).toBeLessThanOrEqual(maxFrames + s.reorderAllowance);
      }
      expect([maxFrames, s.stats.resets, decoders[0].resets, s.stats.fed]).toEqual([maxFrames, 0, 0, 120]);
      s.close();
      expect(log.open).toBe(0);
    }
  });
  it('with output latency, a B-frame clip plays forward without resets and backwards correctly', async () => {
    const n = 61;
    const order = [0];
    for (let g = 1; g + 2 < n; g += 3) order.push(g + 2, g, g + 1);
    const ix = indexFrom(order, [0]);
    const fwd = slot(ix, 10, { reorder: 2, latency: 2 }, LAT);
    for (let i = 0; i < n; i++) expect((await fwd.s.frame(i)).timestamp).toBe(ts(ix, i));
    expect([fwd.s.stats.resets, fwd.s.stats.fed]).toEqual([0, n]);
    const back = slot(ix, 10, { reorder: 2, latency: 2 }, LAT);
    for (let i = n - 1; i >= 0; i--) {
      expect((await back.s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(back.s.held).toBeLessThanOrEqual(10);
    }
    fwd.s.close(); back.s.close();
    expect(fwd.log.open + back.log.open).toBe(0);
  });
  it('close during a flush (the decoder aborts it) rejects with decoder closed', async () => {
    const { s, log } = slot(linearIndex(90, 30), 8, { silent: true }, { pollMs: 1, stallMs: 5000 });
    const p = s.frame(3);
    while (s.stats.flushes === 0) await new Promise((r) => setTimeout(r, 1));
    s.close();
    await expect(p).rejects.toThrow('decoder closed');
    expect(log.open).toBe(0);
  });
  it('an overlapping request on one slot is rejected and does not disturb the running one', async () => {
    const ix = linearIndex(90, 30);
    const { s } = slot(ix);
    const a = s.frame(40);
    await expect(s.frame(41)).rejects.toThrow(/busy/);
    expect((await a).timestamp).toBe(ts(ix, 40));
    expect((await s.frame(41)).timestamp).toBe(ts(ix, 41));
  });
  it('a file read that never finishes fails the slot instead of hanging', async () => {
    const env = fakeEnv();
    const s = new SlotDecoder(linearIndex(30, 30), CONFIG, { maxFrames: 8 }, { ...env.deps, readBytes: () => new Promise<Uint8Array>(() => undefined) }, { pollMs: 1, stallMs: 50 });
    await expect(s.frame(0)).rejects.toThrow(/read timed out/);
    await expect(s.frame(1)).rejects.toThrow(/read timed out/);
  });
  it('a decoder holding more frames back than the window still plays forward at decode speed, not poll speed', async () => {
    const n = 40;
    const ix = linearIndex(n, 1000);
    for (const [maxFrames, reorder] of [[4, 4], [4, 6], [10, 12]]) {
      const { s, log } = slot(ix, maxFrames, { reorder, latency: 2 }, SLOW_POLL);
      const t0 = Date.now();
      for (let i = 0; i < n; i++) {
        expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
        expect(s.held).toBeLessThanOrEqual(maxFrames + REORDER_SLACK);
      }
      expect([maxFrames, reorder, Date.now() - t0 < 1500]).toEqual([maxFrames, reorder, true]);
      expect([s.stats.fed, s.stats.resets]).toEqual([n, 0]);
      expect(s.stats.flushes).toBeLessThanOrEqual(1);
      s.close();
      expect(log.open).toBe(0);
    }
  });
  it('a deeper decoder widens the forward window once (a few polls), then runs without polls, within the slack', async () => {
    const n = 60;
    const ix = linearIndex(n, 1000);
    const { s, log } = slot(ix, 4, { reorder: 12, latency: 2 }, LAT);
    for (let i = 0; i < n; i++) {
      expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(4 + s.reorderAllowance);
    }
    expect(s.reorderAllowance).toBeGreaterThan(REORDER_ALLOWANCE);
    expect(s.reorderAllowance).toBeLessThanOrEqual(REORDER_SLACK);
    expect([s.stats.fed, s.stats.resets]).toEqual([n, 0]);
    s.close();
    expect(log.open).toBe(0);
  });
  it('outputs delivered in bursts are kept, not closed and decoded again', async () => {
    const n = 60;
    for (const reorder of [0, 2]) {
      const ix = reorder ? indexFrom([0, ...Array.from({ length: 19 }, (_, g) => [3 * g + 3, 3 * g + 1, 3 * g + 2]).flat()].slice(0, n), [0]) : linearIndex(n, 1000);
      const { s, log } = slot(ix, 4, { reorder, burst: true, latency: 2 }, LAT);
      for (let i = 0; i < ix.samples.length; i++) expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect([reorder, s.stats.fed, s.stats.resets]).toEqual([reorder, ix.samples.length, 0]);
      s.close();
      expect(log.open).toBe(0);
    }
  });
  it('the forward window plus its reorder allowance stays within the byte budget at 4K, and still runs at decode speed', async () => {
    const big = (ix: Mp4Index): Mp4Index => ({ ...ix, codedWidth: 3840, codedHeight: 2160, displayWidth: 3840, displayHeight: 2160 });
    const frameBytes = 3840 * 2160 * 1.5;
    const mf = windowLimits(3840, 2160).maxFrames;
    const bound = Math.max(Math.floor(MAX_WINDOW_BYTES / frameBytes), mf + MIN_REORDER_ALLOWANCE);
    expect([mf, bound]).toEqual([10, 13]);
    // A decoder holding 12 frames back: the smallest allowance that keeps decode speed (3) fits the bound.
    const ix = big(linearIndex(40, 1000));
    const fast = slot(ix, mf, { reorder: 12, latency: 2 }, SLOW_POLL);
    const t0 = Date.now();
    for (let i = 0; i < 40; i++) {
      expect((await fast.s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(fast.s.held).toBeLessThanOrEqual(bound);
    }
    expect(Date.now() - t0).toBeLessThan(1500);
    expect([fast.s.stats.fed, fast.s.stats.resets, fast.s.reorderAllowance]).toEqual([40, 0, MIN_REORDER_ALLOWANCE]);
    fast.s.close();
    // A deeper decoder never widens the window past the budget (it falls back to feeding one chunk per poll).
    const deep = slot(big(linearIndex(30, 1000)), mf, { reorder: 20, latency: 2 }, LAT);
    for (let i = 0; i < 30; i++) {
      expect((await deep.s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(deep.s.held).toBeLessThanOrEqual(bound);
    }
    expect(deep.s.reorderAllowance).toBeLessThanOrEqual(bound - mf);
    deep.s.close();
    expect(fast.log.open + deep.log.open).toBe(0);
  });
  it('a poll that oversleeps (a throttled hidden tab) does not count as a stalled decoder', async () => {
    const ix = linearIndex(30, 1000);
    const env = fakeEnv({ latency: 30 });
    let skew = 0;
    const s = new SlotDecoder(ix, CONFIG, { maxFrames: 8 }, { ...env.deps, now: () => Date.now() + skew }, { pollMs: 5, stallMs: 200 });
    const jump = setTimeout(() => { skew += 60000; }, 12);
    expect((await s.frame(0)).timestamp).toBe(ts(ix, 0));
    clearTimeout(jump);
    expect(skew).toBe(60000);
    expect((await s.frame(1)).timestamp).toBe(ts(ix, 1));
    s.close();
  });
});
