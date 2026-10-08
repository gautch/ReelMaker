import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import {
  addMarker, compareMarkers, defaultRangeLength, markersAt, moveMarker, neighbourMarker, newMarkerId, quarterBeat, removeMarker,
  replaceSections, reseedMarkerIds, resizeRange, sectionsFromDetected, setRangeSpan, snapToGrid, sortMarkers, updateMarker,
  type Marker, type PointAction, type RangeState,
} from '../src/model/markers';

const t120 = { bpm: 120, offset: 0.1 }; // beat 0.5 s, quarter beat 0.125 s
const ctx = { tempo: t120, duration: 60 };
const free = { tempo: null, duration: 60 };
const pt = (id: string, t: number, action: PointAction = 'flash'): Marker => ({ id, kind: 'point', t, action });
const rg = (id: string, t: number, end: number, state: RangeState = 'drop'): Marker => ({ id, kind: 'range', t, end, state });
const sc = (id: string, t: number, label = 'Verse'): Marker => ({ id, kind: 'section', t, label });
const SPANS: Record<PointAction, number> = { flash: 0.25, punch: 0.3, blank: 0.3, 'next-line': 0, cut: 0 };
const spanOf = (a: PointAction) => SPANS[a];

describe('marker model', () => {
  it('defaults to no markers', () => expect(defaultProject.markers).toEqual([]));
  it('sorts by time, then id', () => {
    expect(sortMarkers([pt('b', 2), pt('c', 1), pt('a', 2)]).map((m) => m.id)).toEqual(['c', 'a', 'b']);
    expect(compareMarkers(pt('a', 1), pt('b', 1))).toBeLessThan(0);
  });
  it('snaps to the nearest beat with a tempo and leaves the time alone without one', () => {
    expect(snapToGrid(1.3, t120)).toBeCloseTo(1.1, 9);
    expect(snapToGrid(1.4, t120)).toBeCloseTo(1.6, 9);
    expect(snapToGrid(1.37, null)).toBe(1.37);
  });
  it('quarter beat and default range length', () => {
    expect(quarterBeat(t120)).toBeCloseTo(0.125, 9);
    expect(quarterBeat(null)).toBe(0.15);
    expect(defaultRangeLength(t120)).toBeCloseTo(2, 9);
    expect(defaultRangeLength(null)).toBe(2);
  });
  it('addMarker inserts sorted with a fresh id and returns it', () => {
    const a = addMarker([pt('x', 5)], { kind: 'point', t: 3, action: 'cut' }, ctx);
    expect(a.markers.map((m) => m.t)).toEqual([3, 5]);
    expect(a.markers[0]).toEqual({ id: a.id, kind: 'point', t: 3, action: 'cut' });
    expect(a.id).not.toBe('x');
  });
  it('merges a marker of the same kind closer than 1 ms, keeping the old id', () => {
    const r = addMarker([pt('x', 5, 'flash')], { kind: 'point', t: 5.0005, action: 'punch' }, ctx);
    expect(r.id).toBe('x');
    expect(r.markers).toEqual([{ id: 'x', kind: 'point', t: 5.0005, action: 'punch' }]);
    expect(addMarker([pt('x', 5)], { kind: 'section', t: 5.0005, label: 'A' }, ctx).markers).toHaveLength(2);
    expect(addMarker([pt('x', 5)], { kind: 'point', t: 5.002, action: 'cut' }, ctx).markers).toHaveLength(2);
  });
  it('returns the same array when the draft is identical to its twin', () => {
    const ms = [pt('x', 5, 'flash')];
    const r = addMarker(ms, { kind: 'point', t: 5, action: 'flash' }, ctx);
    expect(r.markers).toBe(ms);
    expect(r.id).toBe('x');
  });
  it('clamps times into the track and ranges to the minimum length', () => {
    expect(addMarker([], { kind: 'point', t: -2, action: 'cut' }, ctx).markers[0].t).toBe(0);
    expect(addMarker([], { kind: 'point', t: 99, action: 'cut' }, ctx).markers[0].t).toBe(60);
    expect(addMarker([], { kind: 'range', t: 10, end: 10.01, state: 'drop' }, ctx).markers[0]).toMatchObject({ t: 10, end: 10.125 });
    expect(addMarker([], { kind: 'range', t: 10, end: 10.01, state: 'drop' }, free).markers[0]).toMatchObject({ t: 10, end: 10.15 });
    expect(addMarker([], { kind: 'range', t: 59.99, end: 60, state: 'drop' }, ctx).markers[0]).toMatchObject({ t: 59.875, end: 60 });
  });
  it('truncates section labels', () => {
    const m = addMarker([], { kind: 'section', t: 1, label: 'x'.repeat(80) }, ctx).markers[0];
    expect(m.kind === 'section' ? m.label.length : -1).toBe(40);
  });
  it('moveMarker moves a point or a section and keeps a range length, inside the track', () => {
    const ms = [pt('p', 1), rg('r', 4, 6), sc('s', 8)];
    expect(moveMarker(ms, 'p', 9, ctx).map((m) => m.id)).toEqual(['r', 's', 'p']);
    expect(moveMarker(ms, 'r', 59, ctx).find((m) => m.id === 'r')).toMatchObject({ t: 58, end: 60 });
    expect(moveMarker(ms, 'r', -3, ctx).find((m) => m.id === 'r')).toMatchObject({ t: 0, end: 2 });
    expect(moveMarker(ms, 'p', 1, ctx)).toBe(ms);
    expect(moveMarker(ms, 'nope', 3, ctx)).toBe(ms);
  });
  it('resizeRange moves one end and keeps the minimum length', () => {
    const ms = [rg('r', 4, 6)];
    expect(resizeRange(ms, 'r', 'end', 9, ctx)[0]).toMatchObject({ t: 4, end: 9 });
    expect(resizeRange(ms, 'r', 'start', 2, ctx)[0]).toMatchObject({ t: 2, end: 6 });
    expect(resizeRange(ms, 'r', 'end', 3, ctx)[0]).toMatchObject({ t: 4, end: 4.125 });
    expect(resizeRange(ms, 'r', 'start', 7, ctx)[0]).toMatchObject({ t: 5.875, end: 6 });
    expect(resizeRange(ms, 'r', 'end', 99, ctx)[0]).toMatchObject({ end: 60 });
    expect(resizeRange(ms, 'r', 'end', 6, ctx)).toBe(ms);
  });
  it('resizeRange never lets the end pass the track end, moving the start back if needed', () => {
    const r = resizeRange([rg('r', 59.95, 60)], 'r', 'end', 59.99, ctx)[0];
    expect(r).toMatchObject({ end: 60 });
    expect(r.t).toBeCloseTo(59.875, 9);
    const s = resizeRange([rg('r', 59.95, 60)], 'r', 'end', 99, ctx)[0];
    expect(s.kind === 'range' ? s.end : -1).toBeLessThanOrEqual(60);
  });
  it('setRangeSpan sets both ends with the minimum length', () => {
    expect(setRangeSpan([rg('r', 4, 6)], 'r', 1, 3, ctx)[0]).toMatchObject({ t: 1, end: 3 });
    expect(setRangeSpan([rg('r', 4, 6)], 'r', 1, 1, ctx)[0]).toMatchObject({ t: 1, end: 1.125 });
  });
  it('removeMarker and updateMarker', () => {
    const ms = [pt('p', 1), rg('r', 4, 6), sc('s', 8)];
    expect(removeMarker(ms, 'r').map((m) => m.id)).toEqual(['p', 's']);
    expect(removeMarker(ms, 'zz')).toBe(ms);
    expect(updateMarker(ms, 'p', { action: 'blank' })[0]).toMatchObject({ action: 'blank' });
    expect(updateMarker(ms, 'r', { state: 'freeze' })[1]).toMatchObject({ state: 'freeze' });
    expect(updateMarker(ms, 's', { label: 'Chorus' })[2]).toMatchObject({ label: 'Chorus' });
    expect(updateMarker(ms, 'p', { state: 'freeze' })).toBe(ms);
    expect(updateMarker(ms, 's', { label: 'Verse' })).toBe(ms);
  });
  it('markersAt returns the active ranges and the running point envelopes inside the window', () => {
    const ms = sortMarkers([pt('f', 10, 'flash'), pt('c', 10, 'cut'), pt('n', 10.1, 'next-line'), pt('b', 10.2, 'blank'), rg('r1', 9, 12), rg('r2', 11, 13), sc('s', 0)]);
    const a = markersAt(ms, 10.1, spanOf);
    expect(a.ranges.map((r) => r.id)).toEqual(['r1']);
    expect(a.points.map((p) => p.marker.id)).toEqual(['f']);
    expect(a.points[0].u).toBeCloseTo(0.1, 9);
    expect(markersAt(ms, 10.3, spanOf).points.map((p) => p.marker.id)).toEqual(['b']);
    expect(markersAt(ms, 11.5, spanOf).ranges.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(markersAt(ms, 12, spanOf).ranges.map((r) => r.id)).toEqual(['r2']);
    const w = markersAt(ms, 10.1, spanOf, 10.05, 30);
    expect(w.points).toEqual([]);
    expect(w.ranges.map((r) => r.id)).toEqual(['r1']);
    expect(markersAt(ms, 11.5, spanOf, 0, 10.5).ranges.map((r) => r.id)).toEqual(['r1']);
  });
  it('neighbourMarker finds the previous and next marker start', () => {
    const ms = [pt('a', 1), rg('b', 3, 5), sc('c', 7)];
    expect(neighbourMarker(ms, 3, 1)?.id).toBe('c');
    expect(neighbourMarker(ms, 3, -1)?.id).toBe('a');
    expect(neighbourMarker(ms, 3.0005, -1)?.id).toBe('a');
    expect(neighbourMarker(ms, 8, 1)).toBeNull();
    expect(neighbourMarker(ms, 0.5, -1)).toBeNull();
  });
  it('detected sections become section markers on the bar grid, the first at 0', () => {
    const tempo = { bpm: 120, offset: 0 }; // bar 2 s
    const d = sectionsFromDetected([{ start: 0.7, label: 'intro' }, { start: 8.3, label: 'drop' }, { start: 8.9, label: 'break' }, { start: 15.2, label: 'outro' }], tempo, 20);
    expect(d).toEqual([{ kind: 'section', t: 0, label: 'Intro' }, { kind: 'section', t: 8, label: 'Drop' }, { kind: 'section', t: 16, label: 'Outro' }]);
    expect(sectionsFromDetected([{ start: 3.3, label: 'verse' }], null, 20)).toEqual([{ kind: 'section', t: 0, label: 'Verse' }]);
    expect(sectionsFromDetected([], tempo, 20)).toEqual([]);
  });
  it('replaceSections swaps every section marker and keeps the rest', () => {
    const out = replaceSections([sc('s1', 0), pt('p', 2), sc('s2', 5)], [{ kind: 'section', t: 0, label: 'Intro' }, { kind: 'section', t: 4, label: 'Drop' }]);
    expect(out.map((m) => m.kind)).toEqual(['section', 'point', 'section']);
    expect(out.flatMap((m) => (m.kind === 'section' ? [m.label] : []))).toEqual(['Intro', 'Drop']);
    expect(out.some((m) => m.id === 's1' || m.id === 's2')).toBe(false);
  });
  it('reseedMarkerIds keeps new ids above loaded ones', () => {
    reseedMarkerIds([{ id: 'k500' }, { id: 'zz' }]);
    expect(Number(newMarkerId().slice(1))).toBeGreaterThan(500);
  });
});
