import { describe, it, expect } from 'vitest';
import { isOverridden } from '../src/ui/panels/helpers';
import { defaultProject } from '../src/model/types';

describe('isOverridden', () => {
  const p = { ...defaultProject, overrides: { '16:9': { textScale: 1.3 } } };
  it('is true only for the overridden key and ratio', () => {
    expect(isOverridden(p, '16:9', 'textScale')).toBe(true);
    expect(isOverridden(p, '16:9', 'darken')).toBe(false);
    expect(isOverridden(p, '9:16', 'textScale')).toBe(false);
  });
});
