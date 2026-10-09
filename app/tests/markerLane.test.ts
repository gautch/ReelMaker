import { describe, it, expect } from 'vitest';
import { MAX_MARKERS, type Marker } from '../src/model/markers';
import { canAddMarker, draftFor, editOpts, fitLabel, laneShapes, markerHit, parseTimeText, rangeStartingAt, timeCommit } from '../src/ui/timeline/markerLane';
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

describe('fade lane labels', () => {
  it('uses short distinct lane labels for the fades and a grey band for the white ones', () => {
    const fades: Marker[] = (['fade-to-black', 'fade-from-black', 'fade-to-white', 'fade-from-white'] as const).map((state, i) => ({ id: `f${i}`, kind: 'range', t: i * 2, end: i * 2 + 1, state }));
    const s = laneShapes(fades, vp, 100, 10, 0, 10);
    expect(s.map((x) => x.label)).toEqual(['To blk', 'From blk', 'To wht', 'From wht']);
    expect(s.map((x) => x.color)).toEqual(['--viz-marker-range', '--viz-marker-range', '--color-grey-400', '--color-grey-400']);
    expect(RANGE_LABEL['fade-to-white']).toBe('Fade to white');
    const holds: Marker[] = (['hold-black', 'hold-white'] as const).map((state, i) => ({ id: `h${i}`, kind: 'range', t: i * 2, end: i * 2 + 1, state }));
    const h = laneShapes(holds, vp, 100, 10, 0, 10);
    expect(h.map((x) => [x.label, x.color])).toEqual([['Hold blk', '--viz-marker-range'], ['Hold wht', '--color-grey-400']]);
    expect([RANGE_LABEL['hold-black'], RANGE_LABEL['hold-white']]).toEqual(['Hold black', 'Hold white']);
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
  it('picks the nearer edge of a range narrower than two edge zones, so its start stays grabbable', () => {
    const narrow: Marker[] = [{ id: 'n', kind: 'range', t: 2, end: 2.6, state: 'drop' }]; // 20 px to 26 px
    expect(markerHit(narrow, vp, 100, 10, 21, 25)).toEqual({ id: 'n', part: 'start' });
    expect(markerHit(narrow, vp, 100, 10, 18, 25)).toEqual({ id: 'n', part: 'start' });
    expect(markerHit(narrow, vp, 100, 10, 25, 25)).toEqual({ id: 'n', part: 'end' });
    expect(markerHit(narrow, vp, 100, 10, 29, 25)).toEqual({ id: 'n', part: 'end' });
  });
});

describe('fitLabel', () => {
  const measure = (s: string) => s.length * 10;
  it('keeps a label that fits and truncates one that does not with an ellipsis', () => {
    expect(fitLabel('Intro', 60, measure)).toBe('Intro');
    expect(fitLabel('Breakdown', 50, measure)).toBe('Brea\u2026');
    expect(fitLabel('Breakdown', 5, measure)).toBe('');
  });
});

describe('parseTimeText', () => {
  it('reads seconds with an optional unit and rejects anything else', () => {
    expect(parseTimeText('12.5')).toBe(12.5);
    expect(parseTimeText(' 3.250 s ')).toBe(3.25);
    expect(parseTimeText('0')).toBe(0);
    expect(parseTimeText('')).toBeNull();
    expect(parseTimeText('abc')).toBeNull();
    expect(parseTimeText('-1')).toBeNull();
    expect(parseTimeText('Infinity')).toBeNull();
  });
});

describe('editOpts', () => {
  it('gives every one-off marker edit its own gesture key', () => {
    const a = editOpts('Deleted marker'), b = editOpts('Deleted marker');
    expect(a.label).toBe('Deleted marker');
    expect(a.key).not.toBe(b.key);
  });
});

describe('draftFor', () => {
  it('builds the draft for the chosen type', () => {
    expect(draftFor('punch', 3, 'drop', null)).toEqual({ kind: 'point', t: 3, action: 'punch' });
    expect(draftFor('section', 3, 'drop', null)).toEqual({ kind: 'section', t: 3, label: 'Section' });
    expect(draftFor('range', 3, 'freeze', { bpm: 120, offset: 0 })).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
    expect(draftFor('range', 3, 'freeze', null)).toEqual({ kind: 'range', t: 3, end: 5, state: 'freeze' });
  });
});

describe('timeCommit', () => {
  it('returns the new time only when the text parses and differs from the current time by more than 0.5 ms', () => {
    expect(timeCommit('12.346', 12.3456)).toBeNull(); // the seeded, rounded text: no-op
    expect(timeCommit('12.3455', 12.3456)).toBeNull();
    expect(timeCommit('12.5', 12.3456)).toBe(12.5);
    expect(timeCommit('abc', 1)).toBeNull();
    expect(timeCommit('', 1)).toBeNull();
  });
});

describe('canAddMarker', () => {
  const full: Marker[] = Array.from({ length: MAX_MARKERS }, (_, i) => ({ id: `m${i}`, kind: 'point' as const, t: i, action: 'flash' as const }));
  it('refuses a new marker at the cap but allows one that merges into a twin', () => {
    expect(canAddMarker(ms, { kind: 'point', t: 1, action: 'cut' })).toBe(true);
    expect(canAddMarker(full, { kind: 'point', t: 0.5, action: 'cut' })).toBe(false);
    expect(canAddMarker(full, { kind: 'point', t: 3.0004, action: 'cut' })).toBe(true);
    expect(canAddMarker(full, { kind: 'section', t: 3, label: 'x' })).toBe(false);
  });
});

describe('rangeStartingAt', () => {
  it('finds a range whose start is within 1 ms', () => {
    expect(rangeStartingAt(ms, 2.0005)?.id).toBe('r');
    expect(rangeStartingAt(ms, 2.01)).toBeNull();
    expect(rangeStartingAt(ms, 5)).toBeNull(); // a point, not a range
  });
});
