import type { FontId } from '../../lyrics/blend';
import { setRoleColour, TWEAK_RANGE, type Role } from '../../lyrics/look';
import { PRESETS, type PresetId } from '../../lyrics/presets';
import type { LyricsStyle, TweakId } from '../../model/lyrics';
import { defaultStyle } from '../../model/lyrics';
import type { Project } from '../../model/types';

const withStyle = (p: Project, style: LyricsStyle): Project => ({ ...p, lyrics: { ...p.lyrics, style } });

/** A new preset starts clean: the colour copy, tweaks and font of the old one do not carry over. */
export function setPreset(p: Project, id: PresetId): Project {
  const s = p.lyrics.style;
  if (s.presetId === id && s.preset === null && s.font === null && Object.keys(s.tweaks).length === 0) return p;
  return withStyle(p, { ...s, presetId: id, preset: null, tweaks: {}, font: null });
}

export function setIntensity(p: Project, v: number): Project {
  if (!Number.isFinite(v)) return p;
  const intensity = Math.min(1, Math.max(0, v));
  return intensity === p.lyrics.style.intensity ? p : withStyle(p, { ...p.lyrics.style, intensity });
}

export function setFont(p: Project, font: FontId | null): Project {
  return font === p.lyrics.style.font ? p : withStyle(p, { ...p.lyrics.style, font });
}

/** Recolours a role. The first edit copies the shipped look into the project (so later changes to the shipped look never alter this project). */
export function setRole(p: Project, role: Role, hex: string): Project {
  const s = p.lyrics.style;
  const base = s.preset ?? PRESETS[s.presetId];
  const next = setRoleColour(base, role, hex);
  return JSON.stringify(next) === JSON.stringify(base) ? p : withStyle(p, { ...s, preset: next });
}

export function setTweak(p: Project, id: TweakId, v: number): Project {
  if (!Number.isFinite(v)) return p;
  const s = p.lyrics.style;
  const value = Math.min(TWEAK_RANGE.max, Math.max(TWEAK_RANGE.min, v));
  if ((s.tweaks[id] ?? 1) === value) return p;
  const tweaks = { ...s.tweaks };
  if (value === 1) delete tweaks[id];
  else tweaks[id] = value;
  return withStyle(p, { ...s, tweaks });
}

/** Back to the shipped look of the chosen preset; the preset and the intensity stay. */
export function resetLook(p: Project): Project {
  const s = p.lyrics.style;
  if (s.preset === null && s.font === null && Object.keys(s.tweaks).length === 0) return p;
  return withStyle(p, { ...defaultStyle, presetId: s.presetId, intensity: s.intensity });
}
