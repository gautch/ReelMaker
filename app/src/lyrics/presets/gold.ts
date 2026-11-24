import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });

// Ported from Docs/lyrics-prototype/main.js PRESETS.gold.
export const gold: Preset = {
  label: 'Gold Award',
  font: 'bowlby',
  skew: 0,
  text: 'AWARD',
  points: 'twinkle',
  pointColor: '#ffe7a0', streakColor: '#ffd98a',
  bg: { inner: '#4a3512', outer: '#060403', speckle: true },
  simple: {
    fx: { bloom: 0.06, env: 1.0, streak: 0, points: 0.0, key: 1.0 },
    layers: [
      L(0.0, 0, 0.05, 0.035, 0.03, { color: '#f6c850', colorB: '#c8861a', metal: 1, rough: 0.28, clear: 0.2 }),
      L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#fff0b0', colorB: '#fff0b0', metal: 1, rough: 0.2, clear: 0 }),
      L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#b8791a', colorB: '#b8791a', metal: 1, rough: 0.3, clear: 0 }),
      L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#6d4208', colorB: '#6d4208', metal: 1, rough: 0.4, clear: 0 }),
    ],
  },
  extreme: {
    fx: { bloom: 0.2, env: 1.1, streak: 0.45, points: 0.45, key: 0.55 },
    layers: [
      L(0.0, 0, 0.09, 0.05, 0.045, { color: '#ffd35a', colorB: '#d98a10', metal: 0.88, rough: 0.2, clear: 0.35 }),
      L(0.05, -0.04, 0.09, 0.02, 0.014, { color: '#fff0a8', colorB: '#ffd45c', metal: 0.9, rough: 0.15, clear: 0.3 }),
      L(0.1, -0.08, 0.1, 0.025, 0.022, { color: '#e0a02a', colorB: '#9c5f0c', metal: 0.9, rough: 0.2, clear: 0.3 }),
      L(0.13, -0.12, 0.42, 0.03, 0.03, { color: '#9a5e0c', colorB: '#4a2905', metal: 0.85, rough: 0.3, clear: 0.2 }),
    ],
  },
};
