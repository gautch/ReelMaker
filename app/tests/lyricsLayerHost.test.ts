import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import type { TextRenderer } from '../src/lyrics/text3d';
import { activeRows, createLyricsLayer, type LyricsLayerDeps } from '../src/lyrics/layerHost';
import { defaultProject, type Project } from '../src/model/types';
import { defaultStyle, type IntensityData, type IntensityRange, type LyricLine, type LyricsStyle } from '../src/model/lyrics';
import type { Marker } from '../src/model/markers';
import { ROW_CHARS } from '../src/lyrics/wrap';
import { REST, defaultMotion, type MotionSettings } from '../src/lyrics/motion';
import { DEFAULT_CAMERA, withCamera } from '../src/lyrics/camera';
import { DEFAULT_PLACE } from '../src/lyrics/place';
import { DEFAULT_FLAT, type FlatStyle } from '../src/lyrics/flat';
import { activeLine } from '../src/model/lyrics';

const ln = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text });
// The older tests assume a line shows exactly from its start to its end, so the helper defaults to the Instant motion.
const INSTANT: MotionSettings = { ...defaultMotion, enter: 'instant', exit: 'instant' };
const project = (lines: LyricLine[], style: Partial<LyricsStyle> = {}, kind: Project['kind'] = 'lyrics', extra: { intensity?: IntensityData; markers?: Marker[]; motion?: Partial<MotionSettings> } = {}): Project => ({
  ...defaultProject, kind, layoutId: kind === 'lyrics' ? 'lyrics-plain' : 'spec-sheet', markers: extra.markers ?? [],
  lyrics: { ...defaultProject.lyrics, lines, style: { ...defaultStyle, ...style }, intensity: extra.intensity ?? defaultProject.lyrics.intensity, motion: { ...INSTANT, ...extra.motion } },
});

describe('activeRows', () => {
  const p = project([ln('a', 2, 5, 'Hello world'), ln('b', 5, 8, '   '), ln('c', 9, 12, 'I just wanna dance all night with you')]);
  it('is empty before the first line, in a gap, at an exact end, for a blank line and for a Reel project', () => {
    expect(activeRows(p, 1, '9:16')).toEqual([]);
    expect(activeRows(p, 8.5, '9:16')).toEqual([]);
    expect(activeRows(p, 5, '9:16')).toEqual([]); // line b starts at 5 and is blank
    expect(activeRows(p, 12, '9:16')).toEqual([]);
    expect(activeRows(project([ln('a', 0, 5, 'Hi')], {}, 'reel'), 1, '9:16')).toEqual([]);
  });
  it('gives the wrapped text inside a line, with more rows on the narrow ratio', () => {
    expect(activeRows(p, 3, '9:16')).toEqual(['Hello world']);
    expect(activeRows(p, 10, '9:16').length).toBe(3);
    expect(activeRows(p, 10, '16:9').length).toBeLessThan(3);
    expect(activeRows(p, 10, '9:16').join(' ')).toBe('I just wanna dance all night with you');
    expect(ROW_CHARS['9:16']).toBeLessThan(ROW_CHARS['16:9']);
  });
});

