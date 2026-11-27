import type { FontId } from './blend';

/** Pure list of the bundled faces (fonts.ts imports the font files, which node tests cannot). */
export const FONT_IDS: readonly FontId[] = ['bowlby', 'lilita', 'anton', 'bungee', 'lobster', 'montserrat', 'montserrat-italic'];
