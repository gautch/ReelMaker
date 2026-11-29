// The settings of the 2D look. Pure: flatText draws them.

export type FlatFontId = 'inter' | 'oswald' | 'merriweather' | 'montserrat' | 'anton' | 'lobster' | 'stardos' | 'saira-stencil';
export const FLAT_FONTS: readonly { id: FlatFontId; label: string }[] = [
  { id: 'inter', label: 'Inter' }, { id: 'oswald', label: 'Oswald' }, { id: 'merriweather', label: 'Merriweather' }, { id: 'montserrat', label: 'Montserrat Black' }, { id: 'anton', label: 'Anton' }, { id: 'lobster', label: 'Lobster' }, { id: 'stardos', label: 'Stardos Stencil' }, { id: 'saira-stencil', label: 'Saira Stencil One' },
];

/** Colours are #rrggbb; the numbers are percentages. */
export interface FlatStyle {
  font: FlatFontId; text: string; outline: string; box: string; glow: string;
  outlineWidth: number; boxOn: boolean; boxOpacity: number; glowAmount: number; light: number; gloss: number;
  wear: number; overspray: number; flicker: boolean;
  stamp: boolean; // which choice it started from, so Reset look knows where to return
}
export const DEFAULT_FLAT: FlatStyle = {
  font: 'inter', text: '#ffffff', outline: '#000000', box: '#000000', glow: '#ffd54a', // a warm glow colour, so glint and glow show on white text
  outlineWidth: 30, boxOn: false, boxOpacity: 60, glowAmount: 0, light: 0, gloss: 0, wear: 0, overspray: 0, flicker: true, stamp: false,
};
/** Where the Stamp choice starts: worn black stencil ink. */
export const STAMP_FLAT: FlatStyle = { ...DEFAULT_FLAT, font: 'stardos', text: '#141210', outlineWidth: 0, wear: 60, overspray: 50, stamp: true };

/** The settings the chosen start (2D or Stamp) gives. */
export const startOf = (s: FlatStyle): FlatStyle => (s.stamp ? STAMP_FLAT : DEFAULT_FLAT);

export function clampFlat(v: unknown): FlatStyle {
  const o = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  const hex = (k: 'text' | 'outline' | 'box' | 'glow') => (typeof o[k] === 'string' && /^#[0-9a-f]{6}$/i.test(o[k]) ? o[k].toLowerCase() : DEFAULT_FLAT[k]);
  const pct = (k: 'outlineWidth' | 'boxOpacity' | 'glowAmount' | 'light' | 'gloss' | 'wear' | 'overspray') => {
    const n = o[k];
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : DEFAULT_FLAT[k];
  };
  return {
    font: FLAT_FONTS.find((f) => f.id === o.font)?.id ?? DEFAULT_FLAT.font,
    text: hex('text'), outline: hex('outline'), box: hex('box'), glow: hex('glow'),
    outlineWidth: pct('outlineWidth'), boxOn: o.boxOn === true, boxOpacity: pct('boxOpacity'), glowAmount: pct('glowAmount'), light: pct('light'), gloss: pct('gloss'),
    wear: pct('wear'), overspray: pct('overspray'), flicker: o.flicker !== false, stamp: o.stamp === true,
  };
}

export const sameFlat = (a: FlatStyle, b: FlatStyle): boolean => (Object.keys(DEFAULT_FLAT) as (keyof FlatStyle)[]).every((k) => a[k] === b[k]);

const FLICKER_PER_SEC = 8;

/**
 * The worn ink at a moment, from 0 to 1. `seed` places the fine specks, scratches and grain and moves with the flicker; `still` places the
 * big patches and stays for the whole line. A pure function of the time and the words, so export matches the preview.
 */
export function wearAt(s: FlatStyle, intensity: number, t: number, text: string): { wear: number; spray: number; seed: number; still: number } {
  const more = 1 + 0.5 * (Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 0);
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 9973;
  // Only fine detail may flicker: patches that big jumping several times a second are a flash hazard.
  const step = s.flicker && Number.isFinite(t) ? Math.floor(t * FLICKER_PER_SEC) : 0;
  return { wear: Math.min(1, (s.wear / 100) * more), spray: Math.min(1, (s.overspray / 100) * more), seed: ((hash + step * 127) % 997) / 10, still: hash / 100 };
}
