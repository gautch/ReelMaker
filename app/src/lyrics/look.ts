import { DEFAULT_FLAT, sameFlat } from './flat';
import type { Preset, PresetParams } from './blend';
import { PRESETS } from './presets';
import type { LyricsStyle, TweakId } from '../model/lyrics';

export type LayerRole = 'face' | 'rim' | 'body';
export type Role = LayerRole | 'glow';
/** The prototype's four shells: face, two rims, body. Glow is not a layer: it colours the sparkles and the streak. */
export const ROLE_LAYERS: Record<LayerRole, number[]> = { face: [0], rim: [1, 2], body: [3] };

/** The Base extrusion slider (depth) reaches further than the Advanced sliders. */
export const tweakRange = (id: TweakId): { min: number; max: number } => ({ min: 0.5, max: id === 'depth' ? 2.5 : 1.5 });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---- hex <-> HSL, so a role colour can bring its own hue and keep the preset's lightness steps ----

function toHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round(clamp(v + m, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
}

/** The other stop of a gradient, recoloured to hue and saturation of `next` and the same lightness step from `prev` as `stop` had. */
function followStop(stop: string, prev: string, next: string): string {
  if (stop.toLowerCase() === prev.toLowerCase()) return next;
  const [, , lp] = toHsl(prev), [, , ls] = toHsl(stop), [h, s, ln] = toHsl(next);
  return fromHsl(h, s, clamp(ln + (ls - lp), 0, 1));
}

export function roleColour(p: Preset, role: Role): string {
  if (role === 'glow') return p.pointColor;
  return p.simple.layers[ROLE_LAYERS[role][0]].mat.color;
}

/** Recolours every stop of the role's layers in both states; layers already that colour are left exactly as they are. Never mutates. */
export function setRoleColour(p: Preset, role: Role, hex: string): Preset {
  if (role === 'glow') return { ...p, pointColor: hex, streakColor: hex };
  const recolour = (params: PresetParams): PresetParams => ({
    ...params,
    layers: params.layers.map((l, i) => {
      if (!ROLE_LAYERS[role].includes(i) || l.mat.color.toLowerCase() === hex.toLowerCase()) return l;
      const { color, colorB, mid } = l.mat;
      return { ...l, mat: { ...l.mat, color: hex, colorB: followStop(colorB, color, hex), ...(mid ? { mid: followStop(mid, color, hex) } : {}) } };
    }),
  });
  const out = { ...p, simple: recolour(p.simple), extreme: recolour(p.extreme) };
  const face = p.simple.layers[0].mat.color;
  if (role === 'face' && p.shine && face.toLowerCase() !== hex.toLowerCase()) out.shine = { ...p.shine, color: followStop(p.shine.color, face, hex) };
  return out;
}

/** Multipliers over a look: depth (the whole layer stack), bevel, glow (bloom), light (key light) and gloss (less roughness). Each is clamped to its tweakRange. */
export function applyTweaks(p: Preset, t: Partial<Record<TweakId, number>>): Preset {
  const f = (id: TweakId) => (typeof t[id] === 'number' && Number.isFinite(t[id]) ? clamp(t[id]!, tweakRange(id).min, tweakRange(id).max) : 1);
  const [depth, bevel, glow, light, gloss] = (['depth', 'bevel', 'glow', 'light', 'gloss'] as const).map(f);
  if ([depth, bevel, glow, light, gloss].every((v) => v === 1)) return p;
  const tweak = (params: PresetParams): PresetParams => ({
    fx: { ...params.fx, bloom: clamp(params.fx.bloom * glow, 0, 1), streak: clamp(params.fx.streak * glow, 0, 2), key: clamp(params.fx.key * light, 0, 4) },
    layers: params.layers.map((l) => ({
      ...l,
      d: clamp(l.d * depth, 0.01, 2),
      zf: clamp(l.zf * depth, -2, 0),
      bevT: clamp(l.bevT * bevel, 0.001, 0.15),
      bevS: clamp(l.bevS * bevel, 0.001, 0.15),
      mat: { ...l.mat, rough: clamp(l.mat.rough / gloss, 0, 1) },
    })),
  });
  return { ...p, simple: tweak(p.simple), extreme: tweak(p.extreme) };
}

/** What the renderer draws for a project's style: the edited copy or the shipped look, with tweaks and the chosen font applied. */
export function effectivePreset(s: LyricsStyle): Preset {
  const tweaked = applyTweaks(s.preset ?? PRESETS[s.presetId], s.tweaks);
  return s.font ? { ...tweaked, font: s.font } : tweaked;
}

export const isDefaultLook = (s: LyricsStyle): boolean => (s.flat ? sameFlat(s.flat, DEFAULT_FLAT) : s.preset === null && s.font === null && Object.keys(s.tweaks).length === 0);
