import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { patchCuts, pruneFromPool, reshuffle, togglePool } from '../src/cuts/edit';
import { useStore } from '../src/state/store';

describe('cuts model', () => {
  it('defaults to off with a sensible config', () => {
    expect(defaultProject.cuts).toEqual({ enabled: false, pool: [], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' });
  });
  it('togglePool adds at the end and removes', () => {
    const a = togglePool(defaultProject.cuts, 'x');
    const b = togglePool(a, 'y');
    expect(b.pool).toEqual(['x', 'y']);
    expect(togglePool(b, 'x').pool).toEqual(['y']);
  });
  it('patchCuts merges and reshuffle bumps the seed', () => {
    expect(patchCuts(defaultProject.cuts, { every: 'kick', minGap: 0.5 })).toMatchObject({ every: 'kick', minGap: 0.5, enabled: false });
    expect(reshuffle(defaultProject.cuts).seed).toBe(2);
  });
  it('pruneFromPool drops one id', () => {
    expect(pruneFromPool({ ...defaultProject.cuts, pool: ['a', 'b', 'c'] }, 'b').pool).toEqual(['a', 'c']);
  });
  it('removing media from the store prunes it from the pool', () => {
    useStore.setState((s) => ({ project: { ...s.project, cuts: { ...s.project.cuts, pool: ['m1', 'm2'] } } }));
    useStore.getState().removeMedia('m1');
    expect(useStore.getState().project.cuts.pool).toEqual(['m2']);
  });
});
