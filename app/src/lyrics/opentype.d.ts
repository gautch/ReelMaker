// opentype.js 2.x ships no types; only the slice fonts.ts uses is declared.
declare module 'opentype.js' {
  export interface OTCommand {
    type: string;
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }
  export interface OTGlyph {
    advanceWidth?: number;
    xMin: number;
    xMax: number;
    unicode?: number;
    unicodes?: number[];
    path: { commands: OTCommand[] };
  }
  export interface OTFont {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    encoding: { cmap?: { glyphIndexMap: Record<string, number> } };
    glyphs: { glyphs: Record<number, OTGlyph> };
    tables: {
      head: { xMin: number; xMax: number; yMin: number; yMax: number };
      post: { underlinePosition: number; underlineThickness: number };
    };
    getEnglishName(name: string): string;
  }
  export function parse(buffer: ArrayBuffer): OTFont;
}
