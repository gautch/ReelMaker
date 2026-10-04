import { describe, it, expect } from 'vitest';
import { parseTags, filterByTag } from '../src/ui/panels/helpers';

describe('parseTags', () => {
  it('splits, trims, lowercases and dedupes', () => {
    expect(parseTags(' Neon, nature ,NEON,, texture ')).toEqual(['neon', 'nature', 'texture']);
    expect(parseTags('')).toEqual([]);
  });
});
describe('filterByTag', () => {
  const items = [{ id: 'a', tags: ['neon'] }, { id: 'b', tags: ['nature'] }] as never[];
  it('returns all when no tag is chosen', () => { expect(filterByTag(items, null)).toHaveLength(2); });
  it('filters by tag', () => { expect(filterByTag(items, 'neon').map((i: { id: string }) => i.id)).toEqual(['a']); });
});
