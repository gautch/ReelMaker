import { describe, it, expect } from 'vitest';
import type { AnalysisResult } from '../src/analysis/types';
import { clipWindow } from '../src/model/clip';
import type { Marker } from '../src/model/markers';
import { jumpEnabled, jumpSources, jumpTarget, releasesFocus, runJump, type JumpKind, type JumpState } from '../src/ui/preview/transportJump';

const pt = (id: string, t: number): Marker => ({ id, kind: 'point', t, action: 'flash' });
const sc = (id: string, t: number): Marker => ({ id, kind: 'section', t, label: 'Verse' });
const st = (over: Partial<JumpState> = {}): JumpState => ({
  project: { markers: [sc('s', 10), pt('p', 14)], clip: { start: 0, length: 'full' }, tempo: null },
  analysis: null, audio: { duration: 60 }, exporting: false, ...over,
});
const fake = (t: number) => {
  const f = { now: t, seeks: [] as number[], time: () => f.now, seek: (x: number) => { f.seeks.push(x); f.now = x; } };
  return f;
};
const KINDS: JumpKind[] = ['section', 'prev', 'next'];

describe('transport jumps', () => {
  it('derives the sources from the clip window', () => {
    expect(jumpSources(st({ audio: null }))).toBeNull();
    expect(jumpSources(st())).toMatchObject({ duration: 60, clip: { start: 0, end: 60 }, sections: [] });
  });
  it('section start seeks the transport and reports no marker', () => {
    const f = fake(12);
    expect(runJump('section', st(), f)).toEqual({ t: 10, marker: null });
    expect(f.seeks).toEqual([10]);
    expect(runJump('section', st(), f)).toEqual({ t: 0, marker: null }); // pressed again within 1 s
  });
  it('previous and next seek to the neighbour marker and return it', () => {
    const f = fake(12);
    expect(runJump('next', st(), f)?.marker?.id).toBe('p');
    expect(f.seeks).toEqual([14]);
    expect(runJump('prev', st(), f)?.marker?.id).toBe('s');
    expect(f.seeks).toEqual([14, 10]);
  });
  it('does nothing when there is no marker in that direction', () => {
    const f = fake(20);
    expect(runJump('next', st(), f)).toBeNull();
    expect(f.seeks).toEqual([]);
  });
  it('everything is disabled with no audio and during an export', () => {
    for (const k of KINDS) {
      for (const s of [st({ audio: null }), st({ exporting: true })]) {
        expect(jumpEnabled(k, s)).toBe(false);
        const f = fake(12);
        expect(runJump(k, s, f)).toBeNull();
        expect(f.seeks).toEqual([]);
      }
    }
  });
  it('marker buttons are disabled with no marker inside the clip window', () => {
    const s = st({ project: { markers: [pt('late', 50)], clip: { start: 0, length: 30 }, tempo: null } });
    expect(jumpEnabled('prev', s)).toBe(false);
    expect(jumpEnabled('next', s)).toBe(false);
    expect(jumpEnabled('section', s)).toBe(true);
    expect(jumpTarget('section', s, 20)).toEqual({ t: 0, marker: null });
  });
  it('uses the bar-snapped clip window with a tempo', () => {
    const project = { markers: [] as Marker[], clip: { start: 7, length: 15 as const }, tempo: { bpm: 120, offset: 0 } };
    const w = clipWindow(project, 60);
    const s = st({ project: { ...project, markers: [pt('in', w.start + 3), pt('out', w.start + w.duration + 1)] } });
    expect(jumpTarget('section', s, w.start + 5)).toEqual({ t: w.start, marker: null });
    expect(jumpTarget('next', s, w.start + 3)).toBeNull();
    expect(jumpTarget('prev', s, w.start + 5)?.marker?.id).toBe('in');
  });
  it('releases focus only after a pointer click, not keyboard activation', () => {
    expect(releasesFocus(1)).toBe(true);
    expect(releasesFocus(2)).toBe(true);
    expect(releasesFocus(0)).toBe(false);
  });
  it('uses the analysed sections when there are no section markers', () => {
    const analysis = { sections: [{ start: 0, label: 'intro', confidence: 1 }, { start: 20, label: 'drop', confidence: 1 }] } as Pick<AnalysisResult, 'sections'>;
    const s = st({ analysis, project: { markers: [pt('p', 14)], clip: { start: 0, length: 'full' }, tempo: null } });
    expect(jumpTarget('section', s, 25)?.t).toBe(20);
  });
});
