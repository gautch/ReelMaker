import type { FontId, Preset } from '../blend';
import { FONT_IDS } from '../fontIds';
import { candy } from './candy';
import { chrome } from './chrome';
import { fire } from './fire';
import { gold } from './gold';

export type PresetId = 'gold' | 'candy' | 'fire' | 'chrome';
export const PRESET_IDS: readonly PresetId[] = ['gold', 'candy', 'fire', 'chrome'];
export const PRESETS: Record<PresetId, Preset> = { gold, candy, fire, chrome };

/**
 * Faces a look cannot use. Anton is narrow, and Gold and Candy at Extreme push the outline out further than its notches are wide, which fills
 * the bowl of a 2 or a 3 (tests/lyrics/fontsWedges.test.ts proves it). Remove an entry only when that test says the pair is clean.
 */
export const BLOCKED_FONTS: Partial<Record<PresetId, readonly FontId[]>> = { gold: ['anton'], candy: ['anton'] };

/** The faces the Font select offers for a look. */
export const fontsFor = (id: PresetId): FontId[] => FONT_IDS.filter((f) => !BLOCKED_FONTS[id]?.includes(f));
