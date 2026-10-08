import { describe, it, expect } from 'vitest';
import { curveAt, hitEnvelope, markerPulse, phase, signalFn } from '../src/reaction/signals';
import type { AnalysisResult } from '../src/analysis/types';

const hits = [{ t: 1, strength: 1 }, { t: 2, strength: 0.5 }];

describe('hitEnvelope', () => {
  it('is 0 before the first hit', () => expect(hitEnvelope(hits, 0.5, 0.2)).toBe(0));
  it('jumps to the strength at the hit and decays', () => {
    expect(hitEnvelope(hits, 1, 0.2)).toBeCloseTo(1, 10);
    expect(hitEnvelope(hits, 1.2, 0.2)).toBeCloseTo(Math.exp(-1), 10);
    expect(hitEnvelope(hits, 2, 0.2)).toBeCloseTo(0.5, 10);
  });
  it('is 0 for an empty list', () => expect(hitEnvelope([], 3, 0.2)).toBe(0));
});

describe('curveAt', () => {
  const v = Float32Array.from([0, 1, 0]);
  it('interpolates and clamps', () => {
    expect(curveAt(v, 10, 0, 0.05)).toBeCloseTo(0.5, 6);
    expect(curveAt(v, 10, 0, -5)).toBe(0);
    expect(curveAt(v, 10, 0, 99)).toBe(0);
    expect(curveAt(v, 10, 0, 0.1)).toBeCloseTo(1, 6);
  });
});

describe('phase', () => {
  const tempo = { bpm: 120, offset: 0.1 }; // beat 0.5 s, bar 2 s
  it('is a 0..1 sawtooth across beats and bars', () => {
    expect(phase(tempo, 0.1, 'beat')).toBeCloseTo(0, 10);
    expect(phase(tempo, 0.35, 'beat')).toBeCloseTo(0.5, 10);
    expect(phase(tempo, 1.1, 'bar')).toBeCloseTo(0.5, 10);
    expect(phase(tempo, 0, 'bar')).toBeCloseTo(0.95, 10); // before the offset wraps backwards
  });
});

describe('signalFn', () => {
  const analysis = {
    hits: { kick: hits, snare: [], hat: [] },
    energy: { rate: 10, t0: 0, low: Float32Array.from([0, 1]), mid: new Float32Array(2), high: new Float32Array(2) },
  } as unknown as AnalysisResult;
  it('maps sources to functions', () => {
    expect(signalFn('kick', analysis, null)!(1)).toBeCloseTo(1, 10);
    expect(signalFn('low', analysis, null)!(0.1)).toBeCloseTo(1, 6);
  });
  it('phases need a tempo', () => {
    expect(signalFn('barPhase', analysis, null)).toBeNull();
    expect(signalFn('beatPhase', analysis, { bpm: 120, offset: 0 })!(0.25)).toBeCloseTo(0.5, 10);
  });
});

describe('markerPulse', () => {
  it('is 1 for 50 ms after each marker and 0 otherwise', () => {
    expect(markerPulse([1, 3], 0.99)).toBe(0);
    expect(markerPulse([1, 3], 1)).toBe(1);
    expect(markerPulse([1, 3], 1.049)).toBe(1);
    expect(markerPulse([1, 3], 1.05)).toBe(0);
    expect(markerPulse([1, 3], 3.01)).toBe(1);
    expect(markerPulse([], 1)).toBe(0);
  });
  it('signalFn serves the marker source from the pulse times', () => {
    const a = { hits: { kick: [], snare: [], hat: [] }, energy: { rate: 10, t0: 0, low: new Float32Array(2), mid: new Float32Array(2), high: new Float32Array(2) } } as unknown as AnalysisResult;
    expect(signalFn('marker', a, null, [2])!(2.01)).toBe(1);
    expect(signalFn('marker', a, null)!(2.01)).toBe(0);
  });
});
