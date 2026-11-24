import { describe, expect, it } from 'vitest';
import { renderFrame } from '../src/renderer/renderFrame';
import type { FrameState } from '../src/engine/frameState';
import type { Ctx2D, DrawCmd } from '../src/renderer/commands';

// Records every method call and property set, in order.
function recorder() {
  const log: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => (...a: unknown[]) => { log.push(`${k}(${a.join(',')})`); },
    set: (_t, k: string, v) => { log.push(`${k}=${String(v)}`); return true; },
  }) as unknown as Ctx2D;
  return { ctx, log };
}

const fs = { focus: { x: 0.5, y: 0.5 }, zoom: 0, darken: 0.2, flash: 0.5 } as unknown as FrameState;
const cmds: DrawCmd[] = [{ op: 'rect', x: 1, y: 2, w: 3, h: 4, fill: '#fff' }];

describe('renderFrame lyric layer', () => {
  it('draws exactly the same calls with no layer as before', () => {
    const a = recorder();
    const b = recorder();
    renderFrame(a.ctx, 100, 50, fs, [], cmds);
    renderFrame(b.ctx, 100, 50, fs, [], cmds, undefined);
    expect(b.log).toEqual(a.log);
  });

  it('calls the layer once, after the flash and before the layout commands', () => {
    const { ctx, log } = recorder();
    let calls = 0;
    renderFrame(ctx, 100, 50, fs, [], cmds, { draw: (c, w, h) => { calls++; expect(c).toBe(ctx); expect([w, h]).toEqual([100, 50]); log.push('LYRIC'); } });
    expect(calls).toBe(1);
    const lyric = log.indexOf('LYRIC');
    const flash = log.lastIndexOf('fillRect(0,0,100,50)', lyric);
    const layout = log.indexOf('fillRect(1,2,3,4)');
    expect(flash).toBeGreaterThan(-1);
    expect(lyric).toBeGreaterThan(flash);
    expect(layout).toBeGreaterThan(lyric);
  });
});

describe('renderFrame lyric layer and the Blank marker', () => {
  const alphaAtLyric = (blank: number | undefined) => {
    let alpha = -1;
    const state = { alpha: 1 };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k: string) => (k === 'globalAlpha' ? state.alpha : () => undefined),
      set: (_t, k: string, v) => { if (k === 'globalAlpha') state.alpha = v as number; return true; },
    }) as unknown as Ctx2D;
    renderFrame(ctx, 100, 50, { ...fs, blank } as FrameState, [], cmds, { draw: () => { alpha = state.alpha; } });
    return { alpha, after: state.alpha };
  };
  it('draws the layer at full opacity normally and fades it out with a Blank marker', () => {
    expect(alphaAtLyric(0).alpha).toBe(1);
    expect(alphaAtLyric(undefined).alpha).toBe(1);
    expect(alphaAtLyric(1).alpha).toBe(0);
    expect(alphaAtLyric(0.25).alpha).toBeCloseTo(0.75);
  });
  it('restores the opacity for the layout commands afterwards', () => {
    expect(alphaAtLyric(1).after).toBe(1);
  });
});
