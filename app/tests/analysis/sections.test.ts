import { describe, it, expect } from 'vitest';
import { computeSpectrum } from '../../src/analysis/dsp/spectrum';
import { detectSections } from '../../src/analysis/dsp/sections';
import { barLength } from '../../src/analysis/tempoMath';
import { songFromSegments } from '../helpers/synth';

const sr = 22050, bpm = 140, offset = 0.1;
const bl = barLength(bpm);
const audio = songFromSegments({
  bpm, offset, sampleRate: sr,
  segments: [
    { bars: 8, kick: true, gain: 0.3 },                         // quiet intro
    { bars: 16, kick: true, snare: true, hat: true, gain: 1 },   // full
    { bars: 4, silent: true },                                   // stop
    { bars: 16, kick: true, snare: true, hat: true, gain: 1 },   // full again
    { bars: 8, kick: true, gain: 0.3 },                          // quiet end
  ],
});
const duration = audio.length / sr;
const sections = detectSections(computeSpectrum(audio, sr), { bpm, offset }, duration);

describe('detectSections', () => {
  it('starts at zero and keeps boundaries on bar lines', () => {
    expect(sections[0].start).toBe(0);
    sections.slice(1).forEach((s, i) => {
      const bars = (s.start - offset) / bl;
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-6);
      expect(s.start).toBeGreaterThan(sections[i].start);
    });
  });

  it('finds the structural changes within one bar', () => {
    for (const bar of [8, 24, 28, 44]) {
      const t = offset + bar * bl;
      expect(sections.some((s) => Math.abs(s.start - t) <= bl + 1e-6)).toBe(true);
    }
    expect(sections.length).toBeLessThanOrEqual(8);
  });

  it('labels the stop as a break, the first section intro and the last outro', () => {
    const at = (t: number) => [...sections].reverse().find((s) => s.start <= t)!;
    expect(at(offset + 25.5 * bl).label).toBe('break');
    expect(sections[0].label).toBe('intro');
    expect(sections[sections.length - 1].label).toBe('outro');
  });

  it('gives every section a confidence in 0..1', () => {
    for (const s of sections) { expect(s.confidence).toBeGreaterThanOrEqual(0); expect(s.confidence).toBeLessThanOrEqual(1); }
  });

  it('returns a single section for very short material', () => {
    const short = songFromSegments({ bpm, offset, sampleRate: sr, segments: [{ bars: 2 }] });
    const s = detectSections(computeSpectrum(short, sr), { bpm, offset }, short.length / sr);
    expect(s).toHaveLength(1);
    expect(s[0].start).toBe(0);
  });
});

describe('detectSections with several stops', () => {
  const full = { kick: true, snare: true, hat: true, gain: 1 } as const;
  const multi = songFromSegments({
    bpm, offset, sampleRate: sr,
    segments: [
      { bars: 8, kick: true, gain: 0.3 },
      { bars: 12, ...full },
      { bars: 2, silent: true },
      { bars: 12, ...full },
      { bars: 3, silent: true },
      { bars: 12, ...full },
      { bars: 2, silent: true },
      { bars: 8, kick: true, gain: 0.3 },
    ],
  });
  const secs = detectSections(computeSpectrum(multi, sr), { bpm, offset }, multi.length / sr);
  const barsOf = (s: { start: number }) => Math.round((s.start - offset) / bl);
  const dump = () => secs.map((s) => `${barsOf(s)}:${s.label}`).join(' ');

  it('finds every structural boundary within one bar', () => {
    for (const bar of [8, 20, 22, 34, 37, 49, 51]) {
      const t = offset + bar * bl;
      expect(secs.some((s) => Math.abs(s.start - t) <= bl + 1e-6), `bar ${bar}: ${dump()}`).toBe(true);
    }
    expect(secs.length).toBeLessThanOrEqual(12);
  });

  it('labels each silent run as a break, first intro, last outro', () => {
    const at = (t: number) => [...secs].reverse().find((s) => s.start <= t)!;
    for (const mid of [21, 35.5, 50]) expect(at(offset + mid * bl).label, dump()).toBe('break');
    expect(secs[0].label).toBe('intro');
    expect(secs[secs.length - 1].label).toBe('outro');
  });

  it('keeps boundaries on bar lines', () => {
    expect(secs[0].start).toBe(0);
    secs.slice(1).forEach((s, i) => {
      const b = (s.start - offset) / bl;
      expect(Math.abs(b - Math.round(b))).toBeLessThan(1e-6);
      expect(s.start).toBeGreaterThan(secs[i].start);
    });
  });
});
