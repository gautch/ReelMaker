import { describe, it, expect } from 'vitest';
import { GeoCache } from '../src/lyrics/geoCache';

function make(min = 3) {
  const disposed: string[] = [];
  return { cache: new GeoCache<string>(min, (v) => disposed.push(v)), disposed };
}

describe('GeoCache', () => {
  it('evicts the oldest past the minimum size and disposes it exactly once', () => {
    const { cache, disposed } = make(3);
    for (const k of ['a', 'b', 'c', 'd', 'e']) cache.set(k, k.toUpperCase(), [k]);
    expect(cache.size).toBe(3);
    expect(disposed).toEqual(['A', 'B']);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('e')).toBe('E');
  });
  it('never evicts a key that is in use even when it is the oldest', () => {
    const { cache, disposed } = make(2);
    cache.set('a', 'A', ['a']);
    cache.set('b', 'B', ['a', 'b']);
    cache.set('c', 'C', ['a', 'c']);
    cache.set('d', 'D', ['a', 'd']);
    expect(cache.get('a')).toBe('A');
    expect(disposed).not.toContain('A');
    expect(cache.size).toBe(2);
  });
  it('get marks a key as most recent', () => {
    const { cache, disposed } = make(2);
    cache.set('a', 'A', ['a']);
    cache.set('b', 'B', ['b']);
    cache.get('a');
    cache.set('c', 'C', ['c']);
    expect(disposed).toEqual(['B']);
    expect(cache.get('a')).toBe('A');
  });
  it('clear disposes everything', () => {
    const { cache, disposed } = make(3);
    cache.set('a', 'A', []);
    cache.set('b', 'B', []);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(disposed.sort()).toEqual(['A', 'B']);
  });
  it('replacing a key with the same value does not dispose it', () => {
    const { cache, disposed } = make(3);
    cache.set('a', 'A', ['a']);
    cache.set('a', 'A', ['a']);
    expect(disposed).toEqual([]);
    cache.set('a', 'A2', ['a']);
    expect(disposed).toEqual(['A']);
  });
});
