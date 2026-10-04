import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject } from '../src/model/types';

const p = { ...defaultProject, clip: { start: 10, length: 30 as const } };

describe('frameState', () => {
  it('maps song time to clip time and progress', () => {
    const fs = frameState(25, p, '9:16', 200);
    expect(fs.clipStart).toBe(10);
    expect(fs.clipDur).toBe(30);
    expect(fs.clipT).toBe(15);
    expect(fs.progress).toBe(0.5);
  });
  it('clamps outside the clip', () => {
    expect(frameState(2, p, '9:16', 200).clipT).toBe(0);
    expect(frameState(100, p, '9:16', 200).progress).toBe(1);
  });
  it('uses the whole track for full length', () => {
    const fs = frameState(50, { ...p, clip: { start: 10, length: 'full' } }, '16:9', 120);
    expect(fs.clipStart).toBe(0);
    expect(fs.clipDur).toBe(120);
  });
  it('is deterministic and applies per-ratio overrides', () => {
    const q = { ...p, overrides: { '16:9': { darken: 0.9 } } };
    expect(frameState(30, q, '16:9', 200)).toEqual(frameState(30, q, '16:9', 200));
    expect(frameState(30, q, '16:9', 200).darken).toBe(0.9);
    expect(frameState(30, q, '9:16', 200).darken).toBe(p.dials.darken);
  });
});
