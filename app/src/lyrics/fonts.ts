import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { parse } from 'opentype.js';
import bowlbyUrl from '@fontsource/bowlby-one/files/bowlby-one-latin-400-normal.woff?url';
import lilitaUrl from '@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff?url';
import antonUrl from '@fontsource/anton/files/anton-latin-400-normal.woff?url';
import bungeeUrl from '@fontsource/bungee/files/bungee-latin-400-normal.woff?url';
import lobsterUrl from '@fontsource/lobster/files/lobster-latin-400-normal.woff?url';
import montserratUrl from '@fontsource/montserrat/files/montserrat-latin-900-normal.woff?url';
import montserratItalicUrl from '@fontsource/montserrat/files/montserrat-latin-900-italic.woff?url';
import interUrl from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import oswaldUrl from '@fontsource/oswald/files/oswald-latin-400-normal.woff?url';
import merriweatherUrl from '@fontsource/merriweather/files/merriweather-latin-400-normal.woff?url';
import stardosUrl from '@fontsource/stardos-stencil/files/stardos-stencil-latin-400-normal.woff?url';
import sairaStencilUrl from '@fontsource/saira-stencil-one/files/saira-stencil-one-latin-400-normal.woff?url';
import specialEliteUrl from '@fontsource/special-elite/files/special-elite-latin-400-normal.woff?url';
import type { FontId } from './blend';
import type { FlatFontId } from './flat';

export { FONT_IDS } from './fontIds';

// Local replacement for three's TTFLoader, which imports opentype.js from a CDN.
// Converts an opentype font into the typeface JSON three's Font expects.
export function toTypeface(buf: ArrayBuffer) {
  const font = parse(buf);
  const scale = 100000 / ((font.unitsPerEm || 2048) * 72);
  const map = font.encoding.cmap!.glyphIndexMap;
  const glyphs: Record<string, { ha: number; x_min: number; x_max: number; o: string }> = {};
  for (const code of Object.keys(map)) {
    const g = font.glyphs.glyphs[map[code]];
    let o = '';
    for (const c of g.path.commands) {
      const type = c.type.toLowerCase() === 'c' ? 'b' : c.type.toLowerCase();
      o += type + ' ';
      if (c.x !== undefined && c.y !== undefined) o += Math.round(c.x * scale) + ' ' + Math.round(c.y * scale) + ' ';
      if (c.x1 !== undefined && c.y1 !== undefined) o += Math.round(c.x1 * scale) + ' ' + Math.round(c.y1 * scale) + ' ';
      if (c.x2 !== undefined && c.y2 !== undefined) o += Math.round(c.x2 * scale) + ' ' + Math.round(c.y2 * scale) + ' ';
    }
    const token = { ha: Math.round((g.advanceWidth ?? 0) * scale), x_min: Math.round(g.xMin * scale), x_max: Math.round(g.xMax * scale), o };
    const points = g.unicodes && g.unicodes.length > 0 ? g.unicodes : g.unicode !== undefined ? [g.unicode] : [];
    for (const u of points) glyphs[String.fromCodePoint(u)] = token;
  }
  return {
    glyphs,
    familyName: font.getEnglishName('fullName'),
    ascender: Math.round(font.ascender * scale),
    descender: Math.round(font.descender * scale),
    underlinePosition: font.tables.post.underlinePosition,
    underlineThickness: font.tables.post.underlineThickness,
    boundingBox: { ...font.tables.head },
    resolution: 1000,
    original_font_information: {},
  };
}

const URLS: Record<FontId | FlatFontId, string> = { inter: interUrl, oswald: oswaldUrl, merriweather: merriweatherUrl, stardos: stardosUrl, 'saira-stencil': sairaStencilUrl, 'special-elite': specialEliteUrl, bowlby: bowlbyUrl, lilita: lilitaUrl, anton: antonUrl, bungee: bungeeUrl, lobster: lobsterUrl, montserrat: montserratUrl, 'montserrat-italic': montserratItalicUrl };
export type { FontId };
export const FONT_LABELS: Record<FontId, string> = { bowlby: 'Bowlby One', lilita: 'Lilita One', anton: 'Anton', bungee: 'Bungee', lobster: 'Lobster', montserrat: 'Montserrat Black', 'montserrat-italic': 'Montserrat Black Italic' };

const cache = new Map<FontId | FlatFontId, Promise<Font>>();

export function loadFont(id: FontId | FlatFontId): Promise<Font> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(URLS[id]).then(async (r) => new Font(toTypeface(await r.arrayBuffer()) as unknown as ConstructorParameters<typeof Font>[0]));
    cache.set(id, p);
  }
  return p;
}
