import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/lyrics/presets';
import { shineFor } from '../../src/lyrics/shine';

const shine = { height: 0.5, slant: 0, width: 0.4, softness: 0.02, color: '#ffffff', strength: 1 };

describe('shineFor', () => {
  it('gives the line to the face layer only', () => {
    const lined = { ...PRESETS.gold, shine };
    expect(shineFor(lined, 0)).toEqual(shine);
    for (const i of [1, 2, 3]) expect(shineFor(lined, i)).toBeNull();
  });
  it('gives nothing for a look without one, so a switch to it leaves no line behind', () => {
    for (const i of [0, 1, 2, 3]) expect(shineFor(PRESETS.gold, i)).toBeNull();
  });
});
