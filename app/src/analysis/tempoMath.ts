import type { Tempo } from '../model/types';

export const BEATS_PER_BAR = 4;
export const MIN_BPM = 40;
export const MAX_BPM = 300;

const round1 = (x: number) => Math.round(x * 10) / 10;

export const beatLength = (bpm: number) => 60 / bpm;
export const barLength = (bpm: number) => (BEATS_PER_BAR * 60) / bpm;
export const wrap = (x: number, period: number) => {
  const r = x % period;
  const v = r < 0 ? r + period : r;
  return v >= period ? 0 : v;
};
export const normalizeOffset = (offset: number, bpm: number) => wrap(offset, barLength(bpm));
export const makeTempo = (bpm: number, offset: number): Tempo => ({ bpm, offset: normalizeOffset(offset, bpm) });

function gridTimes(period: number, offset: number, from: number, to: number): number[] {
  const out: number[] = [];
  const k0 = Math.ceil((from - offset) / period - 1e-9);
  for (let k = k0; ; k++) {
    const t = offset + k * period;
    if (t > to + 1e-9) break;
    out.push(t);
  }
  return out;
}

export const beatTimes = (t: Tempo, from: number, to: number) => gridTimes(beatLength(t.bpm), t.offset, from, to);
export const barTimes = (t: Tempo, from: number, to: number) => gridTimes(barLength(t.bpm), t.offset, from, to);

export function nearestBar(t: Tempo, time: number): number {
  const bl = barLength(t.bpm);
  return t.offset + Math.round((time - t.offset) / bl) * bl;
}

/** 1-based number of the bar line nearest to `time` (the bar line at `offset` is bar 1). */
export function barIndexAt(t: Tempo, time: number): number {
  return Math.round((time - t.offset) / barLength(t.bpm)) + 1;
}

export function halveTempo(t: Tempo): Tempo | null {
  const bpm = round1(t.bpm / 2);
  return bpm < MIN_BPM ? null : makeTempo(bpm, t.offset);
}

export function doubleTempo(t: Tempo): Tempo | null {
  const bpm = round1(t.bpm * 2);
  return bpm > MAX_BPM ? null : makeTempo(bpm, t.offset);
}

export const setBpm = (t: Tempo | null, bpm: number): Tempo => makeTempo(bpm, t?.offset ?? 0);
export const nudgeOffset = (t: Tempo, deltaSec: number): Tempo => makeTempo(t.bpm, t.offset + deltaSec);

export function parseBpm(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = round1(parseFloat(s));
  return v >= MIN_BPM && v <= MAX_BPM ? v : null;
}

export const barsForLength = (seconds: number, bpm: number) => Math.max(1, Math.round((seconds * bpm) / 240));

export const formatBpm = (bpm: number) => (Number.isInteger(bpm) ? String(bpm) : bpm.toFixed(1));

export function signedOffsetDelta(current: number, baseline: number, bpm: number): number {
  const bl = barLength(bpm);
  let d = wrap(current - baseline, bl);
  if (d > bl / 2) d -= bl;
  return d;
}

export function formatSignedSeconds(d: number): string {
  return `${d >= 0 ? '+' : '-'}${Math.abs(d).toFixed(3)} s`;
}
