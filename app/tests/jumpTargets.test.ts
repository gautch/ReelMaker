import { describe, it, expect } from 'vitest';
import type { Marker, PointAction } from '../src/model/markers';
import {
  SECTION_BACK_GRACE, markerTarget, markersInClip, sectionStarts, sectionStartTarget, type JumpSources,
} from '../src/model/jumpTargets';

const pt = (id: string, t: number, action: PointAction = 'flash'): Marker => ({ id, kind: 'point', t, action });
const rg = (id: string, t: number, end: number): Marker => ({ id, kind: 'range', t, end, state: 'drop' });
const sc = (id: string, t: number, label = 'Verse'): Marker => ({ id, kind: 'section', t, label });
const src = (over: Partial<JumpSources> = {}): JumpSources => ({ markers: [], sections: [], tempo: null, duration: 60, clip: { start: 0, end: 60 }, ...over });
const detected = [{ start: 0.4, label: 'intro' }, { start: 8.3, label: 'drop' }, { start: 15.9, label: 'outro' }];

describe('sectionStarts', () => {
  it('uses the section markers inside the clip plus the clip start', () => {
    expect(sectionStarts(src({ markers: [sc('a', 4), pt('p', 6), sc('b', 10), sc('c', 50)], clip: { start: 2, end: 30 } }))).toEqual([2, 4, 10]);
  });
  it('does not repeat a section marker at the clip start', () => {
    expect(sectionStarts(src({ markers: [sc('a', 2)], clip: { start: 2, end: 30 } }))).toEqual([2]);
  });
  it('falls back to the analysed sections, placed like the SECTIONS lane, when the project has no section markers', () => {
    expect(sectionStarts(src({ sections: detected, tempo: { bpm: 120, offset: 0 }, markers: [pt('p', 5)] }))).toEqual([0, 8, 16]);
    expect(sectionStarts(src({ sections: detected, tempo: null }))).toEqual([0, 8.3, 15.9]);
  });
  it('section markers win over analysed sections even when none is inside the clip', () => {
    expect(sectionStarts(src({ markers: [sc('a', 50)], sections: detected, clip: { start: 0, end: 30 } }))).toEqual([0]);
  });
  it('with no sections at all only the clip start counts', () => {
    expect(sectionStarts(src({ clip: { start: 12, end: 42 } }))).toEqual([12]);
  });
  it('drops starts before the clip and at or after the clip end', () => {
    expect(sectionStarts(src({ markers: [sc('z', 1), sc('b', 29.9), sc('a', 30)], clip: { start: 2, end: 30 } }))).toEqual([2, 29.9]);
  });
});

describe('sectionStartTarget', () => {
  const s = src({ markers: [sc('a', 10), sc('b', 20)] });
  it('jumps to the start of the current section', () => {
    expect(sectionStartTarget(15, s)).toBe(10);
    expect(sectionStartTarget(25, s)).toBe(20);
    expect(sectionStartTarget(5, s)).toBe(0);
  });
  it('within 1 s after a start goes to the previous start', () => {
    expect(SECTION_BACK_GRACE).toBe(1);
    expect(sectionStartTarget(10, s)).toBe(0);
    expect(sectionStartTarget(10.99, s)).toBe(0);
    expect(sectionStartTarget(11, s)).toBe(10);
    expect(sectionStartTarget(20.5, s)).toBe(10);
  });
  it('never goes before the clip start', () => {
    expect(sectionStartTarget(0.5, s)).toBe(0);
    const c = src({ markers: [sc('a', 3), sc('b', 20)], clip: { start: 8, end: 38 } });
    expect(sectionStartTarget(8.4, c)).toBe(8);
    expect(sectionStartTarget(2, c)).toBe(8); // playhead before the clip
    expect(sectionStartTarget(25, c)).toBe(20);
  });
  it('jumps to the clip start with no sections', () => {
    expect(sectionStartTarget(25, src({ clip: { start: 12, end: 42 } }))).toBe(12);
  });
  it('uses the analysed sections when there are no section markers', () => {
    const a = src({ sections: detected, markers: [pt('p', 3)] });
    expect(sectionStartTarget(12, a)).toBe(8.3);
    expect(sectionStartTarget(9, a)).toBe(0);
  });
});

describe('markersInClip and markerTarget', () => {
  const ms = [pt('a', 1), rg('r', 3, 8), sc('s', 7), pt('b', 12), pt('z', 40)];
  const clip = { start: 2, end: 30 };
  it('keeps markers whose start is inside the clip (a range counts at its start)', () => {
    expect(markersInClip(ms, clip).map((m) => m.id)).toEqual(['r', 's', 'b']);
    expect(markersInClip([rg('r0', 1, 5)], clip)).toEqual([]);
  });
  it('finds the next and previous marker of any kind inside the clip', () => {
    expect(markerTarget(3, ms, clip, 1)?.id).toBe('s');
    expect(markerTarget(3, ms, clip, -1)).toBeNull(); // 'a' is before the clip
    expect(markerTarget(10, ms, clip, -1)?.id).toBe('s');
    expect(markerTarget(12, ms, clip, 1)).toBeNull(); // 'z' is after the clip
    expect(markerTarget(20, ms, clip, -1)?.id).toBe('b');
    expect(markerTarget(2.5, ms, clip, 1)?.id).toBe('r');
  });
  it('uses the neighbour rule of the [ and ] keys (1 ms tolerance)', () => {
    expect(markerTarget(7.0005, ms, clip, -1)?.id).toBe('r');
    expect(markerTarget(6.9995, ms, clip, 1)?.id).toBe('b');
  });
  it('steps through markers at the same time in sorted order', () => {
    const ms2 = [pt('p', 5), sc('q', 5), pt('n', 9)];
    expect(markerTarget(2, ms2, clip, 1)?.id).toBe('p');
    expect(markerTarget(5, ms2, clip, 1)?.id).toBe('n');
    expect(markerTarget(9, ms2, clip, -1)?.id).toBe('q');
  });
  it('returns null with no markers in the clip', () => {
    expect(markerTarget(10, [pt('z', 40)], clip, 1)).toBeNull();
    expect(markerTarget(10, [], clip, -1)).toBeNull();
  });
});
