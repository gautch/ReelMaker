import type { Preset } from '../blend';
import { candy } from './candy';
import { chrome } from './chrome';
import { fire } from './fire';
import { gold } from './gold';

export type PresetId = 'gold' | 'candy' | 'fire' | 'chrome';
export const PRESET_IDS: readonly PresetId[] = ['gold', 'candy', 'fire', 'chrome'];
export const PRESETS: Record<PresetId, Preset> = { gold, candy, fire, chrome };
