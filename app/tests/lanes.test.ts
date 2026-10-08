import { describe, it, expect } from 'vitest';
import { gridLines, visibleTicks, sectionRects, sectionColorVar, visibleCutTicks, visibleSpans, stemLanes } from '../src/ui/timeline/lanes';

const tempo = { bpm: 120, offset: 0 }; // beat 0.5 s, bar 2 s
const vp = { start: 0, span: 20 };      // 20 s over 1000 px => 50 px/s

describe('gridLines', () => {
  it('draws nothing for none', () => { expect(gridLines(tempo, vp, 1000, 'none')).toEqual([]); });
  it('draws bar lines for bars', () => {
    const g = gridLines(tempo, vp, 1000, 'bars');
    expect(g.length).toBe(11);               // 0,2,...,20
    expect(g.every((l) => l.bar)).toBe(true);
    expect(g[1].x).toBeCloseTo(100, 6);
  });
  it('marks bar lines among beat lines for beats', () => {
    const g = gridLines(tempo, vp, 1000, 'beats');
    expect(g.length).toBe(41);
    expect(g.filter((l) => l.bar).length).toBe(11);
    expect(g[4].bar).toBe(true);
    expect(g[1].bar).toBe(false);
  });
  it('falls back to bars when beats would be too dense, and to nothing when bars are too dense', () => {
    const dense = { start: 0, span: 600 }; // 1.67 px/s => 0.83 px/beat, 3.3 px/bar
    expect(gridLines(tempo, dense, 1000, 'beats')).toEqual([]);
    const mid = { start: 0, span: 200 };   // 5 px/s => 2.5 px/beat, 10 px/bar
    const g = gridLines(tempo, mid, 1000, 'beats');
    expect(g.every((l) => l.bar)).toBe(true);
    expect(g.length).toBeGreaterThan(0);
  });
});

describe('visibleTicks', () => {
  it('returns only hits inside the view with their pixel positions', () => {
    const hits = [{ t: 1, strength: 0.5 }, { t: 5, strength: 1 }, { t: 25, strength: 0.2 }];
    const out = visibleTicks(hits, { start: 2, span: 10 }, 500);
    expect(out).toEqual([{ x: 150, strength: 1 }]);
  });
});

describe('visibleCutTicks', () => {
  it('maps cut times inside the viewport to x positions', () => {
    const v = { start: 10, span: 10 };
    expect(visibleCutTicks([5, 10, 12.5, 20, 25], v, 100)).toEqual([0, 25, 100]);
  });
});

describe('visibleSpans', () => {
  it('clips time spans to the viewport and maps them to x ranges', () => {
    const v = { start: 10, span: 10 };
    expect(visibleSpans([[0, 5], [5, 12], [14, 16], [18, 30], [30, 40]], v, 100)).toEqual([{ x: 0, w: 20 }, { x: 40, w: 20 }, { x: 80, w: 20 }]);
  });
});

describe('sectionRects', () => {
  const sections = [
    { start: 0, label: 'intro' as const, confidence: 0.6 },
    { start: 8.1, label: 'drop' as const, confidence: 0.7 },   // re-snaps to the bar line at 8
    { start: 24, label: 'outro' as const, confidence: 0.6 },
  ];
  it('snaps boundaries to bar lines and fills to the track end', () => {
    const r = sectionRects(sections, tempo, 40, { start: 0, span: 40 }, 800);
    expect(r.map((s) => [s.label, s.start, s.end])).toEqual([['intro', 0, 8], ['drop', 8, 24], ['outro', 24, 40]]);
    expect(r[1].x).toBeCloseTo(160, 6);
    expect(r[1].w).toBeCloseTo(320, 6);
  });
  it('clips to the view and drops sections outside it', () => {
    const r = sectionRects(sections, tempo, 40, { start: 10, span: 10 }, 1000);
    expect(r).toHaveLength(1);
    expect(r[0].label).toBe('drop');
    expect(r[0].x).toBe(0);
    expect(r[0].w).toBe(1000);
  });
  it('keeps raw starts when there is no tempo', () => {
    const r = sectionRects(sections, null, 40, { start: 0, span: 40 }, 800);
    expect(r[1].start).toBe(8.1);
  });
});

describe('sectionColorVar', () => {
  it('maps every label to a data-viz token', () => {
    for (const l of ['intro', 'verse', 'build', 'chorus', 'drop', 'break', 'outro'] as const) {
      expect(sectionColorVar(l)).toMatch(/^--(viz|color)-/);
    }
    expect(sectionColorVar('drop')).toBe('--viz-section-drop');
  });
});

describe('stemLanes', () => {
  const pk = (v: number) => ({ data: new Float32Array([v]), perSecond: 100 });
  it('is empty with no stems loaded', () => { expect(stemLanes({})).toEqual([]); });
  it('lists loaded stems in stem order with their own peaks', () => {
    const bass = pk(0.2), drums = pk(0.9), vocals = pk(0.5);
    const lanes = stemLanes({ vocals: { peaks: vocals }, bass: { peaks: bass }, drums: { peaks: drums } });
    expect(lanes.map((l) => l.id)).toEqual(['drums', 'bass', 'vocals']);
    expect(lanes.map((l) => l.label)).toEqual(['DRUMS', 'BASS', 'VOCALS']);
    expect(lanes[1].peaks).toBe(bass);
  });
});
