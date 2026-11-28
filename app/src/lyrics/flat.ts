// The settings of the 2D look. Pure: flatText draws them.

export type FlatFontId = 'inter' | 'oswald' | 'merriweather' | 'montserrat' | 'anton' | 'lobster';
export const FLAT_FONTS: readonly { id: FlatFontId; label: string }[] = [
  { id: 'inter', label: 'Inter' }, { id: 'oswald', label: 'Oswald' }, { id: 'merriweather', label: 'Merriweather' }, { id: 'montserrat', label: 'Montserrat Black' }, { id: 'anton', label: 'Anton' }, { id: 'lobster', label: 'Lobster' },
];

/** Colours are #rrggbb; the numbers are percentages. */
export interface FlatStyle {
  font: FlatFontId; text: string; outline: string; box: string; glow: string;
  outlineWidth: number; boxOn: boolean; boxOpacity: number; glowAmount: number; light: number; gloss: number;
}
export const DEFAULT_FLAT: FlatStyle = {
  font: 'inter', text: '#ffffff', outline: '#000000', box: '#000000', glow: '#ffd54a', // a warm glow colour, so glint and glow show on white text
  outlineWidth: 30, boxOn: false, boxOpacity: 60, glowAmount: 0, light: 0, gloss: 0,
};

export function clampFlat(v: unknown): FlatStyle {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  const hex = (k: 'text' | 'outline' | 'box' | 'glow') => (typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k].toLowerCase() : DEFAULT_FLAT[k]);
  const pct = (k: 'outlineWidth' | 'boxOpacity' | 'glowAmount' | 'light' | 'gloss') => {
    const n = o[k];
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : DEFAULT_FLAT[k];
  };
  return {
    font: FLAT_FONTS.find((f) => f.id === o.font)?.id ?? DEFAULT_FLAT.font,
    text: hex('text'), outline: hex('outline'), box: hex('box'), glow: hex('glow'),
    outlineWidth: pct('outlineWidth'), boxOn: o.boxOn === true, boxOpacity: pct('boxOpacity'), glowAmount: pct('glowAmount'), light: pct('light'), gloss: pct('gloss'),
  };
}

export const sameFlat = (a: FlatStyle, b: FlatStyle): boolean => (Object.keys(DEFAULT_FLAT) as (keyof FlatStyle)[]).every((k) => a[k] === b[k]);