function fakes() {
  const renderers: { drawLine: ReturnType<typeof vi.fn>; drawExtras: ReturnType<typeof vi.fn>; configure: ReturnType<typeof vi.fn>; prebuild: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = [];
  let failCreate = false;
  const loads: string[] = [];
  const errors: string[] = [];
  let failNext = false;
  let release: (() => void) | null = null;
  let gate: Promise<void> | null = null;
  const deps: LyricsLayerDeps = {
    loadFont: async (id) => {
      loads.push(id);
      if (gate) await gate;
      if (failNext) { failNext = false; throw new Error('boom'); }
      return { id } as unknown as Font;
    },
    createFlatRenderer: () => {
      const r = { flat: true, drawLine: vi.fn(), drawExtras: vi.fn(), configure: vi.fn(), prebuild: vi.fn(), dispose: vi.fn(), canvas: { tag: 'flat' } };
      renderers.push(r);
      return r as unknown as TextRenderer<FlatStyle>;
    },
    createRenderer: () => {
      if (failCreate) throw new Error('no webgl');
      const r = { drawLine: vi.fn(), drawExtras: vi.fn(), configure: vi.fn(), prebuild: vi.fn(), dispose: vi.fn(), canvas: { tag: 'canvas' } };
      renderers.push(r);
      return r as unknown as TextRenderer;
    },
    onError: (m) => errors.push(m),
  };
  return {
    deps, renderers, loads, errors,
    holdFonts: () => { gate = new Promise<void>((r) => { release = r; }); },
    releaseFonts: () => { release?.(); gate = null; },
    failNextFont: () => { failNext = true; },
    failCreate: () => { failCreate = true; },
  };
}

function setup(initial: Project, extra: Partial<Parameters<typeof createLyricsLayer>[0]> = {}) {
  const f = fakes();
  let proj = initial;
  let time = 3;
  const layer = createLyricsLayer({ getProject: () => proj, getTime: () => time, ratio: '9:16', size: { width: 720, height: 1280 }, deps: f.deps, ...extra });
  // A context with a save stack for globalAlpha that records the alpha of every drawImage.
  const stack: number[] = [];
  const alphas: number[] = [];
  const ctx = {
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? this.globalAlpha; },
    drawImage: vi.fn(function (this: { globalAlpha: number }) { alphas.push(this.globalAlpha); }),
  };
  const draw = () => layer.draw(ctx as never, 720, 1280);
  return { f, layer, ctx, alphas, draw, setProject: (p: Project) => { proj = p; }, setTime: (t: number) => { time = t; } };
}

const lines = [ln('a', 2, 5, 'Hello world')];

describe('createLyricsLayer', () => {
  beforeEach(() => vi.clearAllMocks());

  it('draws nothing until the font is ready, then draws the wrapped rows at the project intensity', async () => {
    const s = setup(project(lines, { intensity: 0.4 }));
    s.f.holdFonts();
    s.draw();
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
    expect(s.f.renderers).toHaveLength(0);
    s.f.releaseFonts();
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].drawLine).toHaveBeenCalledWith(['Hello world'], 0.4, 3, withCamera(REST, DEFAULT_CAMERA), 1, null, DEFAULT_PLACE);
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(2); // the line, then the extras
    expect(s.ctx.drawImage.mock.calls[0].slice(-2)).toEqual([720, 1280]);
  });

  it('draws nothing when no line is active and never reuses the previous line', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    s.draw();
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(2); // the line, then the extras
    s.setTime(7);
    s.draw();
    s.setProject(project([ln('a', 2, 5, 'Hello world'), ln('b', 6, 9, 'Next')]));
    s.setTime(5.5);
    s.draw();
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(2); // the line, then the extras
    expect(s.f.renderers[0].drawLine.mock.calls.every((c) => c[0].length > 0)).toBe(true);
  });

  it('does nothing for a Reel project', async () => {
    const s = setup(project(lines, {}, 'reel'));
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers).toHaveLength(0);
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
  });

  it('keeps one renderer through many look changes and disposes it exactly once', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    const ids = ['candy', 'fire', 'chrome', 'gold'] as const;
    for (let i = 0; i < 10; i++) {
      s.setProject(project(lines, { presetId: ids[i % 4], font: i % 2 ? 'anton' : null, tweaks: { depth: 1 + (i % 5) / 10 } }));
      await s.layer.prepare();
      s.draw();
    }
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].configure.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(s.f.renderers[0].dispose).not.toHaveBeenCalled();
    s.layer.dispose();
    expect(s.f.renderers[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('creating and disposing the layer ten times leaves no renderer alive', async () => {
    const f = fakes();
    for (let i = 0; i < 10; i++) {
      const layer = createLyricsLayer({ getProject: () => project(lines), getTime: () => 3, ratio: i % 2 ? '16:9' : '9:16', size: { width: 100, height: 100 }, deps: f.deps });
      await layer.prepare();
      layer.dispose();
    }
    expect(f.renderers).toHaveLength(10);
    expect(f.renderers.every((r) => r.dispose.mock.calls.length === 1)).toBe(true);
  });

  it('a change of intensity or of the line creates no new renderer and does not reconfigure', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    s.draw();
    s.setProject(project(lines, { intensity: 0.9 }));
    s.draw();
    s.setProject(project([ln('a', 2, 5, 'Different text')], { intensity: 0.9 }));
    s.draw();
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].configure).not.toHaveBeenCalled();
  });

  it('dispose while a font is loading creates no renderer afterwards', async () => {
    const s = setup(project(lines));
    s.f.holdFonts();
    s.draw();
    s.layer.dispose();
    s.f.releaseFonts();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.f.renderers).toHaveLength(0);
    s.draw();
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
  });

  it('a failed font load reports once and draw does not throw', async () => {
    const s = setup(project(lines));
    s.f.failNextFont();
    await s.layer.prepare();
    expect(() => { s.draw(); s.draw(); }).not.toThrow();
    expect(s.f.errors).toHaveLength(1);
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
  });
});

