import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });
// Glossy paint: low metal keeps the flat colours bright.
const m = (color: string, colorB = color, mid?: string): LayerMat => ({ color, colorB, ...(mid ? { mid } : {}), metal: 0.1, rough: 0.35, clear: 0.4 });

const face = m('#ffd21a', '#ffe045', '#f09c00');
const blue = m('#1d4fb8');
const white = m('#ffffff');

// Stacked script: a gold face with a middle shine, a blue outline, a white outline, a thick orange body.
export const active: Preset = {
  label: 'Active', font: 'lobster', skew: 0, text: 'Active', points: 'twinkle', pointColor: '#fff0b0', streakColor: '#ffd070',
  bg: { inner: '#4a7ad0', outer: '#1c3a80', speckle: false },
  shine: { height: 0.48, slant: 0, width: 0.25, softness: 0.01, color: '#fff6a8', strength: 1 },
  drop: { x: 0.1, y: 0.5 },
  simple: {
    fx: { bloom: 0, env: 0.35, streak: 0, points: 0, key: 1.4 },
    layers: [
      L(0.0, 0, 0.05, 0.015, 0.012, face),
      L(0.024, -0.02, 0.05, 0.01, 0.004, blue),
      L(0.046, -0.04, 0.05, 0.01, 0.004, white),
      L(0.05, -0.06, 0.4, 0.015, 0.008, m('#ff9a10', '#d86a00')),
    ],
  },
  extreme: {
    fx: { bloom: 0.04, env: 0.45, streak: 0, points: 0, key: 1.4 },
    layers: [
      L(0.0, 0, 0.09, 0.02, 0.016, face),
      L(0.034, -0.04, 0.09, 0.015, 0.008, blue),
      L(0.064, -0.08, 0.1, 0.02, 0.01, white),
      L(0.07, -0.12, 0.75, 0.025, 0.018, m('#ff9a10', '#d86a00')),
    ],
  },
};
