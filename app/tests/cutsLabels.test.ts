import { describe, it, expect } from 'vitest';
import { CUT_EVERY, ORDERS, PLAYBACKS } from '../src/ui/panels/cutsLabels';

describe('cuts labels', () => {
  it('cover every option in order', () => {
    expect(CUT_EVERY.map((o) => o.id)).toEqual(['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare']);
    expect(ORDERS.map((o) => o.id)).toEqual(['sequence', 'shuffle']);
    expect(PLAYBACKS.map((o) => o.id)).toEqual(['running', 'restart']);
  });
});