describe('createLyricsLayer: building ahead and failures', () => {
  const two = [ln('a', 2, 5.5, 'Hello world'), ln('b', 6, 9, 'Next line here'), ln('c', 20, 25, 'Far away')];

  it('builds ahead the lines that start within four seconds, once, and not the far ones', async () => {
    const s = setup(project(two, { intensity: 0.4 }));
    await s.layer.prepare();
    s.setTime(0); // window 0..4: line a only
    s.draw();
    s.draw();
    const pre = s.f.renderers[0].prebuild;
    expect(pre).toHaveBeenCalledTimes(1);
    expect(pre).toHaveBeenLastCalledWith(['Hello world'], 0.4, DEFAULT_PLACE);
    s.setTime(3); // window 3..7: line b joins, line a is done
    s.draw();
    s.draw();
    expect(pre).toHaveBeenCalledTimes(2);
    expect(pre).toHaveBeenLastCalledWith(['Next line here'], 0.4, DEFAULT_PLACE);
    expect(pre.mock.calls.some((c) => c[0][0] === 'Far away')).toBe(false);
  });

  it('builds the levels a fade passes through, in order of need, one per frame and each once', async () => {
    const fade: IntensityRange = { id: 'r1', start: 0, end: 10, level: 1, fadeIn: 10, fadeOut: 0, curve: 'linear' };
    const s = setup(project([ln('a', 0, 10, 'Hello world')], { intensity: 0 }, 'lyrics', { intensity: { fromDrops: false, ranges: [fade] } }));
    await s.layer.prepare();
    s.setTime(0);
    const pre = s.f.renderers[0].prebuild;
    for (let i = 0; i < 8; i++) {
      s.draw();
      if (i < 5) expect(pre).toHaveBeenCalledTimes(i + 1); // one more level each frame
    }
    expect(pre.mock.calls.map((c) => c[1])).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    expect(pre).toHaveBeenCalledTimes(5);
  });

  it('builds again for a new look, never for a Reel project, and nothing past the last line', async () => {
    const s = setup(project(two));
    await s.layer.prepare();
    s.setTime(0);
    s.draw();
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(1);
    s.setProject(project(two, { presetId: 'fire' }));
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(2);
    s.setTime(30); // past the last line
    s.draw();
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(2);
    const reel = setup(project(two, {}, 'reel'));
    await reel.layer.prepare();
    reel.setTime(0);
    reel.draw();
    expect(reel.f.renderers).toHaveLength(0);
  });

  it('a renderer that cannot be created is reported once and not retried every frame', async () => {
    const s = setup(project(lines));
    s.f.failCreate();
    await s.layer.prepare();
    for (let i = 0; i < 10; i++) s.draw();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.f.errors).toHaveLength(1);
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
  });
});

