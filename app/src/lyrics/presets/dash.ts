import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });
// Glossy paint: low metal keeps the flat colours bright.
const m = (color: string, colorB = color, mid?: string): LayerMat => ({ color, colorB, ...(mid ? { mid } : {}), metal: 0.1, rough: 0.35, clear: 0.4 });

const face = m('#ffffff', '#f2f2f4', '#bcbcc4');
const orange = m('#f26a0a');
const red = m('#e63a0a');

// Clean and bright: a white face cut by a slanted line, orange and red shells, a deep dark red body.
export const dash: Preset = {
  label: 'Dash', font: 'montserrat-italic', skew: 0, text: 'Dash', points: 'twinkle', pointColor: '#ffffff', streakColor: '#ffffff',
  bg: { inner: '#a8a8ac', outer: '#6c6c72', speckle: false },
  shine: { height: 0.5, slant: 0.45, width: 0.5, softness: 0.01, color: '#ffffff', strength: 1 },
  drop: { x: -0.1, y: 0.5 },
  simple: {
    fx: { bloom: 0, env: 0.35, streak: 0, points: 0, key: 1.4 },
    layers: [
      L(0.0, 0, 0.05, 0.016, 0.012, face),
      L(0.022, -0.02, 0.16, 0.01, 0.004, orange),
      L(0.036, -0.16, 0.14, 0.01, 0.004, red),
      L(0.039, -0.28, 0.32, 0.015, 0.008, m('#a81a06', '#7a1004')),
    ],
  },
  extreme: {
    fx: { bloom: 0.03, env: 0.45, streak: 0, points: 0, key: 1.4 },
    layers: [
      L(0.0, 0, 0.09, 0.02, 0.014, face),
      L(0.032, -0.05, 0.24, 0.02, 0.01, orange),
      L(0.052, -0.26, 0.22, 0.02, 0.01, red),
      L(0.058, -0.46, 0.5, 0.03, 0.02, m('#a81a06', '#7a1004')),
    ],
  },
};
