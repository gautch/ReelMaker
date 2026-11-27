import { describe, it, expect } from 'vitest';
import { PRESETS } from '../src/lyrics/presets';
import { ROLE_LAYERS, applyTweaks, effectivePreset, isDefaultLook, roleColour, setRoleColour } from '../src/lyrics/look';
import { defaultStyle } from '../src/model/lyrics';

const gold = PRESETS.gold;
const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };

describe('setRoleColour', () => {
  it('recolours every stop of the face layer in both states and nothing else', () => {
    const p = setRoleColour(gold, 'face', '#ff0000');
    for (const state of ['simple', 'extreme'] as const) {
      const l = p[state].layers[0].mat;
      expect(l.color).toBe('#ff0000');
      expect(l.colorB).not.toBe(gold[state].layers[0].mat.colorB);
      expect(p[state].layers.slice(1)).toEqual(gold[state].layers.slice(1));
      expect(p[state].fx).toEqual(gold[state].fx);
    }
  });
  it('keeps a stop that was darker than the colour darker', () => {
    // gold face: color #f6c850 is lighter than colorB #c8861a
    const p = setRoleColour(gold, 'face', '#3366ff');
    expect(light(p.simple.layers[0].mat.colorB)).toBeLessThan(light(p.simple.layers[0].mat.color));
  });
  it('recolours mid when the layer has one', () => {
    const p = setRoleColour(PRESETS.candy, 'face', '#ff0000');
    expect(p.simple.layers[0].mat.mid).toBeDefined();
    expect(p.simple.layers[0].mat.mid).not.toBe(PRESETS.candy.simple.layers[0].mat.mid);
  });
  it('rim changes layers 1 and 2 and body layer 3', () => {
    const rim = setRoleColour(gold, 'rim', '#00ff00');
    expect(rim.simple.layers[0]).toEqual(gold.simple.layers[0]);
    expect(rim.simple.layers[1].mat.color).toBe('#00ff00');
    expect(rim.simple.layers[2].mat.color).toBe('#00ff00');
    expect(rim.simple.layers[3]).toEqual(gold.simple.layers[3]);
    const body = setRoleColour(gold, 'body', '#0000ff');
    expect(body.extreme.layers[3].mat.color).toBe('#0000ff');
    expect(body.extreme.layers[2]).toEqual(gold.extreme.layers[2]);
    expect(ROLE_LAYERS).toEqual({ face: [0], rim: [1, 2], body: [3] });
  });
  it('does not mutate its input and setting the same colour twice changes nothing more', () => {
    const before = JSON.stringify(gold);
    const once = setRoleColour(gold, 'face', '#123456');
    expect(JSON.stringify(gold)).toBe(before);
    expect(setRoleColour(once, 'face', '#123456')).toEqual(once);
  });
  it('roleColour reads back what was set', () => {
    expect(roleColour(setRoleColour(gold, 'rim', '#abcdef'), 'rim')).toBe('#abcdef');
  });
});

describe('applyTweaks', () => {
  it('scales depth, bevel, glow, light and gloss, each clamped to its range', () => {
    expect(applyTweaks(gold, { depth: 9 })).toEqual(applyTweaks(gold, { depth: 2.5 }));
    expect(applyTweaks(gold, { bevel: 9 })).toEqual(applyTweaks(gold, { bevel: 1.5 }));
    const q = applyTweaks(gold, { glow: 0.5, light: 1.2, bevel: 1.5, gloss: 1.5 });
    expect(q.extreme.fx.bloom).toBeCloseTo(gold.extreme.fx.bloom * 0.5);
    expect(q.simple.fx.key).toBeCloseTo(gold.simple.fx.key * 1.2);
    expect(q.simple.layers[0].bevS).toBeCloseTo(Math.min(0.15, gold.simple.layers[0].bevS * 1.5));
    expect(q.simple.layers[0].mat.rough).toBeCloseTo(gold.simple.layers[0].mat.rough / 1.5);
  });
  it('empty tweaks and factor 1 change nothing', () => {
    expect(applyTweaks(gold, {})).toEqual(gold);
    expect(applyTweaks(gold, { depth: 1 })).toEqual(gold);
  });
  it('ignores non-finite factors and keeps results in valid ranges', () => {
    expect(applyTweaks(gold, { depth: NaN })).toEqual(gold);
    const q = applyTweaks(gold, { glow: 1.5, depth: 1.5, bevel: 1.5 });
    expect(q.extreme.fx.bloom).toBeLessThanOrEqual(1);
    expect(Math.max(...q.extreme.layers.map((l) => l.d))).toBeLessThanOrEqual(1);
  });
});

