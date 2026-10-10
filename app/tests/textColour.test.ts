import { describe, it, expect } from 'vitest';
import { textColorPresets } from '../src/layouts/accents';
import { defaultProject } from '../src/model/types';
import { TEXT_COLOUR_LABEL, sameColor, withTextColor } from '../src/ui/panels/helpers';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('text colour presets and helpers', () => {
  it('presets are valid hex colours, start with the default white and include dark colours for light footage', () => {
    for (const c of textColorPresets) expect(c).toMatch(/^#[0-9A-F]{6}$/);
    expect(textColorPresets[0]).toBe(defaultProject.textColor);
    expect(new Set(textColorPresets).size).toBe(textColorPresets.length);
    expect(textColorPresets.filter((c) => luminance(c) < 0.2).length).toBeGreaterThanOrEqual(2);
  });
  it('sameColor ignores case', () => {
    expect(sameColor('#ffffff', '#FFFFFF')).toBe(true);
    expect(sameColor('#0a0a0a', '#0A0A0B')).toBe(false);
  });
  it('withTextColor returns the same project for the same colour and a new one otherwise', () => {
    expect(withTextColor(defaultProject, '#ffffff')).toBe(defaultProject);
    const p = withTextColor(defaultProject, '#0a0a0a');
    expect(p.textColor).toBe('#0a0a0a');
    expect({ ...p, textColor: defaultProject.textColor }).toEqual(defaultProject);
  });
  it('labels the edit', () => expect(TEXT_COLOUR_LABEL).toBe('Changed text colour'));
});
