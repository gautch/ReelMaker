import { describe, it, expect } from 'vitest';
import { blendPreset } from '../src/lyrics/blend';
import { PRESETS, PRESET_IDS } from '../src/lyrics/presets';
import { validatePreset } from '../src/lyrics/presetCheck';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const HEX = /^#[0-9a-f]{6}$/i;
const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : []);
const colours = (v: unknown): string[] => (typeof v === 'string' && v.startsWith('#') ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(colours) : []);

describe('presets', () => {
  it('has the seven looks with their labels and fonts', () => {
    expect([...PRESET_IDS]).toEqual(['gold', 'candy', 'fire', 'chrome', 'dash', 'violet', 'active']);
    expect(Object.keys(PRESETS).sort()).toEqual(['active', 'candy', 'chrome', 'dash', 'fire', 'gold', 'violet']);
    expect(PRESET_IDS.map((id) => PRESETS[id].label)).toEqual(['Gold Award', 'Candy', 'Fire', 'Chrome', 'Dash', 'Violet', 'Active']);
    expect(PRESET_IDS.map((id) => PRESETS[id].font)).toEqual(['bowlby', 'lilita', 'anton', 'bungee', 'montserrat-italic', 'montserrat', 'lobster']);
    expect(PRESETS.chrome.skew).toBe(0.22);
  });
  it.each(PRESET_IDS)('%s has 4 layers per state and exact blend endpoints', (id) => {
    const p = PRESETS[id];
    expect(p.simple.layers).toHaveLength(4);
    expect(p.extreme.layers).toHaveLength(4);
    expect(blendPreset(p, 0)).toEqual(p.simple);
    expect(blendPreset(p, 1)).toEqual(p.extreme);
    const mid = blendPreset(p, 0.5);
    expect(numbers(mid).every(Number.isFinite)).toBe(true);
    expect(colours(mid).every((c) => HEX.test(c))).toBe(true);
  });
});

describe('validatePreset', () => {
  it.each(PRESET_IDS)('keeps %s unchanged', (id) => expect(validatePreset(clone(PRESETS[id]))).toEqual(PRESETS[id]));
  it('rejects the wrong shape', () => {
    const bad = (f: (p: ReturnType<typeof clone<typeof PRESETS.gold>>) => void) => { const p = clone(PRESETS.gold); f(p); return validatePreset(p); };
    expect(bad((p) => p.simple.layers.pop())).toBeNull();
    expect(bad((p) => { p.extreme.layers[1].d = NaN; })).toBeNull();
    expect(bad((p) => { p.simple.layers[0].mat.color = 'red'; })).toBeNull();
    expect(bad((p) => { (p as { font: string }).font = 'comic'; })).toBeNull();
    for (const v of [null, undefined, 5, 'x', [], JSON.parse('{"__proto__":{"x":1}}')]) expect(validatePreset(v)).toBeNull();
  });
  it('clamps out-of-range numbers', () => {
    const p = clone(PRESETS.gold);
    p.extreme.layers[0].bevS = 99;
    p.simple.fx.bloom = -3;
    p.skew = 9;
    const v = validatePreset(p)!;
    expect(v.extreme.layers[0].bevS).toBe(0.15);
    expect(v.simple.fx.bloom).toBe(0);
    expect(v.skew).toBe(0.5);
  });
});

describe('streakColor', () => {
  it('is set per look', () => {
    expect(PRESET_IDS.map((id) => PRESETS[id].streakColor)).toEqual(['#ffd98a', '#9ec1ff', '#9ec1ff', '#9ec1ff', '#ffffff', '#c04cff', '#ffd070']);
  });
  it('validatePreset keeps it, fills a missing one from the default and rejects a bad one', () => {
    expect(validatePreset(clone(PRESETS.fire))).toEqual(PRESETS.fire);
    const missing = clone(PRESETS.gold) as unknown as Record<string, unknown>;
    delete missing.streakColor;
    expect(validatePreset(missing, { streakColor: '#123456' })!.streakColor).toBe('#123456');
    expect(validatePreset(missing)!.streakColor).toBe('#9ec1ff');
    const bad = clone(PRESETS.gold) as unknown as Record<string, unknown>;
    bad.streakColor = 'blue';
    expect(validatePreset(bad)).toBeNull();
  });
});

const S = { height: 0.5, slant: 0.3, width: 0.4, softness: 0.02, color: '#ffffff', strength: 1 };

describe('shine', () => {
  const withShine = (shine: unknown) => validatePreset({ ...clone(PRESETS.gold), shine });
  it('is kept as it is and not invented', () => {
    expect(withShine(S)).toEqual({ ...PRESETS.gold, shine: S });
    expect(validatePreset(clone(PRESETS.gold))).not.toHaveProperty('shine');
  });
  it('clamps its numbers', () => {
    expect(withShine({ ...S, height: 9, slant: -9, width: 9, softness: 9, strength: -9 })!.shine).toEqual({ ...S, height: 1, slant: -1, width: 1, softness: 0.5, strength: 0 });
  });
  it('rejects the preset when it is off-shape', () => {
    const { height: _height, ...noHeight } = S;
    for (const bad of [{ ...S, color: 'red' }, 5, noHeight]) expect(withShine(bad)).toBeNull();
  });
});

describe('the three lined looks', () => {
  const lined = ['dash', 'violet', 'active'] as const;
  it('alone have a shine', () => {
    expect(PRESET_IDS.filter((id) => PRESETS[id].shine)).toEqual([...lined]);
  });
  it('have no streak or sparkles at Simple', () => {
    for (const id of lined) expect([PRESETS[id].simple.fx.streak, PRESETS[id].simple.fx.points]).toEqual([0, 0]);
  });
});

describe('drop', () => {
  const withDrop = (drop: unknown) => validatePreset({ ...clone(PRESETS.gold), drop });
  it('is kept, clamped, and not invented', () => {
    expect(withDrop({ x: 0.1, y: 0.4 })!.drop).toEqual({ x: 0.1, y: 0.4 });
    expect(withDrop({ x: -9, y: 9 })!.drop).toEqual({ x: -1, y: 1 });
    expect(validatePreset(clone(PRESETS.gold))).not.toHaveProperty('drop');
  });
  it('rejects the preset when it is off-shape', () => {
    for (const bad of [5, { x: 0.1 }, { x: 'a', y: 0 }]) expect(withDrop(bad)).toBeNull();
  });
  it('is used by the three lined looks only', () => {
    expect(PRESET_IDS.filter((id) => PRESETS[id].drop)).toEqual(['dash', 'violet', 'active']);
  });
});
