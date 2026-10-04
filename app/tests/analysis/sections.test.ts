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
