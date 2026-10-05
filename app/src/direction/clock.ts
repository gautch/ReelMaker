import type { Direction, Tempo } from '../model/types';
import type { AnalysisResult } from '../analysis/types';
import { cutIndexAt, triggerTimes } from '../cuts/schedule';

export interface DirectionClock { clipStart: number; flips: number[]; prefix: number[] }

export function flipTimes(d: Direction, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number): number[] {
  return d.enabled ? triggerTimes(d.every, d.minGap, analysis, tempo, from, to) : [];
}

export function buildDirectionClock(flips: number[], clipStart: number): DirectionClock {
  const prefix: number[] = [];
  for (let i = 0; i < flips.length; i++) {
    if (i === 0) prefix.push(flips[0] - clipStart);
    else prefix.push(prefix[i - 1] + (i % 2 === 1 ? -1 : 1) * (flips[i] - flips[i - 1]));
  }
  return { clipStart, flips, prefix };
}

export function positionAt(c: DirectionClock, t: number): number {
  const n = cutIndexAt(c.flips, t);
  if (n === 0) return t - c.clipStart;
  return c.prefix[n - 1] + (n % 2 === 0 ? 1 : -1) * (t - c.flips[n - 1]);
}

export function directionAt(c: DirectionClock, t: number): 1 | -1 {
  return cutIndexAt(c.flips, t) % 2 === 0 ? 1 : -1;
}

export function reverseSpans(flips: number[], clipEnd: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < flips.length; i += 2) out.push([flips[i], i + 1 < flips.length ? flips[i + 1] : clipEnd]);
  return out;
}

export function summarizeFlips(flips: number[], clipDur: number): string {
  if (flips.length === 0) return 'No flips';
  return `a flip about every ${(clipDur / (flips.length + 1)).toFixed(1)} s`;
}

export function createClockPlanner(): (d: Direction, analysis: AnalysisResult | null, tempo: Tempo | null, from: number, to: number) => DirectionClock | null {
  let key: [Direction, AnalysisResult | null, Tempo | null, number, number] | null = null;
  let last: DirectionClock | null = null;
  return (d, analysis, tempo, from, to) => {
    if (key && key[0] === d && key[1] === analysis && key[2] === tempo && key[3] === from && key[4] === to) return last;
    const flips = flipTimes(d, analysis, tempo, from, to);
    last = flips.length ? buildDirectionClock(flips, from) : null;
    key = [d, analysis, tempo, from, to];
    return last;
  };
}