describe('effectivePreset', () => {
  it('uses the shipped preset, a copy when there is one, and the chosen font', () => {
    expect(effectivePreset(defaultStyle)).toEqual(gold);
    const copy = setRoleColour(gold, 'face', '#ff0000');
    expect(effectivePreset({ ...defaultStyle, preset: copy }).simple.layers[0].mat.color).toBe('#ff0000');
    expect(effectivePreset({ ...defaultStyle, presetId: 'fire' }).font).toBe('anton');
    expect(effectivePreset({ ...defaultStyle, font: 'bungee' }).font).toBe('bungee');
  });
  it('applies the tweaks on top', () => {
    expect(effectivePreset({ ...defaultStyle, tweaks: { depth: 1.5 } }).simple.layers[0].d).toBeCloseTo(gold.simple.layers[0].d * 1.5);
  });
});

describe('isDefaultLook', () => {
  it('is true only without a copy, tweaks or font', () => {
    expect(isDefaultLook(defaultStyle)).toBe(true);
    expect(isDefaultLook({ ...defaultStyle, intensity: 0.7, presetId: 'candy' })).toBe(true);
    expect(isDefaultLook({ ...defaultStyle, tweaks: { depth: 1.2 } })).toBe(false);
    expect(isDefaultLook({ ...defaultStyle, font: 'anton' })).toBe(false);
    expect(isDefaultLook({ ...defaultStyle, preset: gold })).toBe(false);
  });
});

describe('Glow role and tweak', () => {
  it('setRoleColour glow sets only the point and streak colours and does not mutate', () => {
    const before = JSON.stringify(gold);
    const p = setRoleColour(gold, 'glow', '#ff0000');
    expect(p.pointColor).toBe('#ff0000');
    expect(p.streakColor).toBe('#ff0000');
    expect(p.simple).toEqual(gold.simple);
    expect(p.extreme).toEqual(gold.extreme);
    expect(JSON.stringify(gold)).toBe(before);
    expect(roleColour(p, 'glow')).toBe('#ff0000');
    expect(roleColour(gold, 'glow')).toBe(gold.pointColor);
  });
  it('the Glow tweak scales bloom and streak, and nothing else', () => {
    const up = applyTweaks(gold, { glow: 1.5 });
    for (const state of ['simple', 'extreme'] as const) {
      expect(up[state].fx.bloom).toBeCloseTo(Math.min(1, gold[state].fx.bloom * 1.5));
      expect(up[state].fx.streak).toBeCloseTo(Math.min(2, gold[state].fx.streak * 1.5));
      expect(up[state].fx.points).toBe(gold[state].fx.points);
      expect(up[state].layers).toEqual(gold[state].layers);
    }
    expect(applyTweaks(gold, { glow: 0.5 }).extreme.fx.streak).toBeCloseTo(gold.extreme.fx.streak * 0.5);
    expect(applyTweaks(gold, { depth: 1.5 }).extreme.fx.streak).toBe(gold.extreme.fx.streak);
  });
});

describe('setRoleColour on a look with a shine', () => {
  const shine = { height: 0.5, slant: 0, width: 0.4, softness: 0.02, color: gold.simple.layers[0].mat.color, strength: 1 };
  const lined = { ...gold, shine };
  it('face recolours the line with it', () => {
    expect(setRoleColour(lined, 'face', '#ff0000').shine!.color).toBe('#ff0000');
  });
  it('the other roles leave it alone', () => {
    for (const role of ['rim', 'body', 'glow'] as const) expect(setRoleColour(lined, role, '#ff0000').shine).toEqual(shine);
  });
});

describe('extrusion', () => {
  it('scales the depth and the position of every layer in both states', () => {
    const p = applyTweaks(gold, { depth: 2 });
    for (const state of ['simple', 'extreme'] as const) p[state].layers.forEach((l, i) => {
      expect(l.d).toBeCloseTo(Math.min(2, gold[state].layers[i].d * 2));
      expect(l.zf).toBeCloseTo(Math.max(-2, gold[state].layers[i].zf * 2));
    });
  });
});
