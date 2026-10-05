import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { pickHits } from '../../src/analysis/dsp/hits';
import type { Hit } from '../../src/analysis/types';
import { drumPattern } from '../helpers/synth';

const sr = 22050;
const bpm = 140, offset = 0.21, beat = 60 / bpm;

function recall(hits: Hit[], times: number[], tol = 0.04) {
  return times.filter((t) => hits.some((h) => Math.abs(h.t - t) <= tol)).length / times.length;
}
const beats = (pred: (k: number) => boolean, shift = 0, end = 28) => {
  const out: number[] = [];
  for (let k = 1; offset + k * beat + shift < end; k++) if (pred(k)) out.push(offset + k * beat + shift);
  return out;
};

function precision(hits: Hit[], times: number[], tol = 0.04) {
  return hits.filter((h) => times.some((t) => Math.abs(h.t - t) <= tol)).length / hits.length;
}

describe('pickHits', () => {
  const full = pickHits(computeSpectrum(drumPattern({ bpm, offset, seconds: 30, snare: true, hat: true }), sr));

  it('finds kicks on the beat', () => {
    expect(recall(full.kick, beats(() => true))).toBeGreaterThanOrEqual(0.9);
  });
  it('finds snares on beats 2 and 4', () => {
    expect(recall(full.snare, beats((k) => k % 4 === 1 || k % 4 === 3))).toBeGreaterThanOrEqual(0.8);
  });
  it('finds hats on the off-eighths', () => {
    expect(recall(full.hat, beats(() => true, beat / 2))).toBeGreaterThanOrEqual(0.7);
  });
  it('has good precision per lane on the full pattern', () => {
    const snareTimes = beats((k) => k % 4 === 1 || k % 4 === 3);
    const hatTimes = beats(() => true, beat / 2);
    const inRange = (hs: Hit[]) => hs.filter((h) => h.t < 28);
    expect(precision(inRange(full.kick), beats(() => true))).toBeGreaterThanOrEqual(0.9);
    expect(precision(inRange(full.snare), snareTimes)).toBeGreaterThanOrEqual(0.7);
    expect(precision(inRange(full.hat), hatTimes)).toBeGreaterThanOrEqual(0.6);
    expect(inRange(full.snare).length).toBeLessThanOrEqual(1.6 * snareTimes.length);
    expect(inRange(full.hat).length).toBeLessThanOrEqual(1.6 * hatTimes.length);
  });

  it('returns sorted hits with strengths in 0..1', () => {
    for (const lane of [full.kick, full.snare, full.hat]) {
      lane.forEach((h, i) => {
        expect(h.strength).toBeGreaterThanOrEqual(0);
        expect(h.strength).toBeLessThanOrEqual(1);
        if (i > 0) expect(h.t).toBeGreaterThan(lane[i - 1].t);
      });
    }
  });

  it('does not invent snares or many hats from a kick-only loop', () => {
    const k = pickHits(computeSpectrum(drumPattern({ bpm, offset, seconds: 30 }), sr));
    expect(k.kick.length).toBeGreaterThan(40);
    expect(k.snare.length).toBeLessThanOrEqual(0.15 * k.kick.length);
    expect(k.hat.length).toBeLessThanOrEqual(0.25 * k.kick.length);
  });

  it('does not report bass notes as kicks', () => {
    const spec = computeSpectrum(drumPattern({ bpm, offset, seconds: 30, snare: true, hat: true, bassline: true }), sr);
    const k = pickHits(spec).kick;
    const trueKicks = beats(() => true);
    expect(k.length).toBeLessThanOrEqual(1.5 * trueKicks.length);
    expect(recall(k, trueKicks)).toBeGreaterThanOrEqual(0.8);
    const near = k.filter((x) => trueKicks.some((t) => Math.abs(x.t - t) <= 0.04)).length;
    expect(near / k.length).toBeGreaterThanOrEqual(0.6);
  });

  it('finds nothing in silence', () => {
    const s = pickHits(computeSpectrum(new Float32Array(sr * 5), sr));
    expect(s.kick.length + s.snare.length + s.hat.length).toBe(0);
  });
});
