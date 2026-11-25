import { describe, it, expect } from 'vitest';
import {
  DIRECTIONS, EASINGS, MOTION_IDS, MOTION_LABELS, REST, TRANSITIONS, defaultMotion, ease, enterTransform, exitTransform, intensityTime, showWindow,
  transitionIdFor, visibleLines, type Direction, type LineTransform, type MotionId, type MotionSettings,
} from '../src/lyrics/motion';
import { activeLine } from '../src/model/lyrics';
import { BOX } from '../src/lyrics/fit';

const m = (o: Partial<MotionSettings> = {}): MotionSettings => ({ ...defaultMotion, ...o });
const L = (id: string, start: number, end: number) => ({ id, start, end, text: id });
const close = (a: LineTransform, b: LineTransform) => (Object.keys(a) as (keyof LineTransform)[]).every((k) => Math.abs(a[k] - b[k]) < 1e-9);
// Which motions animate an entry and which an exit (Move in only moves in, Move out only moves out, and so on).
const HAS_ENTER: MotionId[] = ['dissolve', 'move-in', 'slide-in', 'push', 'zoom-through', 'rise', 'pop', 'flip'];
const HAS_EXIT: MotionId[] = ['dissolve', 'move-out', 'slide-out', 'push', 'zoom-through', 'rise', 'pop', 'flip'];

