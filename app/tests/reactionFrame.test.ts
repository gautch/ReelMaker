import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject } from '../src/model/types';
import { renderFrame } from '../src/renderer/renderFrame';
import { buildLayoutCommands } from '../src/renderer/scene';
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
  it('a kick makes zoom and flash positive that frame and not long after', () => {
    const p = { ...project, reaction: { preset: 'punchy' as const, textSwap: 'off' as const, mappings: defaultProject.reaction.mappings } };
    const on = frameState(10, p, '9:16', 100, analysis);
    const off = frameState(12, p, '9:16', 100, analysis);
    expect(on.zoom).toBeGreaterThan(off.zoom);
  });
  it('is deterministic', () => {
    expect(frameState(10.02, project, '9:16', 100, analysis)).toEqual(frameState(10.02, project, '9:16', 100, analysis));
  });
});

describe('scene', () => {
  it('swaps the title for an alternate line and scales waveform columns', () => {
    const p = { ...project, textAlternates: ['SECOND LINE', ''] };
    const fs = { ...frameState(0, p, '9:16', 100), textSwapIndex: 1, waveGain: 2 };
    const cols = new Float32Array(120).fill(0.3);
    const withSwap = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, fs, cols));
    const plain = JSON.stringify(buildLayoutCommands(p, '9:16', 540, 960, { ...fs, textSwapIndex: 0, waveGain: 1 }, cols));
    expect(withSwap).not.toBe(plain);
    expect(withSwap).toContain('SECOND LINE');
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
});
