import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import type { TextRenderer } from '../src/lyrics/text3d';
import { activeRows, createLyricsLayer, type LyricsLayerDeps } from '../src/lyrics/layerHost';
import { defaultProject, type Project } from '../src/model/types';
import { defaultStyle, type IntensityData, type IntensityRange, type LyricLine, type LyricsStyle } from '../src/model/lyrics';
import type { Marker } from '../src/model/markers';
import { lineIntensity } from '../src/lyrics/intensity';
import { ROW_CHARS } from '../src/lyrics/wrap';

const ln = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text });
const project = (lines: LyricLine[], style: Partial<LyricsStyle> = {}, kind: Project['kind'] = 'lyrics', extra: { intensity?: IntensityData; markers?: Marker[] } = {}): Project => ({
  ...defaultProject, kind, layoutId: kind === 'lyrics' ? 'lyrics-plain' : 'spec-sheet', markers: extra.markers ?? [],
  lyrics: { ...defaultProject.lyrics, lines, style: { ...defaultStyle, ...style }, intensity: extra.intensity ?? defaultProject.lyrics.intensity },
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
  const renderers: { draw: ReturnType<typeof vi.fn>; configure: ReturnType<typeof vi.fn>; prebuild: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = [];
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
    createRenderer: () => {
      if (failCreate) throw new Error('no webgl');
      const r = { draw: vi.fn(), configure: vi.fn(), prebuild: vi.fn(), dispose: vi.fn(), canvas: { tag: 'canvas' } };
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

const s0 = () => fakes();

function setup(initial: Project, extra: Partial<Parameters<typeof createLyricsLayer>[0]> = {}) {
  const f = fakes();
  let proj = initial;
  let time = 3;
  const layer = createLyricsLayer({ getProject: () => proj, getTime: () => time, ratio: '9:16', size: { width: 720, height: 1280 }, deps: f.deps, ...extra });
  const ctx = { drawImage: vi.fn(), save: vi.fn(), restore: vi.fn() };
  const draw = () => layer.draw(ctx as never, 720, 1280);
  return { f, layer, ctx, draw, setProject: (p: Project) => { proj = p; }, setTime: (t: number) => { time = t; } };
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
    expect(s.f.renderers[0].draw).toHaveBeenCalledWith(['Hello world'], 0.4, 3);
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(s.ctx.drawImage.mock.calls[0].slice(-2)).toEqual([720, 1280]);
  });

  it('draws nothing when no line is active and never reuses the previous line', async () => {
    const s = setup(project(lines));
    await s.layer.prepare();
    s.draw();
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(1);
    s.setTime(7);
    s.draw();
    s.setProject(project([ln('a', 2, 5, 'Hello world'), ln('b', 6, 9, 'Next')]));
    s.setTime(5.5);
    s.draw();
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(s.f.renderers[0].draw.mock.calls.every((c) => c[0].length > 0)).toBe(true);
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
  const two = [ln('a', 2, 5, 'Hello world'), ln('b', 6, 9, 'Next line here')];

  it('builds the next line ahead of its start, once, and not when it is far away', async () => {
    const s = setup(project(two, { intensity: 0.4 }));
    await s.layer.prepare();
    s.setTime(3); // line b starts in 3 s: too far
    s.draw();
    expect(s.f.renderers[0].prebuild).not.toHaveBeenCalled();
    s.setTime(5.2); // 0.8 s before b
    s.draw();
    s.draw();
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(1);
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledWith(['Next line here'], 0.4);
  });

  it('builds again for the following line and after the look changes, never for a Reel project or past the last line', async () => {
    const s = setup(project(two));
    await s.layer.prepare();
    s.setTime(5.5);
    s.draw();
    s.setTime(8.9);
    s.draw(); // inside b, no next line
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(1);
    s.setProject(project(two, { presetId: 'fire' }));
    await s.layer.prepare();
    s.setTime(5.5);
    s.draw();
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledTimes(2);
    const reel = setup(project(two, {}, 'reel'));
    await reel.layer.prepare();
    reel.setTime(5.5);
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

describe('createLyricsLayer: line intensity', () => {
  const hard = (id: string, start: number, end: number, level: number): IntensityRange => ({ id, start, end, level, fadeIn: 0, fadeOut: 0, curve: 'hard' });
  const two = [ln('a', 2, 5.5, 'Hello world'), ln('b', 6, 9, 'Next line here')];

  it('draws a line at the intensity of the ranges over it and the base elsewhere', async () => {
    const s = setup(project(two, { intensity: 0.1 }, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8)] } }));
    await s.layer.prepare();
    s.setTime(3);
    s.draw();
    s.setTime(7);
    s.draw();
    const calls = s.f.renderers[0].draw.mock.calls;
    expect(calls[0][1]).toBeCloseTo(0.8);
    expect(calls[1][1]).toBeCloseTo(0.1);
  });

  it('builds the next line ahead at its own intensity, not the current line', async () => {
    const s = setup(project(two, { intensity: 0.1 }, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8), hard('r2', 6, 9, 0.9)] } }));
    await s.layer.prepare();
    s.setTime(5);
    s.draw();
    expect(s.f.renderers[0].draw.mock.calls[0][1]).toBeCloseTo(0.8);
    expect(s.f.renderers[0].prebuild).toHaveBeenCalledWith(['Next line here'], expect.closeTo(0.9, 5));
  });

  it('uses an edited range on the very next frame without a new renderer', async () => {
    const s = setup(project(two, {}, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8)] } }));
    await s.layer.prepare();
    s.draw();
    s.setProject(project(two, {}, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.3)] } }));
    s.draw();
    const calls = s.f.renderers[0].draw.mock.calls;
    expect(calls[0][1]).toBeCloseTo(0.8);
    expect(calls[1][1]).toBeCloseTo(0.3);
    expect(s.f.renderers).toHaveLength(1);
    expect(s.f.renderers[0].configure).not.toHaveBeenCalled();
  });

  it('computes a line once while nothing it depends on changes', async () => {
    let calls = 0;
    const counting: typeof lineIntensity = (...a) => { calls++; return lineIntensity(...a); };
    const s = setup(project(two, { intensity: 0.2 }, 'lyrics', { intensity: { fromDrops: false, ranges: [hard('r1', 2, 5.5, 0.8)] } }), { deps: { ...s0().deps, lineIntensity: counting } });
    await s.layer.prepare();
    for (let i = 0; i < 100; i++) s.draw();
    expect(calls).toBe(1);
  });

  it('with no ranges and the drops switch off it draws exactly the base intensity, as before', async () => {
    const s = setup(project(two, { intensity: 0.4 }));
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers[0].draw.mock.calls[0][1]).toBe(0.4);
  });

  it('Drive from drops draws a line under a drop marker at 1', async () => {
    const drop: Marker = { id: 'k1', kind: 'range', t: 2, end: 4, state: 'drop' };
    const s = setup(project(two, { intensity: 0.1 }, 'lyrics', { markers: [drop], intensity: { fromDrops: true, ranges: [] } }));
    await s.layer.prepare();
    s.draw();
    expect(s.f.renderers[0].draw.mock.calls[0][1]).toBe(1);
    const off = setup(project(two, { intensity: 0.1 }, 'lyrics', { markers: [drop], intensity: { fromDrops: false, ranges: [] } }));
    await off.layer.prepare();
    off.draw();
    expect(off.f.renderers[0].draw.mock.calls[0][1]).toBeCloseTo(0.1);
  });
});