describe('createLyricsLayer: intensity follows the lane in time', () => {
  const hard = (id: string, start: number, end: number, level: number): IntensityRange => ({ id, start, end, level, fadeIn: 0, fadeOut: 0, curve: 'hard' });
  const two = [ln('a', 2, 5.5, 'Hello world'), ln('b', 6, 9, 'Next line here')];
  const drawn = (s: ReturnType<typeof setup>) => s.f.renderers[0].drawLine.mock.calls.map((c) => c[1] as number);

  it('eases through a fade-in inside one line instead of jumping to its peak', async () => {
    const fade: IntensityRange = { id: 'r1', start: 0, end: 10, level: 1, fadeIn: 10, fadeOut: 0, curve: 'linear' };
    const s = setup(project([ln('a', 0, 10, 'Hello world')], { intensity: 0 }, 'lyrics', { intensity: { fromDrops: false, ranges: [fade] } }));
    await s.layer.prepare();
    for (const t of [0, 2.5, 5, 7.5]) { s.setTime(t); s.draw(); }
    const v = drawn(s);
    [0, 0.25, 0.5, 0.75].forEach((x, i) => expect(v[i]).toBeCloseTo(x));
  });

  it('eases down through a fade-out', async () => {
    const fade: IntensityRange = { id: 'r1', start: 0, end: 10, level: 1, fadeIn: 0, fadeOut: 10, curve: 'linear' };
    const s = setup(project([ln('a', 0, 10, 'Hello world')], {}, 'lyrics', { intensity: { fromDrops: false, ranges: [fade] } }));
    await s.layer.prepare();
    for (const t of [0, 5, 9]) { s.setTime(t); s.draw(); }
    const v = drawn(s);
    expect(v[0]).toBeCloseTo(1);
    expect(v[1]).toBeCloseTo(0.5);
    expect(v[2]).toBeCloseTo(0.1);
  });

  it('draws the level of a plateau and the base elsewhere', async () => {
    const s = setup(project(two, { intensity: 0.1 }, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8)] } }));
    await s.layer.prepare();
    for (const t of [2.5, 5, 7]) { s.setTime(t); s.draw(); }
    const v = drawn(s);
    expect(v[0]).toBeCloseTo(0.8);
    expect(v[1]).toBeCloseTo(0.8);
    expect(v[2]).toBeCloseTo(0.1);
  });

  it('draws a steady line at exactly the base every frame, as before', async () => {
    const s = setup(project(two, { intensity: 0.4 }));
    await s.layer.prepare();
    for (const t of [2.1, 3, 4.4]) { s.setTime(t); s.draw(); }
    expect(drawn(s)).toEqual([0.4, 0.4, 0.4]);
  });

  it('uses an edited range on the very next frame without a new renderer', async () => {
    const s = setup(project(two, {}, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8)] } }));
    await s.layer.prepare();
    s.setTime(3);
    s.draw();
    s.setProject(project(two, {}, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.3)] } }));
    s.draw();
    const v = drawn(s);
    expect(v[0]).toBeCloseTo(0.8);
    expect(v[1]).toBeCloseTo(0.3);
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].configure).not.toHaveBeenCalled();
  });

  it('Drive from drops follows the drop marker in time', async () => {
    const drop: Marker = { id: 'k1', kind: 'range', t: 3, end: 4, state: 'drop' };
    const s = setup(project(two, { intensity: 0.1 }, 'lyrics', { markers: [drop], intensity: { fromDrops: true, ranges: [] } }));
    await s.layer.prepare();
    for (const t of [2.5, 3.5, 4.5]) { s.setTime(t); s.draw(); }
    const v = drawn(s);
    expect(v[0]).toBeCloseTo(0.1);
    expect(v[1]).toBe(1);
    expect(v[2]).toBeCloseTo(0.1);
  });
});

