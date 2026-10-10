import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject } from '../src/model/types';
import { renderFrame } from '../src/renderer/renderFrame';
import { buildLayoutCommands } from '../src/renderer/scene';
import { presetReaction } from '../src/model/reactionPresets';
import { DIAL_LIMIT } from '../src/reaction/evaluate';
import type { AnalysisResult } from '../src/analysis/types';

const analysis = {
  hits: { kick: [{ t: 10, strength: 1 }], snare: [], hat: [] },
  energy: { rate: 10, t0: 0, low: new Float32Array(2000), mid: new Float32Array(2000), high: new Float32Array(2000) },
} as unknown as AnalysisResult;
const project = { ...defaultProject, tempo: { bpm: 120, offset: 0 }, clip: { start: 0, length: 'full' as const } };

describe('frameState with reactions', () => {
  it('equals the static values when no analysis is given', () => {
    const fs = frameState(10, project, '9:16', 100);
    expect(fs.flash).toBe(0); expect(fs.zoom).toBe(0); expect(fs.waveGain).toBe(1); expect(fs.textSwapIndex).toBe(0);
    expect(fs.darken).toBe(project.dials.darken);
  });
  it('a kick makes zoom and flash positive that frame and not long after (punchy preset)', () => {
    const p = { ...project, reaction: presetReaction('punchy') };
    const on = frameState(10, p, '9:16', 100, analysis);
    const off = frameState(12, p, '9:16', 100, analysis);
    expect(on.zoom).toBeGreaterThan(off.zoom);
    expect(on.flash).toBeGreaterThan(off.flash);
  });
  it('never lets zoom or flash go negative or past the limits', () => {
    const inv = { id: 'i', dial: 'zoom' as const, source: 'kick' as const, amount: -1, curve: 'linear' as const, attack: 0, release: 0, threshold: 0, invert: false };
    const p = { ...project, reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings: [inv, { ...inv, id: 'j', dial: 'flash' as const }] } };
    const fs = frameState(10, p, '9:16', 100, analysis);
    expect(fs.zoom).toBeGreaterThanOrEqual(0); expect(fs.flash).toBeGreaterThanOrEqual(0);
    const big = { ...p, reaction: { ...p.reaction, mappings: Array.from({ length: 20 }, (_, i) => ({ ...inv, id: `k${i}`, amount: 1, dial: (i % 2 ? 'zoom' : 'flash') as 'zoom' | 'flash' })) } };
    const f2 = frameState(10, big, '9:16', 100, analysis);
    expect(f2.zoom).toBeLessThanOrEqual(DIAL_LIMIT.zoom); expect(f2.flash).toBeLessThanOrEqual(DIAL_LIMIT.flash);
  });
  it('is deterministic', () => {
    expect(frameState(10.02, project, '9:16', 100, analysis)).toEqual(frameState(10.02, project, '9:16', 100, analysis));
  });
});

describe('scene', () => {
  it('passes the project text colour to the layout (text and waveform base)', () => {
    const p = { ...project, waveformStyle: 'bars' as const, textColor: '#123456' };
    const fs = { ...frameState(0, p, '9:16', 100), progress: 0 };
    const cols = new Float32Array(120).fill(0.3);
    const cmds = buildLayoutCommands(p, '9:16', 540, 960, fs, cols);
    const texts = cmds.filter((c) => c.op === 'text');
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((c) => c.op === 'text' && c.fill === '#123456')).toBe(true);
    expect(cmds.some((c) => c.op === 'rect' && c.fill === '#123456')).toBe(true);
    const white = JSON.stringify(buildLayoutCommands({ ...p, textColor: defaultProject.textColor }, '9:16', 540, 960, fs, cols));
    expect(white).not.toContain('#123456');
  });
  it('swaps the title for an alternate line and scales waveform columns', () => {
    const p = { ...project, textAlternates: ['SECOND LINE', ''] };
    const fs = { ...frameState(0, p, '9:16', 100), textSwapIndex: 1, waveGain: 2 };
    const cols = new Float32Array(120).fill(0.3);
    const withSwap = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, fs, cols));
    const plain = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, { ...fs, textSwapIndex: 0, waveGain: 1 }, cols));
    expect(withSwap).not.toBe(plain);
    expect(withSwap).toContain('SECOND LINE');
  });
  it('derives waveform thickness from waveGain', () => {
    const p = { ...project, waveformStyle: 'dots' as const };
    const cols = new Float32Array(120).fill(0.3);
    const base = frameState(0, p, '9:16', 100);
    const maxR = (gain: number) => Math.max(...buildLayoutCommands(p, '9:16', 540, 960, { ...base, waveGain: gain }, cols).filter((c) => c.op === 'circle').map((c) => (c as { r: number }).r));
    expect(maxR(2) / maxR(1)).toBeCloseTo(1.5, 9);
    expect(maxR(0.5) / maxR(1)).toBeCloseTo(0.75, 9);
    const g1 = buildLayoutCommands(p, '9:16', 540, 960, { ...base, waveGain: 1 }, cols);
    expect(g1).toEqual(buildLayoutCommands(p, '9:16', 540, 960, { ...base, waveGain: 1 }, cols));
  });
});

