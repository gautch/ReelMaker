import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });
// Glossy paint: low metal keeps the flat colours bright.
const m = (color: string, colorB = color, mid?: string): LayerMat => ({ color, colorB, ...(mid ? { mid } : {}), metal: 0.1, rough: 0.35, clear: 0.4 });

const face = m('#b48cff', '#4326f0', '#c486f2');
const edge = m('#ffffff');
const purple = m('#8a22d8');

// Bright purple: a banded lilac to blue violet face, a thin white edge, a purple to magenta body, a streak for flares at Extreme.
export const violet: Preset = {
  label: 'Violet', font: 'montserrat', skew: 0, text: 'DEVIL', points: 'twinkle', pointColor: '#f0c8ff', streakColor: '#c04cff',
  bg: { inner: '#8a3ae0', outer: '#1a1260', speckle: false },
  shine: { height: 0.45, slant: 0, width: 0.3, softness: 0.01, color: '#f6d8ff', strength: 1 },
  drop: { x: 0.08, y: 0.35 },
  simple: {
    fx: { bloom: 0.04, env: 0.35, streak: 0, points: 0, key: 1.4 },
    layers: [
      L(0.0, 0, 0.05, 0.015, 0.012, face),
      L(0.022, -0.02, 0.05, 0.008, 0.004, edge),
      L(0.038, -0.04, 0.16, 0.01, 0.004, purple),
      L(0.042, -0.18, 0.24, 0.015, 0.008, m('#b01ec8', '#4a0a78')),
    ],
  },
  extreme: {
    fx: { bloom: 0.06, env: 0.45, streak: 0.35, points: 0.3, key: 1.3 },
    layers: [
      L(0.0, 0, 0.09, 0.02, 0.016, face),
      L(0.03, -0.04, 0.09, 0.012, 0.006, edge),
      L(0.052, -0.08, 0.26, 0.02, 0.01, purple),
      L(0.058, -0.32, 0.45, 0.03, 0.02, m('#b01ec8', '#4a0a78')),
    ],
  },
};
