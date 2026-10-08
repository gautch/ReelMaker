import { describe, it, expect } from 'vitest';
import type { Marker } from '../src/model/markers';
import { draftFor, laneShapes, markerHit, markerTimeText } from '../src/ui/timeline/markerLane';
import { MARKER_TYPES, POINT_COLOR, RANGE_LABEL, typeLabel } from '../src/ui/timeline/markerLabels';

const vp = { start: 0, span: 10 }; // 10 px per second at width 100
const ms: Marker[] = [
  { id: 's1', kind: 'section', t: 0, label: 'Intro' },
  { id: 'r', kind: 'range', t: 2, end: 4, state: 'drop' },
  { id: 'p', kind: 'point', t: 5, action: 'cut' },
  { id: 's2', kind: 'section', t: 6, label: '' },
  { id: 'q', kind: 'point', t: 9, action: 'flash' },
];

describe('marker lane labels', () => {
  it('lists the types in toolbar order', () => {
    expect(MARKER_TYPES.map((t) => t.label)).toEqual(['Flash', 'Cut', 'Punch', 'Next line', 'Blank', 'Section', 'Range']);
    expect(typeLabel('next-line')).toBe('Next line');
    expect(RANGE_LABEL.blackout).toBe('Blackout');
    expect(POINT_COLOR.cut).toBe('--viz-marker-point');
  });
});

describe('laneShapes', () => {
  it('maps markers to shapes, sections ending at the next section or the track end, greyed outside the clip', () => {
    const s = laneShapes(ms, vp, 100, 10, 0, 8);
    expect(s.map((x) => [x.id, Math.round(x.x0), Math.round(x.x1), x.label, x.inClip])).toEqual([
      ['s1', 0, 60, 'Intro', true],
      ['r', 20, 40, 'Drop', true],
      ['p', 50, 50, 'Cut', true],
      ['s2', 60, 100, 'Section', true],
      ['q', 90, 90, 'Flash', false],
    ]);
    expect(s.find((x) => x.id === 'p')!.color).toBe('--viz-marker-point');
    expect(s.find((x) => x.id === 'r')!.color).toBe('--viz-marker-range');
  });
  it('drops shapes outside the view', () => {
    expect(laneShapes(ms, { start: 20, span: 10 }, 100, 10, 0, 30)).toEqual([]);
  });
});

describe('markerHit', () => {
  it('finds points in the point row, range edges and bodies in the range row, sections in the top row', () => {
    expect(markerHit(ms, vp, 100, 10, 51, 45)).toEqual({ id: 'p', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 57, 45)).toBeNull();
    expect(markerHit(ms, vp, 100, 10, 21, 25)).toEqual({ id: 'r', part: 'start' });
    expect(markerHit(ms, vp, 100, 10, 39, 25)).toEqual({ id: 'r', part: 'end' });
    expect(markerHit(ms, vp, 100, 10, 30, 25)).toEqual({ id: 'r', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 50, 25)).toBeNull();
    expect(markerHit(ms, vp, 100, 10, 30, 5)).toEqual({ id: 's1', part: 'body' });
    expect(markerHit(ms, vp, 100, 10, 70, 5)).toEqual({ id: 's2', part: 'body' });
  });
});

describe('draftFor and markerTimeText', () => {
  it('builds the draft for the chosen type', () => {
    expect(draftFor('punch', 3, 'drop', null)).toEqual({ kind: 'point', t: 3, action: 'punch' });
    expect(draftFor('section', 3, 'drop', null)).toEqual({ kind: 'section', t: 3, label: 'Section' });
    expect(draftFor('range', 3, 'freeze', { bpm: 120, offset: 0 })).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
    expect(draftFor('range', 3, 'freeze', null)).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
  });
  it('formats the exact time', () => {
    expect(markerTimeText({ id: 'a', kind: 'point', t: 12.3456, action: 'cut' })).toBe('12.346 s');
    expect(markerTimeText({ id: 'b', kind: 'range', t: 2, end: 4, state: 'drop' })).toBe('2.000 s - 4.000 s');
  });
});
