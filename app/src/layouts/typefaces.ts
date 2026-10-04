import type { TypefaceId } from '../model/types';

export interface Typeface { id: TypefaceId; label: string; family: string; regular: number; bold: number; charW: number }

// Stand-in fonts (bundled). Replace the family and fontsource import to swap in final fonts.
export const typefaces: Typeface[] = [
  { id: 'grotesk', label: 'Grotesk', family: 'Space Grotesk', regular: 400, bold: 700, charW: 0.56 },
  { id: 'condensed', label: 'Condensed', family: 'Oswald', regular: 400, bold: 700, charW: 0.44 },
  { id: 'serif', label: 'Serif', family: 'Playfair Display', regular: 400, bold: 700, charW: 0.52 },
  { id: 'mono', label: 'Mono', family: 'JetBrains Mono', regular: 400, bold: 700, charW: 0.6 },
  { id: 'clean', label: 'Clean', family: 'Inter', regular: 400, bold: 700, charW: 0.56 },
  { id: 'tiktok', label: 'TikTok', family: 'Montserrat', regular: 400, bold: 800, charW: 0.64 },
];

export const META_FAMILY = 'JetBrains Mono';

export function getTypeface(id: TypefaceId): Typeface {
  return typefaces.find((t) => t.id === id) ?? typefaces[0];
}

export function fontString(tf: Typeface, weight: 'regular' | 'bold', size: number): string {
  return `${weight === 'bold' ? tf.bold : tf.regular} ${size}px "${tf.family}", sans-serif`;
}

export async function loadTypeface(tf: Typeface): Promise<void> {
  await Promise.all([
    document.fonts.load(fontString(tf, 'regular', 32)),
    document.fonts.load(fontString(tf, 'bold', 32)),
    document.fonts.load(`400 20px "${META_FAMILY}"`),
  ]);
}
