import type { FontId } from '../../lyrics/blend';
import { DEFAULT_CAMERA, clampCamera, type CameraAngle } from '../../lyrics/camera';
import { ROLE_LAYERS, setRoleColour, tweakRange, type Role } from '../../lyrics/look';
import { DEFAULT_PLACE, clampPlace, isDefaultPlace, type Placement } from '../../lyrics/place';
import { DEFAULT_FLAT, STAMP_FLAT, clampFlat, sameFlat, startOf, type FlatStyle } from '../../lyrics/flat';
import { BLOCKED_FONTS, PRESETS, type PresetId } from '../../lyrics/presets';
import type { LyricsStyle, TweakId } from '../../model/lyrics';
import { defaultStyle } from '../../model/lyrics';
import type { Project } from '../../model/types';

const withStyle = (p: Project, style: LyricsStyle): Project => ({ ...p, lyrics: { ...p.lyrics, style } });

/** A new preset starts clean: the colour copy, tweaks and font of the old one do not carry over. */
export function setPreset(p: Project, id: PresetId): Project {
  const { flat, ...s } = p.lyrics.style;
  if (flat && s.presetId === id) return withStyle(p, s); // back from 2D to the look underneath, as it was left
  if (!flat && s.presetId === id && s.preset === null && s.font === null && Object.keys(s.tweaks).length === 0) return p;
  return withStyle(p, { ...s, presetId: id, preset: null, tweaks: {}, font: null });
}

/** The 2D look sits over the 3D settings, which stay for when a 3D look is picked again. */
export function setFlatLook(p: Project): Project {
  const { flat } = p.lyrics.style;
  return flat && !flat.stamp ? p : withStyle(p, { ...p.lyrics.style, flat: DEFAULT_FLAT });
}

/** Stamp is the 2D look with a worn starting point. */
export function setStampLook(p: Project): Project {
  return p.lyrics.style.flat?.stamp ? p : withStyle(p, { ...p.lyrics.style, flat: STAMP_FLAT });
}

export function setFlat(p: Project, patch: Partial<FlatStyle>): Project {
  const { flat } = p.lyrics.style;
  if (!flat) return p;
  const next = clampFlat({ ...flat, ...patch });
  return sameFlat(next, flat) ? p : withStyle(p, { ...p.lyrics.style, flat: next });
}

export function setIntensity(p: Project, v: number): Project {
  if (!Number.isFinite(v)) return p;
  const intensity = Math.min(1, Math.max(0, v));
  return intensity === p.lyrics.style.intensity ? p : withStyle(p, { ...p.lyrics.style, intensity });
}

export function setFont(p: Project, font: FontId | null): Project {
  if (font === p.lyrics.style.font || (font && BLOCKED_FONTS[p.lyrics.style.presetId]?.includes(font))) return p;
  return withStyle(p, { ...p.lyrics.style, font });
}

/** Recolours a role. The first edit copies the shipped look into the project (so later changes to the shipped look never alter this project). */
export function setRole(p: Project, role: Role, hex: string): Project {
  const s = p.lyrics.style;
  const shipped = PRESETS[s.presetId];
  const base = s.preset ?? shipped;
  if (role === 'glow') {
    const glow = setRoleColour(base, 'glow', hex);
    return glow.pointColor === base.pointColor && glow.streakColor === base.streakColor ? p : withStyle(p, { ...s, preset: glow });
  }
  // The role's layers are always derived from the shipped look, never from the previous edit: lightness steps are clamped, so
  // chaining picks (a drag through black or white) would flatten the gradient for good.
  const fresh = setRoleColour({ ...shipped, shine: shipped.shine ?? base.shine }, role, hex);
  const take = (from: typeof base.simple, to: typeof base.simple) => ({ ...to, layers: to.layers.map((l, i) => (ROLE_LAYERS[role].includes(i) ? from.layers[i] : l)) });
  const next = { ...base, simple: take(fresh.simple, base.simple), extreme: take(fresh.extreme, base.extreme) };
  if (role === 'face' && base.shine && fresh.shine) next.shine = { ...base.shine, color: fresh.shine.color };
  return JSON.stringify(next) === JSON.stringify(base) ? p : withStyle(p, { ...s, preset: next });
}

export function setTweak(p: Project, id: TweakId, v: number): Project {
  if (!Number.isFinite(v)) return p;
  const s = p.lyrics.style;
  const value = Math.min(tweakRange(id).max, Math.max(tweakRange(id).min, v));
  if ((s.tweaks[id] ?? 1) === value) return p;
  const tweaks = { ...s.tweaks };
  if (value === 1) delete tweaks[id];
  else tweaks[id] = value;
  return withStyle(p, { ...s, tweaks });
}

/** The camera is a project setting: a change of look and Reset look keep it. The default angle is not stored. */
export function setCamera(p: Project, c: CameraAngle): Project {
  const { camera: now, ...rest } = p.lyrics.style;
  const next = clampCamera(c);
  const was = now ?? DEFAULT_CAMERA;
  if (next.x === was.x && next.y === was.y) return p;
  return withStyle(p, next.x === DEFAULT_CAMERA.x && next.y === DEFAULT_CAMERA.y ? rest : { ...rest, camera: next });
}

/** Placement is a project setting like the camera; the default is not stored. */
export function setPlace(p: Project, patch: Partial<Placement>): Project {
  const { place: now, ...rest } = p.lyrics.style;
  const was = now ?? DEFAULT_PLACE;
  const next = clampPlace({ ...was, ...patch });
  if ((Object.keys(next) as (keyof Placement)[]).every((k) => next[k] === was[k])) return p;
  return withStyle(p, isDefaultPlace(next) ? rest : { ...rest, place: next });
}

/** Back to the shipped look of the chosen preset; the preset, the intensity, the camera and the placement stay. */
export function resetLook(p: Project): Project {
  const s = p.lyrics.style;
  if (s.flat) return setFlat(p, startOf(s.flat));
  if (s.preset === null && s.font === null && Object.keys(s.tweaks).length === 0) return p;
  return withStyle(p, { ...defaultStyle, presetId: s.presetId, intensity: s.intensity, ...(s.camera ? { camera: s.camera } : {}), ...(s.place ? { place: s.place } : {}) });
}
