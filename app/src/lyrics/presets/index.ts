import type { FontId, Preset } from '../blend';
import { FONT_IDS } from '../fontIds';
import { active } from './active';
import { candy } from './candy';
import { chrome } from './chrome';
import { dash } from './dash';
import { fire } from './fire';
import { gold } from './gold';
import { violet } from './violet';

export type PresetId = 'gold' | 'candy' | 'fire' | 'chrome' | 'dash' | 'violet' | 'active';
export const PRESET_IDS: readonly PresetId[] = ['gold', 'candy', 'fire', 'chrome', 'dash', 'violet', 'active'];
export const PRESETS: Record<PresetId, Preset> = { gold, candy, fire, chrome, dash, violet, active };

/**
 * Faces a look cannot use. Anton is narrow and Montserrat Black has tight counters, and Gold and Candy at Extreme push the outline out further than its notches are wide, which fills
 * the bowl of a 2, 3 or 6 (tests/lyrics/fontsWedges.test.ts proves it). Remove an entry only when that test says the pair is clean.
 */
export const BLOCKED_FONTS: Partial<Record<PresetId, readonly FontId[]>> = { gold: ['anton', 'montserrat', 'montserrat-italic'], candy: ['anton', 'montserrat', 'montserrat-italic'] };

/** The faces the Font select offers for a look. */
export const fontsFor = (id: PresetId): FontId[] => FONT_IDS.filter((f) => !BLOCKED_FONTS[id]?.includes(f));
