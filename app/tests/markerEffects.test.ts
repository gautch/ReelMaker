import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject, type Mapping, type Project } from '../src/model/types';
import type { Marker, PointAction, RangeState } from '../src/model/markers';
import { fadeProgress, nextLineCount, POINT_RECIPES, pulseTimes, RANGE_RECIPES, rangeWeight } from '../src/reaction/markerEffects';
import { DIAL_LIMIT, reactionAt } from '../src/reaction/evaluate';
import { buildLayoutCommands, fadeCommands } from '../src/renderer/scene';
import type { AnalysisResult } from '../src/analysis/types';

const tempo = { bpm: 120, offset: 0 }; // beat 0.5 s, quarter beat 0.125 s, bar 2 s
const base: Project = { ...defaultProject, tempo, clip: { start: 0, length: 'full' }, reaction: { preset: 'off', mappings: [], textSwap: 'off' } };
const withMarkers = (markers: Marker[], p: Project = base): Project => ({ ...p, markers });
const fs = (p: Project, t: number, a: AnalysisResult | null = null) => frameState(t, p, '9:16', 100, a);
const pt = (t: number, action: PointAction): Marker => ({ id: `p${t}${action}`, kind: 'point', t, action });
const rg = (t: number, end: number, state: RangeState): Marker => ({ id: `r${t}${state}`, kind: 'range', t, end, state });
const kickAt12 = {
  hits: { kick: [{ t: 12, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(2000), mid: new Float32Array(2000), high: new Float32Array(2000) },
} as unknown as AnalysisResult;
const zoomKick: Mapping = { id: 'z', dial: 'zoom', source: 'kick', amount: 0.25, curve: 'linear', attack: 0, release: 0, threshold: 0, invert: false };

describe('recipe table', () => {
  it('holds the spec numbers', () => {
    expect(POINT_RECIPES).toEqual({
      flash: { peak: 0.6, span: 0.25 }, punch: { peak: DIAL_LIMIT.zoom, span: 0.3 }, blank: { peak: 1, span: 0.3 },
      'next-line': { peak: 0, span: 0 }, cut: { peak: 0, span: 0 },
    });
    expect(RANGE_RECIPES.breakdown).toEqual({ darkenAdd: 0.25, zoomAdd: 0, waveMul: 0.5, textMul: 0.9, black: 0, white: 0, freeze: 0 });
    expect(RANGE_RECIPES.drop).toEqual({ darkenAdd: -0.15, zoomAdd: 0.04, waveMul: 1, textMul: 1.1, black: 0, white: 0, freeze: 0 });
    expect(RANGE_RECIPES.blackout).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0 });
    expect(RANGE_RECIPES.freeze).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 0, freeze: 1 });
    expect(RANGE_RECIPES.spotlight).toEqual({ darkenAdd: 0.2, zoomAdd: 0, waveMul: 1.3, textMul: 1.2, black: 0, white: 0, freeze: 0 });
    expect(RANGE_RECIPES['fade-to-black']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'in' });
    expect(RANGE_RECIPES['fade-from-black']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'out' });
    expect(RANGE_RECIPES['fade-to-white']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'in' });
    expect(RANGE_RECIPES['fade-from-white']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'out' });
    expect(RANGE_RECIPES['hold-black']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 1, white: 0, freeze: 0, fade: 'hold' });
    expect(RANGE_RECIPES['hold-white']).toEqual({ darkenAdd: 0, zoomAdd: 0, waveMul: 1, textMul: 1, black: 0, white: 1, freeze: 0, fade: 'hold' });
  });
});

