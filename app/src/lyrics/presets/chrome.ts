import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });

// Ported from Docs/lyrics-prototype/main.js PRESETS.chrome. Streaks and points are not drawn yet (later pass).
export const chrome: Preset = {
  label: 'Chrome', font: 'bungee', skew: 0.22, text: 'FURIOUS', points: 'streak', pointColor: '#ffae55', streakColor: '#9ec1ff',
  bg: { inner: '#1a1430', outer: '#020206', speckle: false },
  simple: {
    fx: { bloom: 0.06, env: 1.0, streak: 0.0, points: 0.0, key: 1.0 },
    layers: [
      L(0.0, 0, 0.05, 0.03, 0.026, { color: '#dfe5f5', colorB: '#4a5270', metal: 1, rough: 0.08, clear: 0 }),
      L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#ffffff', colorB: '#ffffff', metal: 1, rough: 0.05, clear: 0 }),
      L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#9fb2d8', colorB: '#9fb2d8', metal: 1, rough: 0.1, clear: 0 }),
      L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#15161c', colorB: '#15161c', metal: 1, rough: 0.2, clear: 0 }),
    ],
  },
  extreme: {
    fx: { bloom: 0.3, env: 1.3, streak: 1.0, points: 0.6, key: 0.6 },
    layers: [
      L(0.0, 0, 0.09, 0.045, 0.04, { color: '#dfe5f5', colorB: '#2b3148', metal: 1, rough: 0.06, clear: 0.3 }),
      L(0.014, -0.04, 0.09, 0.02, 0.012, { color: '#ffffff', colorB: '#c4cde2', metal: 1, rough: 0.04, clear: 0.5 }),
      L(0.034, -0.08, 0.1, 0.03, 0.02, { color: '#b4c4e6', colorB: '#6d7da4', metal: 1, rough: 0.06, clear: 0.5 }),
      L(0.05, -0.12, 0.4, 0.03, 0.026, { color: '#101117', colorB: '#050509', metal: 1, rough: 0.18, clear: 0.4 }),
    ],
  },
};
