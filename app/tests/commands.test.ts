import { describe, it, expect } from 'vitest';
import { executeCommands, type Ctx2D, type DrawCmd } from '../src/renderer/commands';

function fakeCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const props: Record<string, unknown> = {};
  const ctx = new Proxy({}, {
    get: (_t, k: string) => (k in props ? props[k] : (...a: unknown[]) => { calls.push([k, a]); }),
    set: (_t, k: string, v) => { props[k] = v; calls.push([`set:${k}`, [v]]); return true; },
  }) as unknown as Ctx2D;
  return { ctx, calls };
}

describe('executeCommands', () => {
  it('fills a rect with alpha then restores state', () => {
    const { ctx, calls } = fakeCtx();
    executeCommands(ctx, [{ op: 'rect', x: 1, y: 2, w: 3, h: 4, fill: '#fff', alpha: 0.5 }]);
    const names = calls.map((c) => c[0]);
    expect(names).toContain('fillRect');
    expect(calls.find((c) => c[0] === 'fillRect')![1]).toEqual([1, 2, 3, 4]);
    expect(calls.find((c) => c[0] === 'set:globalAlpha')![1]).toEqual([0.5]);
    expect(names[0]).toBe('save');
    expect(names[names.length - 1]).toBe('restore');
  });
  it('draws text with top baseline and letter spacing', () => {
    const { ctx, calls } = fakeCtx();
    const cmd: DrawCmd = { op: 'text', text: 'Hi', x: 5, y: 6, font: '700 20px "Inter"', fill: '#000', align: 'center', letterSpacing: 2 };
    executeCommands(ctx, [cmd]);
    expect(calls.find((c) => c[0] === 'set:textBaseline')![1]).toEqual(['top']);
    expect(calls.find((c) => c[0] === 'set:textAlign')![1]).toEqual(['center']);
    expect(calls.find((c) => c[0] === 'set:letterSpacing')![1]).toEqual(['2px']);
    expect(calls.find((c) => c[0] === 'fillText')![1]).toEqual(['Hi', 5, 6]);
  });
  it('strokes a path through its points', () => {
    const { ctx, calls } = fakeCtx();
    executeCommands(ctx, [{ op: 'path', points: [0, 0, 10, 5, 20, 0], stroke: '#fff', lineWidth: 2 }]);
    expect(calls.filter((c) => c[0] === 'lineTo')).toHaveLength(2);
    expect(calls.some((c) => c[0] === 'stroke')).toBe(true);
  });
});