describe('point envelopes', () => {
  it('flash decays linearly from 0.6 over 0.25 s', () => {
    const p = withMarkers([pt(10, 'flash')]);
    expect(fs(p, 9.99).flash).toBe(0);
    expect(fs(p, 10).flash).toBeCloseTo(0.6, 9);
    expect(fs(p, 10.125).flash).toBeCloseTo(0.3, 9);
    expect(fs(p, 10.25).flash).toBe(0);
  });
  it('punch adds to zoom with an ease-out decay from the zoom limit over 0.3 s', () => {
    const p = withMarkers([pt(10, 'punch')]);
    expect(fs(p, 10).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
    expect(fs(p, 10.15).zoom).toBeCloseTo(DIAL_LIMIT.zoom * 0.25, 9);
    expect(fs(p, 10.3).zoom).toBe(0);
  });
  it('blank jumps to 1 and fades over 0.3 s', () => {
    const p = withMarkers([pt(10, 'blank')]);
    expect(fs(p, 9.99).blank).toBe(0);
    expect(fs(p, 10).blank).toBeCloseTo(1, 9);
    expect(fs(p, 10.15).blank).toBeCloseTo(0.5, 9);
    expect(fs(p, 10.3).blank).toBe(0);
  });
});

describe('ranges', () => {
  it('weight ramps over a quarter beat at both ends (0.15 s without tempo, at most half the range)', () => {
    const r = rg(10, 14, 'drop');
    if (r.kind !== 'range') throw new Error('range');
    expect(rangeWeight(r, 10, tempo)).toBe(0);
    expect(rangeWeight(r, 10.0625, tempo)).toBeCloseTo(0.5, 9);
    expect(rangeWeight(r, 12, tempo)).toBe(1);
    expect(rangeWeight(r, 13.9375, tempo)).toBeCloseTo(0.5, 9);
    expect(rangeWeight(r, 14, tempo)).toBe(0);
    expect(rangeWeight(r, 10.075, null)).toBeCloseTo(0.5, 9);
    expect(rangeWeight({ ...r, end: 10.1 }, 10.05, tempo)).toBeCloseTo(1, 9);
  });
  it('apply each recipe at full weight on top of the base dials', () => {
    const at = (state: RangeState) => fs(withMarkers([rg(10, 14, state)]), 12);
    expect(at('breakdown')).toMatchObject({ zoom: 0 });
    expect(at('breakdown').darken).toBeCloseTo(0.6, 9);
    expect(at('breakdown').textScale).toBeCloseTo(0.9, 9);
    expect(at('breakdown').waveGain).toBeCloseTo(0.5, 9);
    expect(at('drop').darken).toBeCloseTo(0.2, 9);
    expect(at('drop').zoom).toBeCloseTo(0.04, 9);
    expect(at('drop').textScale).toBeCloseTo(1.1, 9);
    expect(at('blackout').darken).toBeCloseTo(1, 9);
    expect(at('spotlight').darken).toBeCloseTo(0.55, 9);
    expect(at('spotlight').textScale).toBeCloseTo(1.2, 9);
    expect(at('spotlight').waveGain).toBeCloseTo(1.3, 9);
    expect(at('freeze')).toMatchObject({ darken: 0.35, textScale: 1, zoom: 0, flash: 0, waveGain: 1, blank: 0 });
    expect(fs(withMarkers([rg(10, 14, 'breakdown')]), 10.0625).darken).toBeCloseTo(0.475, 9);
    expect(fs(withMarkers([rg(10, 14, 'breakdown')]), 14).darken).toBeCloseTo(0.35, 9);
  });
  it('the later start wins where ranges overlap and blends in over its ramp', () => {
    const p = withMarkers([rg(10, 16, 'blackout'), rg(12, 14, 'drop')]);
    expect(fs(p, 11).darken).toBeCloseTo(1, 9);
    expect(fs(p, 13).darken).toBeCloseTo(0.2, 9);
    expect(fs(p, 12.0625).darken).toBeCloseTo(0.6375, 9);
    expect(fs(p, 15).darken).toBeCloseTo(1, 9);
  });
});

describe('fade ranges (added after user testing)', () => {
  const at = (state: RangeState, t: number) => fs(withMarkers([rg(10, 14, state)]), t);
  it('progress runs 0 to 1 across the range with no edge ramp', () => {
    const r = rg(10, 14, 'fade-to-black');
    if (r.kind !== 'range') throw new Error('range');
    expect(fadeProgress(r, 10)).toBe(0);
    expect(fadeProgress(r, 12)).toBe(0.5);
    expect(fadeProgress(r, 14)).toBe(1);
    expect(fadeProgress(r, 9)).toBe(0);
    expect(fadeProgress(r, 20)).toBe(1);
  });
  it('fade to black lerps the final darken to 1 by progress', () => {
    expect(at('fade-to-black', 10).darken).toBeCloseTo(0.35, 9);
    expect(at('fade-to-black', 12).darken).toBeCloseTo(0.675, 9);
    expect(at('fade-to-black', 14 - 1e-9).darken).toBeCloseTo(1, 6);
  });
  it('fade from black starts at exactly 1 and lands on the final darken', () => {
    expect(at('fade-from-black', 10).darken).toBe(1);
    expect(at('fade-from-black', 12).darken).toBeCloseTo(0.675, 9);
    expect(at('fade-from-black', 14 - 1e-9).darken).toBeCloseTo(0.35, 6);
  });
  it('fade to white drives the white overlay past the flash limit to 1; fade from white starts at exactly 1', () => {
    expect(at('fade-to-white', 10).flash).toBe(0);
    expect(at('fade-to-white', 12).flash).toBeCloseTo(0.5, 9);
    expect(at('fade-to-white', 14 - 1e-9).flash).toBeCloseTo(1, 6);
    expect(at('fade-to-white', 13.9).flash).toBeGreaterThan(DIAL_LIMIT.flash);
    expect(at('fade-from-white', 10).flash).toBe(1);
    expect(at('fade-from-white', 12).flash).toBeCloseTo(0.5, 9);
  });
  it('inside another range only darkness or whiteness fades; the outer range look stays', () => {
    const inDrop = fs(withMarkers([rg(8, 20, 'drop'), rg(10, 14, 'fade-to-black')]), 12);
    expect(inDrop.textScale).toBeCloseTo(1.1, 9);
    expect(inDrop.zoom).toBeCloseTo(0.04, 9);
    expect(inDrop.darken).toBeCloseTo(0.2 + 0.8 * 0.5, 9);
    const inFreeze = { ...withMarkers([rg(8, 20, 'freeze'), rg(10, 14, 'fade-to-white'), pt(12, 'punch')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [zoomKick] } };
    const fz = fs(inFreeze, 12, kickAt12);
    expect(fz.zoom).toBe(0);
    expect(fz.flash).toBeCloseTo(0.5, 9);
    expect(fs(withMarkers([rg(8, 20, 'blackout'), rg(10, 14, 'fade-from-white')]), 12).darken).toBeCloseTo(1, 9);
  });
  it('combines with a flash by max, not sum', () => {
    expect(fs(withMarkers([rg(10, 14, 'fade-to-white'), pt(12, 'flash')]), 12).flash).toBeCloseTo(0.6, 9);
    expect(fs(withMarkers([rg(10, 14, 'fade-to-white'), pt(13.2, 'flash')]), 13.2).flash).toBeCloseTo(0.8, 9);
  });
  it('does nothing outside the range and leaves text and waveform alone', () => {
    for (const s of ['fade-to-black', 'fade-from-black', 'fade-to-white', 'fade-from-white'] as RangeState[]) {
      expect(at(s, 9.99)).toEqual(fs(base, 9.99));
      expect(at(s, 14)).toEqual(fs(base, 14));
      expect(at(s, 12)).toMatchObject({ textScale: 1, waveGain: 1, zoom: 0, blank: 0 });
    }
  });
});

describe('hold ranges (added after user testing)', () => {
  const at = (state: RangeState, t: number) => fs(withMarkers([rg(10, 14, state)]), t);
  it('snap to full black or white inside the range with no ramp and do nothing outside', () => {
    expect(at('hold-black', 10).darken).toBe(1);
    expect(at('hold-black', 14 - 1e-9).darken).toBe(1);
    expect(at('hold-black', 10 - 1e-9)).toEqual(fs(base, 10 - 1e-9));
    expect(at('hold-black', 14)).toEqual(fs(base, 14));
    expect(at('hold-white', 10).flash).toBe(1);
    expect(at('hold-white', 14 - 1e-9).flash).toBe(1);
    expect(at('hold-white', 10 - 1e-9)).toEqual(fs(base, 10 - 1e-9));
    expect(at('hold-white', 14)).toEqual(fs(base, 14));
    expect(at('hold-white', 12)).toMatchObject({ textScale: 1, waveGain: 1, zoom: 0, blank: 0 });
  });
  it('fade to black, hold black, fade from black is continuous at both joins', () => {
    const p = withMarkers([rg(10, 14, 'fade-to-black'), rg(14, 18, 'hold-black'), rg(18, 22, 'fade-from-black')]);
    expect(fs(p, 14 - 1e-9).darken).toBeCloseTo(1, 6);
    expect(fs(p, 14).darken).toBe(1);
    expect(fs(p, 18 - 1e-9).darken).toBe(1);
    expect(fs(p, 18).darken).toBe(1);
    const w = withMarkers([rg(10, 14, 'fade-to-white'), rg(14, 18, 'hold-white'), rg(18, 22, 'fade-from-white')]);
    expect(fs(w, 14 - 1e-9).flash).toBeCloseTo(1, 6);
    expect(fs(w, 14).flash).toBe(1);
    expect(fs(w, 18 - 1e-9).flash).toBe(1);
    expect(fs(w, 18).flash).toBe(1);
  });
  it('hold white inside a Drop leaves the Drop text size and zoom alone', () => {
    const f = fs(withMarkers([rg(8, 20, 'drop'), rg(10, 14, 'hold-white')]), 12);
    expect(f.textScale).toBeCloseTo(1.1, 9);
    expect(f.zoom).toBeCloseTo(0.04, 9);
    expect(f.flash).toBe(1);
  });
});

describe('priority', () => {
  it('mappings add on top of the range state and point envelopes on top of both', () => {
    const p = { ...withMarkers([rg(10, 14, 'drop')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [zoomKick] } };
    expect(fs(p, 12, kickAt12).zoom).toBeCloseTo(0.04 + 0.25 * 0.08, 9);
    expect(fs(withMarkers([rg(10, 14, 'drop'), pt(12, 'punch')], p), 12, kickAt12).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
  });
  it('Freeze removes the mapping and envelope layers', () => {
    const p = { ...withMarkers([rg(10, 14, 'freeze'), pt(12, 'punch'), pt(12, 'flash'), pt(12, 'blank')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [zoomKick] } };
    expect(fs(p, 12, kickAt12)).toMatchObject({ zoom: 0, flash: 0, blank: 0, darken: 0.35, textScale: 1 });
  });
  it('blackout forces the overlay to 1 but a flash still shows above it', () => {
    const f = fs(withMarkers([rg(10, 14, 'blackout'), pt(12, 'flash')]), 12);
    expect(f.darken).toBeCloseTo(1, 9);
    expect(f.flash).toBeCloseTo(0.6, 9);
  });
});

describe('clip window, next line and determinism', () => {
  const clipped: Project = { ...base, tempo: null, clip: { start: 20, length: 15 }, textAlternates: ['A', 'B'] }; // window [20, 35)
  it('markers outside the clip do nothing', () => {
    expect(fs(withMarkers([pt(10, 'flash')], clipped), 10).flash).toBe(0);
    expect(fs(withMarkers([rg(5, 15, 'breakdown')], clipped), 10).darken).toBeCloseTo(0.35, 9);
    expect(fs(withMarkers([pt(25, 'flash')], clipped), 25).flash).toBeCloseTo(0.6, 9);
  });
  it('next line steps the text swap index for each marker from the clip start', () => {
    const p = withMarkers([pt(15, 'next-line'), pt(22, 'next-line'), pt(25, 'next-line'), pt(30, 'next-line')], clipped);
    expect(fs(p, 21).textSwapIndex).toBe(0);
    expect(fs(p, 22).textSwapIndex).toBe(1);
    expect(fs(p, 26).textSwapIndex).toBe(2);
    expect(fs(p, 31).textSwapIndex).toBe(0);
    expect(nextLineCount(p.markers, 26, 20, 35)).toBe(2);
    expect(fs(withMarkers(p.markers, { ...clipped, textAlternates: ['', ''] }), 26).textSwapIndex).toBe(0);
  });
  it('next lines add to the text swap mode', () => {
    const r = { preset: 'custom' as const, mappings: [], textSwap: 'bar' as const };
    expect(reactionAt(r, kickAt12, tempo, 2, 2.5, 0, { pulses: [], nextLines: 1 }).textSwapIndex).toBe(2);
    expect(reactionAt(r, null, tempo, 2, 1, 0, { pulses: [], nextLines: 1 }).textSwapIndex).toBe(1);
  });
  it('pulse times are the point markers inside the window', () => {
    expect(pulseTimes([pt(5, 'cut'), rg(21, 23, 'drop'), pt(25, 'flash'), pt(26, 'next-line'), pt(40, 'cut')], 20, 35)).toEqual([25, 26]);
  });
  it('is deterministic for the same (project, analysis, t)', () => {
    const p = withMarkers([rg(10, 16, 'blackout'), rg(12, 14, 'drop'), pt(12, 'punch'), pt(12.1, 'blank'), pt(12.2, 'next-line')]);
    for (const t of [11, 12.05, 12.3, 13.95]) expect(fs(p, t, kickAt12)).toEqual(fs(p, t, kickAt12));
  });
});

describe('blank in the scene', () => {
  it('fadeCommands multiplies every alpha', () => {
    const out = fadeCommands([{ op: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#fff', alpha: 0.5 }, { op: 'text', text: 'a', x: 0, y: 0, font: '10px a', fill: '#fff' }], 0.25);
    expect(out.map((c) => c.alpha)).toEqual([0.125, 0.25]);
  });
  it('the layout fades by 1 - blank and is untouched at 0', () => {
    const f = fs(base, 0);
    const cols = new Float32Array(120).fill(0.3);
    const plain = buildLayoutCommands(base, '9:16', 540, 960, f, cols);
    const faded = buildLayoutCommands(base, '9:16', 540, 960, { ...f, blank: 0.5 }, cols);
    expect(faded).toHaveLength(plain.length);
    faded.forEach((c, i) => expect(c.alpha).toBeCloseTo((plain[i].alpha ?? 1) * 0.5, 9));
    expect(f.blank).toBe(0);
  });
});

describe('marker source in frameState', () => {
  it('a point marker of any action drives a Marker mapping; markers outside the clip do not', () => {
    const map: Mapping = { ...zoomKick, source: 'marker', amount: 1 };
    const p = { ...withMarkers([pt(10, 'cut')]), reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [map] } };
    expect(fs(p, 10.01).zoom).toBeCloseTo(DIAL_LIMIT.zoom, 9);
    expect(fs(p, 10.2).zoom).toBe(0);
    const outside = { ...p, tempo: null, clip: { start: 20, length: 15 as const } };
    expect(fs(outside, 10.01).zoom).toBe(0);
  });
});