describe('enter and exit transforms', () => {
  it('an entry is hidden or displaced at the start and exactly at rest at the end, for every direction', () => {
    for (const id of HAS_ENTER) for (const d of DIRECTIONS) {
      expect(close(enterTransform(id, 0, d), REST), `${id} ${d} start`).toBe(false);
      expect(close(enterTransform(id, 1, d), REST), `${id} ${d} end`).toBe(true);
    }
  });
  it('an exit is at rest at the start and hidden or displaced at the end', () => {
    for (const id of HAS_EXIT) for (const d of DIRECTIONS) {
      expect(close(exitTransform(id, 0, d), REST), `${id} ${d} start`).toBe(true);
      expect(close(exitTransform(id, 1, d), REST), `${id} ${d} end`).toBe(false);
    }
  });
  it('Instant never moves, and the one-way motions do nothing the other way', () => {
    for (const p of [0, 0.3, 1]) {
      expect(close(enterTransform('instant', p, 'left'), REST)).toBe(true);
      expect(close(exitTransform('instant', p, 'left'), REST)).toBe(true);
      expect(close(exitTransform('move-in', p, 'left'), REST)).toBe(true);
      expect(close(exitTransform('slide-in', p, 'left'), REST)).toBe(true);
      expect(close(enterTransform('move-out', p, 'left'), REST)).toBe(true);
      expect(close(enterTransform('slide-out', p, 'left'), REST)).toBe(true);
    }
  });
  it('Dissolve changes only the opacity; Move has no fade; Slide has both', () => {
    const d = enterTransform('dissolve', 0.5, 'left');
    expect({ ...d, opacity: 1 }).toEqual(REST);
    expect(d.opacity).toBeCloseTo(0.5);
    const mv = enterTransform('move-in', 0.5, 'left');
    expect(mv.opacity).toBe(1);
    expect(mv.x).not.toBe(0);
    const sl = enterTransform('slide-in', 0.5, 'left');
    expect(sl.opacity).toBeCloseTo(0.5);
    expect(sl.x).not.toBe(0);
  });
  it('the Direction picks the side for Move, Slide and Push, and Push leaves to the opposite side', () => {
    expect(enterTransform('move-in', 0, 'left').x).toBeLessThan(0);
    expect(enterTransform('move-in', 0, 'right').x).toBeGreaterThan(0);
    expect(enterTransform('move-in', 0, 'up').y).toBeGreaterThan(0);
    expect(enterTransform('move-in', 0, 'down').y).toBeLessThan(0);
    expect(exitTransform('push', 1, 'left').x).toBeGreaterThan(0);
    expect(exitTransform('push', 1, 'up').y).toBeLessThan(0);
    for (const id of ['dissolve', 'zoom-through', 'rise', 'pop', 'flip'] as MotionId[]) {
      for (const d of DIRECTIONS) expect(enterTransform(id, 0.4, d)).toEqual(enterTransform(id, 0.4, 'left'));
    }
  });
  it('Pop overshoots past its rest scale', () => {
    let max = 0;
    for (let p = 0; p <= 1; p += 0.01) max = Math.max(max, enterTransform('pop', p, 'left').scale);
    expect(max).toBeGreaterThan(1.02);
  });
  it('Zoom through grows past the camera on the way out', () => {
    expect(exitTransform('zoom-through', 1, 'left').scale).toBeGreaterThan(1.5);
    expect(enterTransform('zoom-through', 0, 'left').scale).toBeLessThan(1);
  });
  it('every field is finite and the opacity stays within 0..1 for any progress', () => {
    for (const id of MOTION_IDS) for (const d of DIRECTIONS) for (const p of [-3, 0, 0.5, 1, 7, NaN, Infinity]) {
      for (const tf of [enterTransform(id, p, d), exitTransform(id, p, d)]) {
        for (const v of Object.values(tf)) expect(Number.isFinite(v), `${id} ${p}`).toBe(true);
        expect(tf.opacity).toBeGreaterThanOrEqual(0);
        expect(tf.opacity).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('ease', () => {
  it('is 0 at 0 and 1 at 1, never decreases and clamps outside', () => {
    for (const e of EASINGS) {
      expect(ease(e, 0)).toBe(0);
      expect(ease(e, 1)).toBeCloseTo(1);
      expect(ease(e, -4)).toBe(0);
      expect(ease(e, 9)).toBeCloseTo(1);
      let last = -1;
      for (let x = 0; x <= 1; x += 0.05) { const v = ease(e, x); expect(v).toBeGreaterThanOrEqual(last - 1e-12); last = v; }
    }
    expect(ease('ease-in', 0.5)).toBeCloseTo(0.25);
    expect(ease('ease-out', 0.5)).toBeCloseTo(0.75);
    expect(ease('ease-in-out', 0.5)).toBeCloseTo(0.5);
  });
});

describe('the Transition dropdown', () => {
  it('has the nine pairs, with Move in and Slide in pairing with their outs', () => {
    expect(TRANSITIONS.map((t) => t.label)).toEqual(['Instant', 'Dissolve', 'Move in', 'Slide in', 'Push', 'Zoom through', 'Rise', 'Pop', 'Flip']);
    expect(TRANSITIONS.find((t) => t.label === 'Move in')).toMatchObject({ enter: 'move-in', exit: 'instant' });
    expect(TRANSITIONS.find((t) => t.label === 'Slide in')).toMatchObject({ enter: 'slide-in', exit: 'slide-out' });
    expect(TRANSITIONS.find((t) => t.label === 'Pop')).toMatchObject({ enter: 'pop', exit: 'pop' });
    expect(Object.keys(MOTION_LABELS).sort()).toEqual([...MOTION_IDS].sort());
  });
  it('names the matching pair and says custom for any other', () => {
    for (const t of TRANSITIONS) expect(transitionIdFor(t.enter, t.exit)).toBe(t.id);
    expect(transitionIdFor('move-in', 'pop')).toBe('custom');
    expect(transitionIdFor('move-out', 'move-in')).toBe('custom');
  });
});

describe('showWindow', () => {
  const line = { start: 10, end: 14 };
  it('is the old rule for Instant and runs the exit after the end for the others', () => {
    expect(showWindow(line, m({ enter: 'instant', exit: 'instant' }))).toEqual({ from: 10, to: 14 });
    expect(showWindow(line, m())).toEqual({ from: 10, to: 14.5 });
  });
  it('lead-in starts earlier, overlap ends earlier, duration 0 acts as Instant', () => {
    expect(showWindow(line, m({ leadIn: 1 })).from).toBe(9);
    expect(showWindow(line, m({ overlap: 1 })).to).toBeCloseTo(13.5);
    expect(showWindow(line, m({ duration: 0 }))).toEqual({ from: 10, to: 14 });
  });
  it('a one-way motion only takes time on its own side', () => {
    expect(showWindow(line, m({ enter: 'move-in', exit: 'instant' }))).toEqual({ from: 10, to: 14 });
    expect(showWindow(line, m({ enter: 'instant', exit: 'move-out' })).to).toBeCloseTo(14.5);
    expect(showWindow(line, m({ enter: 'move-in', exit: 'move-in' }))).toEqual({ from: 10, to: 14 }); // move-in has no exit animation
  });
  it('is empty when it ends before it starts', () => {
    const w = showWindow(line, m({ enter: 'instant', exit: 'instant', overlap: 9 }));
    expect(w.to).toBeLessThanOrEqual(w.from);
  });
});

describe('visibleLines', () => {
  const instant = m({ enter: 'instant', exit: 'instant' });
  it('with Instant and the defaults it shows the same line the old rule did, at every time', () => {
    const lines = [L('a', 2, 5), L('b', 5, 8), L('c', 10, 12), L('d', 12.5, 13)];
    for (let t = -1; t < 15; t += 0.05) {
      const want = activeLine(lines, t);
      const got = visibleLines(lines, t, instant);
      expect(got.map((v) => v.line.id), `t=${t}`).toEqual(want ? [want.id] : []);
      for (const v of got) expect(close(v.transform, REST)).toBe(true);
    }
  });
  it('shows both touching lines during the crossover, the entering one fading in as the leaving one fades out', () => {
    const lines = [L('a', 0, 5), L('b', 5, 10)];
    const mid = visibleLines(lines, 5.25, m({ easing: 'linear' }));
    expect(mid.map((v) => v.line.id)).toEqual(['a', 'b']);
    expect(mid[0].transform.opacity).toBeCloseTo(0.5);
    expect(mid[1].transform.opacity).toBeCloseTo(0.5);
    expect(visibleLines(lines, 5.6, m()).map((v) => v.line.id)).toEqual(['b']);
    expect(visibleLines(lines, 4, m()).map((v) => v.line.id)).toEqual(['a']);
  });
  it('shows nothing in a gap beyond the windows, and nothing before the first line', () => {
    const lines = [L('a', 0, 2), L('b', 8, 10)];
    expect(visibleLines(lines, 4, m())).toEqual([]);
    expect(visibleLines(lines, -5, m())).toEqual([]);
  });
  it('lead-in shows a line before it starts, overlap hands over early', () => {
    const lines = [L('a', 5, 8)];
    expect(visibleLines(lines, 4.5, m({ leadIn: 1 })).map((v) => v.line.id)).toEqual(['a']);
    expect(visibleLines(lines, 4.5, m())).toEqual([]);
  });
  it('a short line combines its enter and exit without a jump and never exceeds opacity 1', () => {
    const lines = [L('a', 0, 0.2)];
    let last = visibleLines(lines, 0, m({ easing: 'linear' }))[0].transform.opacity;
    for (let t = 0.001; t < 0.69; t += 0.001) {
      const v = visibleLines(lines, t, m({ easing: 'linear' }));
      expect(v).toHaveLength(1);
      const o = v[0].transform.opacity;
      expect(o).toBeLessThanOrEqual(1);
      expect(Math.abs(o - last)).toBeLessThan(0.01);
      last = o;
    }
    expect(visibleLines(lines, 0.75, m())).toEqual([]);
  });
  it('keeps only the latest three lines, oldest first', () => {
    const lines = [L('a', 0, 20), L('b', 1, 20), L('c', 2, 20), L('d', 3, 20)];
    expect(visibleLines(lines, 5, m()).map((v) => v.line.id)).toEqual(['b', 'c', 'd']);
    expect(visibleLines(lines, 5, m(), 2).map((v) => v.line.id)).toEqual(['c', 'd']);
  });
  it('is finite and repeatable for any time and settings', () => {
    const lines = [L('a', 0, 2), L('b', 2, 4), L('c', 4, 4), L('d', 5, 4.5)];
    for (const t of [-100, 0, 1.99, 2, 1e9, NaN, Infinity]) {
      const a = visibleLines(lines, t, m()), b = visibleLines(lines, t, m());
      expect(a).toEqual(b);
      for (const v of a) for (const x of Object.values(v.transform)) expect(Number.isFinite(x)).toBe(true);
    }
    expect(visibleLines(lines, 1, m({ duration: NaN }))).toEqual([]);
    expect(visibleLines(lines, 1, m({ leadIn: Infinity }))).toEqual([]);
    for (const dir of ['left', 'up'] as Direction[]) expect(visibleLines(lines, 2.1, m({ direction: dir, enter: 'push', exit: 'push' })).length).toBeGreaterThan(0);
  });
});

describe('intensityTime', () => {
  it('clamps the time into the line, so a leaving line holds its last moment and an entering one starts at its first', () => {
    const line = { start: 10, end: 14 };
    expect(intensityTime(line, 9)).toBe(10);
    expect(intensityTime(line, 12)).toBe(12);
    expect(intensityTime(line, 14.4)).toBeLessThan(14);
    expect(intensityTime(line, 14.4)).toBeGreaterThan(13.99);
    expect(intensityTime({ start: 5, end: 5 }, 9)).toBe(5);
    expect(intensityTime({ start: 5, end: 3 }, 1)).toBe(5);
  });
});

describe('Move in, Slide in and Push look different', () => {
  it('Move in leaves the old line where it is until it goes, Push moves it', () => {
    const lines = [{ start: 0, end: 5 }, { start: 5, end: 10 }];
    const during = (id: string) => {
      const t = TRANSITIONS.find((x) => x.id === id)!;
      return visibleLines(lines, 5.25, m({ enter: t.enter, exit: t.exit }));
    };
    expect(during('move')).toHaveLength(1);
    expect(during('push')).toHaveLength(2);
  });
  it('Slide is a short drift with a fade, Move comes from outside the frame', () => {
    for (const d of DIRECTIONS) {
      const sl = enterTransform('slide-in', 0, d), out = exitTransform('slide-out', 1, d);
      for (const v of [sl.x, sl.y, out.x, out.y]) expect(Math.abs(v)).toBeLessThanOrEqual(0.25);
      expect(Math.abs(sl.x) + Math.abs(sl.y)).toBeGreaterThan(0.1);
    }
  });
});

describe('motions without a fade travel clear of the frame', () => {
  // A line is fitted to 84% x 50% of the frame, so to start or end fully outside it a line must be offset by half the frame plus half its box.
  const needX = 0.5 + BOX.w / 2, needY = 0.5 + BOX.h / 2;
  it('Move in and Push start outside the frame on the side they come from', () => {
    for (const id of ['move-in', 'push'] as MotionId[]) {
      expect(Math.abs(enterTransform(id, 0, 'left').x)).toBeGreaterThanOrEqual(needX);
      expect(Math.abs(enterTransform(id, 0, 'right').x)).toBeGreaterThanOrEqual(needX);
      expect(Math.abs(enterTransform(id, 0, 'up').y)).toBeGreaterThanOrEqual(needY);
      expect(Math.abs(enterTransform(id, 0, 'down').y)).toBeGreaterThanOrEqual(needY);
    }
  });
  it('Move out and Push end outside the frame on the opposite side', () => {
    for (const id of ['move-out', 'push'] as MotionId[]) {
      expect(Math.abs(exitTransform(id, 1, 'left').x)).toBeGreaterThanOrEqual(needX);
      expect(Math.abs(exitTransform(id, 1, 'right').x)).toBeGreaterThanOrEqual(needX);
      expect(Math.abs(exitTransform(id, 1, 'up').y)).toBeGreaterThanOrEqual(needY);
      expect(Math.abs(exitTransform(id, 1, 'down').y)).toBeGreaterThanOrEqual(needY);
    }
  });
});
