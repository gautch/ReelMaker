import { describe, expect, it } from 'vitest';
import { blendPreset } from '../../src/lyrics/blend';
import { textLayers } from '../../src/lyrics/geometry';
import { PRESETS, PRESET_IDS } from '../../src/lyrics/presets';
import { loadNodeFont, strayCount } from './wedgeHelpers';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&?!;:';

// The face shift and point merging were tuned on Bowlby One: every bundled font has to pass the same probe with its own preset.
describe.each(PRESET_IDS)('%s: no wedges across empty space', (id) => {
  const preset = PRESETS[id];
  const font = loadNodeFont(preset.font);

  it('the font has glyph outlines', () => {
    expect(font.generateShapes('A', 1).length).toBeGreaterThan(0);
  });

  it('every character at intensity 0, 0.5 and 1 on the face and first rim layer', () => {
    const bad: string[] = [];
    for (const q of [0, 0.5, 1]) for (const ch of CHARS) for (const layer of [0, 1]) {
      const n = strayCount(font, preset, ch, q, layer);
      if (n) bad.push(`${ch}@${q} layer ${layer}: ${n}`);
    }
    expect(bad).toEqual([]);
  }, 600_000);

  it('a letter has the same vertex count wherever it sits in the string', () => {
    for (const q of [0.5, 1]) {
      const layers = blendPreset(preset, q).layers;
      const count = (t: string) => textLayers(font, t, layers).map((g) => g.attributes.position.count);
      for (const [pre, c] of [['I', 'B'], ['MM', 'A'], ['AWARD ', 'g'], ['FGM', 'L']] as const) {
        const whole = count(pre + c);
        const a = count(pre), b = count(c);
        whole.forEach((n, i) => expect(n, `${pre}${c} layer ${i}`).toBe(a[i] + b[i]));
      }
    }
  });
});
