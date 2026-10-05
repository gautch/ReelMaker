import { describe, it, expect } from 'vitest';
import { clipWindow, snapStartToBars } from '../src/model/clip';
import { frameState } from '../src/engine/frameState';
import { barLength } from '../src/analysis/tempoMath';
import { defaultProject, type Tempo } from '../src/model/types';

const win = (start: number, length: 15 | 30 | 60 | 'full', tempo: Tempo | null, track: number) =>
  clipWindow({ clip: { start, length }, tempo }, track);

describe('clipWindow without a tempo (Phase 1 behavior)', () => {
  it('uses whole seconds', () => {
    expect(win(12, 30, null, 200)).toEqual({ start: 12, duration: 30 });
    expect(win(190, 30, null, 200)).toEqual({ start: 170, duration: 30 });
    expect(win(5, 60, null, 45)).toEqual({ start: 0, duration: 45 });
    expect(win(7, 'full', null, 120)).toEqual({ start: 0, duration: 120 });
  });
});

describe('clipWindow with a tempo', () => {
  const t: Tempo = { bpm: 140, offset: 0 };
  const bl = barLength(140);

  it('turns 30 s at 140 BPM into 18 bars on a bar line', () => {
    const w = win(5, 30, t, 200);
    expect(w.duration).toBeCloseTo(18 * bl, 10);
    expect(w.start).toBeCloseTo(3 * bl, 10);
  });
  it('honors the grid offset', () => {
    const w = win(5, 30, { bpm: 140, offset: 0.3 }, 200);
    expect(w.start).toBeCloseTo(0.3 + 3 * bl, 10);
  });
  it('never lets the clip run past the end of the track', () => {
    const w = win(50, 30, t, 60);
    expect(w.start + w.duration).toBeLessThanOrEqual(60 + 1e-9);
    expect(w.start).toBeCloseTo(17 * bl, 10);
  });
  it('shrinks to whole bars that fit a short track', () => {
    const w = win(0, 30, t, 20);
    expect(w.duration).toBeCloseTo(11 * bl, 10);
    expect(w.start).toBe(0);
  });
  it('uses the whole track when it is shorter than one bar', () => {
    expect(win(0, 15, t, 1)).toEqual({ start: 0, duration: 1 });
  });
  it('ignores the tempo for the full song', () => {
    expect(win(9, 'full', t, 100)).toEqual({ start: 0, duration: 100 });
  });
});

describe('snapStartToBars', () => {
  it('moves a negative start forward onto the first bar line', () => {
    expect(snapStartToBars(-3, { bpm: 140, offset: 0.3 }, 10, 100)).toBeCloseTo(0.3, 10);
  });
});

describe('frameState with a tempo', () => {
  it('uses the bar-snapped window', () => {
    const p = { ...defaultProject, tempo: { bpm: 140, offset: 0 }, clip: { start: 5, length: 30 as const } };
    const fs = frameState(10, p, '9:16', 200);
    expect(fs.clipDur).toBeCloseTo(18 * barLength(140), 10);
    expect(fs.clipStart).toBeCloseTo(3 * barLength(140), 10);
  });
});
