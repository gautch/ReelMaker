import { describe, it, expect } from 'vitest';
import { WAVE_FLOOR, waveformLevels, type Peaks } from '../src/audio/peaks';

const peaks = (values: number[]): Peaks => ({ data: Float32Array.from(values), perSecond: 100 });

describe('waveformLevels', () => {
  it('stretches the clip so the quietest rests at the floor and the loudest reaches 1', () => {
    const data = Array.from({ length: 1000 }, (_, i) => 0.6 + 0.3 * Math.sin(i / 40)); // always loud: 0.3..0.9
    const out = waveformLevels(peaks(data), 0, 10, 100);
    expect(Math.min(...out)).toBeCloseTo(WAVE_FLOOR, 1);
    expect(Math.max(...out)).toBeCloseTo(1, 5);
  });
  it('keeps the variety: quiet and loud columns differ a lot', () => {
    const data = [...new Array(500).fill(0.3), ...new Array(500).fill(0.9)];
    const out = waveformLevels(peaks(data), 0, 10, 100);
    expect(out[10]).toBeLessThan(0.4);
    expect(out[90]).toBeGreaterThan(0.9);
  });
  it('is stable for a flat loud clip and for silence', () => {
    expect(waveformLevels(peaks(new Array(1000).fill(0.8)), 0, 10, 50).every((v) => v === Math.fround(0.6))).toBe(true);
    expect(waveformLevels(peaks(new Array(1000).fill(0)), 0, 10, 50).every((v) => v === Math.fround(WAVE_FLOOR))).toBe(true);
  });
  it('is deterministic and values stay in range', () => {
    const p = peaks(Array.from({ length: 700 }, (_, i) => Math.abs(Math.sin(i / 9))));
    const a = waveformLevels(p, 1, 5, 120), b = waveformLevels(p, 1, 5, 120);
    expect(a).toEqual(b);
    for (const v of a) { expect(v).toBeGreaterThanOrEqual(WAVE_FLOOR); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe('waveformLevels with a custom range', () => {
  it('maps the clip onto the requested rest and peak heights', () => {
    const data = Array.from({ length: 1000 }, (_, i) => 0.3 + 0.6 * Math.abs(Math.sin(i / 40)));
    const out = waveformLevels(peaks(data), 0, 10, 100, { rest: 0.1, peak: 0.6 });
    expect(Math.min(...out)).toBeGreaterThanOrEqual(0.1 - 1e-6);
    expect(Math.min(...out)).toBeLessThan(0.15);
    expect(Math.max(...out)).toBeCloseTo(0.6, 5);
  });
});