describe('renderFrame', () => {
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}:${a.join(',')}`); }),
      set: (t, k: string, v) => { t[k] = v; if (k === 'fillStyle' || k === 'globalAlpha') calls.push(`${k}=${v}`); return true; },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const layer = { source: {} as CanvasImageSource, width: 100, height: 100, alpha: 1 };
  it('zoom scales the destination rect of the background about the centre', () => {
    const { ctx, calls } = recorder();
    const fs = { ...frameState(0, project, '9:16', 100), zoom: 0.1 };
    renderFrame(ctx, 200, 400, fs, [layer], []);
    const draw = calls.find((c) => c.startsWith('drawImage'))!.split(':')[1].split(',').map(Number);
    expect(draw[5]).toBeCloseTo(-10, 6); expect(draw[7]).toBeCloseTo(220, 6); // dx, dw
  });
  it('flash draws a white rect only when flash > 0', () => {
    const a = recorder(); renderFrame(a.ctx, 200, 400, { ...frameState(0, project, '9:16', 100), flash: 0 }, [], []);
    const b = recorder(); renderFrame(b.ctx, 200, 400, { ...frameState(0, project, '9:16', 100), flash: 0.5 }, [], []);
    expect(a.calls.filter((c) => c === 'fillStyle=#ffffff')).toHaveLength(0);
    expect(b.calls.filter((c) => c === 'fillStyle=#ffffff').length).toBeGreaterThan(0);
  });
  it('draws flash after the darken overlay and resets globalAlpha before layout commands', () => {
    const { ctx, calls } = recorder();
    renderFrame(ctx, 200, 400, { ...frameState(0, project, '9:16', 100), darken: 0.5, flash: 0.4 }, [], [{ op: 'rect', x: 1, y: 2, w: 3, h: 4, fill: '#123456', alpha: 0.7 }]);
    const black = calls.indexOf('fillStyle=#000000');
    const white = calls.indexOf('fillStyle=#ffffff');
    expect(black).toBeGreaterThan(-1); expect(white).toBeGreaterThan(black);
    const layout = calls.indexOf('globalAlpha=0.7');
    expect(layout).toBeGreaterThan(white);
    expect(calls.slice(white, layout)).toContain('globalAlpha=1');
  });
});

describe('frameState textNudge', () => {
  const nudge = { id: 'n', dial: 'textNudge' as const, source: 'kick' as const, amount: 1, curve: 'linear' as const, attack: 0, release: 0, threshold: 0, invert: false };
  const withMappings = (mappings: typeof nudge[]) => ({ ...project, reaction: { preset: 'custom' as const, textSwap: 'off' as const, mappings } });
  it('is 0 without analysis', () => {
    expect(frameState(10, withMappings([nudge]), '9:16', 100).textNudge).toBe(0);
  });
  it('is the clamped fraction with a kick mapping', () => {
    expect(frameState(10, withMappings([nudge]), '9:16', 100, analysis).textNudge).toBeCloseTo(0.03, 10);
    const many = withMappings(Array.from({ length: 5 }, (_, k) => ({ ...nudge, id: `n${k}` })));
    expect(frameState(10, many, '9:16', 100, analysis).textNudge).toBeCloseTo(DIAL_LIMIT.textNudge, 10);
    expect(frameState(10, withMappings([{ ...nudge, amount: -1 }]), '9:16', 100, analysis).textNudge).toBeGreaterThanOrEqual(0);
  });
  it('the scene passes the nudge to the layout', () => {
    const fs = frameState(0, project, '9:16', 100);
    const cols = new Float32Array(120).fill(0.3);
    const firstY = (n: number) => {
      const c = buildLayoutCommands({ ...project, layoutId: 'plain-caption' }, '9:16', 540, 960, { ...fs, textNudge: n }, cols).find((x) => x.op === 'text');
      return c && c.op === 'text' ? c.y : NaN;
    };
    expect(firstY(0) - firstY(0.04)).toBeCloseTo(0.04 * 960, 6);
  });
});