describe('createLyricsLayer: motion', () => {
  const ab = [ln('a', 0, 5, 'Hello world'), ln('b', 5, 10, 'Next line here')];
  const rowsDrawn = (s: ReturnType<typeof setup>) => s.f.renderers[0].drawLine.mock.calls.map((c) => (c[0] as string[]).join(' '));

  it('with Instant, lead-in 0, overlap 0 and sway 1 it draws the line the old rule drew, once, at every time', async () => {
    const list = [ln('a', 2, 5.5, 'Hello world'), ln('b', 6, 9, 'Next line here')];
    const s = setup(project(list));
    await s.layer.prepare();
    for (let t = 0; t < 12; t += 0.25) {
      const before = s.f.renderers[0].drawLine.mock.calls.length;
      s.setTime(t);
      s.draw();
      const made = s.f.renderers[0].drawLine.mock.calls.length - before;
      const want = activeLine(list, t);
      expect(made, `t=${t}`).toBe(want ? 1 : 0);
      if (want) expect((s.f.renderers[0].drawLine.mock.calls.at(-1)![0] as string[]).join(' ')).toBe(want.text);
    }
    const last = s.f.renderers[0].drawLine.mock.calls.at(-1)!;
    expect(last[3]).toEqual(withCamera(REST, DEFAULT_CAMERA));
    expect(last[4]).toBe(1);
  });

  it('draws both touching lines in a crossover, oldest first, each composited at its own opacity, with the extras at the larger', async () => {
    const s = setup(project(ab, {}, 'lyrics', { motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear' } }));
    await s.layer.prepare();
    s.setTime(5.25);
    s.draw();
    expect(rowsDrawn(s)).toEqual(['Hello world', 'Next line here']);
    expect(s.alphas).toHaveLength(3);
    expect(s.alphas[0]).toBeCloseTo(0.5); // leaving line a
    expect(s.alphas[1]).toBeCloseTo(0.5); // entering line b
    expect(s.alphas[2]).toBeCloseTo(0.5); // the extras follow the most visible line
    expect(s.f.renderers[0].drawExtras).toHaveBeenCalledTimes(1);
  });

  it('passes a glint to the flagged line only, and null to the plain one beside it', async () => {
    const lines = [{ ...ab[0], glint: true as const }, ab[1]];
    const s = setup(project(lines, {}, 'lyrics', { motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear', overlap: 0, leadIn: 0 } }));
    await s.layer.prepare();
    s.setTime(1);
    s.draw();
    expect(s.f.renderers[0].drawLine.mock.calls[0][5]).toMatchObject({ strength: 0.5 });
    s.setTime(5.25);
    s.draw();
    const [leaving, entering] = s.f.renderers[0].drawLine.mock.calls.slice(-2);
    expect(leaving[5]).toBeNull(); // its sweep is long over
    expect(entering[5]).toBeNull(); // not flagged
  });

  it('draws the sparkles and streak first, so they sit behind the words', async () => {
    const s = setup(project(ab));
    await s.layer.prepare();
    s.setTime(1);
    s.draw();
    const r = s.f.renderers[0];
    expect(r.drawExtras.mock.invocationCallOrder[0]).toBeLessThan(r.drawLine.mock.invocationCallOrder[0]);
  });

  it('a leaving line holds its last intensity and an entering line starts at its first', async () => {
    const hardRange: IntensityRange = { id: 'r', start: 0, end: 5, level: 0.8, fadeIn: 0, fadeOut: 0, curve: 'hard' };
    const s = setup(project(ab, { intensity: 0.1 }, 'lyrics', { intensity: { fromDrops: false, ranges: [hardRange] }, motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear' } }));
    await s.layer.prepare();
    s.setTime(5.25);
    s.draw();
    const v = s.f.renderers[0].drawLine.mock.calls.map((c) => c[1] as number);
    expect(v[0]).toBeCloseTo(0.8); // a keeps the range's last value
    expect(v[1]).toBeCloseTo(0.1); // b starts at the base
  });

  it('passes the transform and the sway to the renderer', async () => {
    const s = setup(project(ab, {}, 'lyrics', { motion: { enter: 'move-in', exit: 'move-out', direction: 'left', sway: 0.3, duration: 0.5, easing: 'linear' } }));
    await s.layer.prepare();
    s.setTime(0.25);
    s.draw();
    const call = s.f.renderers[0].drawLine.mock.calls[0];
    expect(call[3].x).toBeLessThan(0); // still moving in from the left
    expect(call[3].opacity).toBe(1); // Move in does not fade
    expect(call[4]).toBeCloseTo(0.3);
  });

  it('multiplies a Blank-marker style alpha with every opacity and leaves the alpha as it found it', async () => {
    const s = setup(project(ab, {}, 'lyrics', { motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear' } }));
    await s.layer.prepare();
    s.ctx.globalAlpha = 0.5;
    s.setTime(5.25);
    s.draw();
    for (const a of s.alphas) expect(a).toBeCloseTo(0.25);
    expect(s.ctx.globalAlpha).toBe(0.5);
  });

  it('skips only the line that has no rows, and draws nothing for a gap or a Reel project', async () => {
    const blank = [ln('a', 0, 5, 'Hello world'), ln('b', 5, 10, '   ')];
    const s = setup(project(blank, {}, 'lyrics', { motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear' } }));
    await s.layer.prepare();
    s.setTime(5.25);
    s.draw();
    expect(rowsDrawn(s)).toEqual(['Hello world']);
    const gap = setup(project([ln('a', 0, 2, 'Hi')]));
    await gap.layer.prepare();
    gap.setTime(7);
    gap.draw();
    expect(gap.f.renderers[0].drawLine).not.toHaveBeenCalled();
    expect(gap.f.renderers[0].drawExtras).not.toHaveBeenCalled();
    expect(gap.ctx.drawImage).not.toHaveBeenCalled();
    const reel = setup(project(ab, {}, 'reel'));
    await reel.layer.prepare();
    reel.draw();
    expect(reel.f.renderers).toHaveLength(0);
  });

  it('an edited motion takes effect on the next frame without a new renderer', async () => {
    const s = setup(project(ab));
    await s.layer.prepare();
    s.setTime(5.2); // Instant: line a is gone, line b shows
    s.draw();
    expect(rowsDrawn(s)).toEqual(['Next line here']);
    s.setProject(project(ab, {}, 'lyrics', { motion: { enter: 'dissolve', exit: 'dissolve', duration: 0.5, easing: 'linear' } }));
    s.draw();
    expect(rowsDrawn(s)).toEqual(['Next line here', 'Hello world', 'Next line here']);
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].configure).not.toHaveBeenCalled();
  });

  it('draws at most three lines when more would overlap', async () => {
    const many = [ln('a', 0, 20, 'one'), ln('b', 1, 20, 'two'), ln('c', 2, 20, 'three'), ln('d', 3, 20, 'four')];
    const s = setup(project(many));
    await s.layer.prepare();
    s.setTime(5);
    s.draw();
    expect(rowsDrawn(s)).toEqual(['two', 'three', 'four']);
  });
});

describe('camera', () => {
  it('turns every drawn line without configuring the renderer again', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers[0].drawLine.mock.calls.at(-1)![3].rotX).toBeCloseTo((-15 * Math.PI) / 180); // the default angle
    s.setProject(project(lines, { camera: { x: 10, y: -5 } }));
    s.draw();
    await s.layer.prepare();
    const r = s.f.renderers[0];
    const turned = r.drawLine.mock.calls.at(-1)![3];
    expect(turned.rotX).toBeCloseTo((10 * Math.PI) / 180);
    expect(turned.rotY).toBeCloseTo((5 * Math.PI) / 180);
    expect(r.configure).not.toHaveBeenCalled();
  });
});

describe('placement', () => {
  it('goes to every draw call and never configures the renderer again', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    s.draw();
    const r = s.f.renderers[0];
    expect(r.drawExtras.mock.calls.at(-1)!.slice(2)).toEqual([DEFAULT_PLACE, ['Hello world']]);
    const place = { col: -1, row: 1, x: 3, y: -2, size: 50 } as const;
    s.setProject(project(lines, { place }));
    s.draw();
    await s.layer.prepare();
    expect(r.drawLine.mock.calls.at(-1)![6]).toEqual(place);
    expect(r.drawExtras.mock.calls.at(-1)![2]).toEqual(place);
    expect(r.prebuild.mock.calls.at(-1)![2]).toEqual(place);
    expect(r.configure).not.toHaveBeenCalled();
  });
});

describe('the 2D look', () => {
  it('draws with its own renderer and font, without the camera, and swaps back leaving one alive', async () => {
    const s = setup(project(lines, { flat: DEFAULT_FLAT, camera: { x: 20, y: 20 } }));
    await s.layer.prepare();
    s.draw();
    const flat = s.f.renderers[0];
    expect(s.f.loads).toEqual(['inter']);
    expect(flat.drawLine.mock.calls.at(-1)![3]).toEqual(REST);
    s.setProject(project(lines, { flat: { ...DEFAULT_FLAT, text: '#ff0000' } }));
    await s.layer.prepare();
    expect(flat.configure).toHaveBeenCalledTimes(1);
    s.setProject(project(lines));
    await s.layer.prepare();
    expect(flat.dispose).toHaveBeenCalledTimes(1);
    expect(s.f.renderers).toHaveLength(2);
    s.setProject(project(lines, { flat: DEFAULT_FLAT }));
    await s.layer.prepare();
    expect(s.f.renderers[1].dispose).toHaveBeenCalledTimes(1);
    expect(s.f.renderers).toHaveLength(3);
  });
});
