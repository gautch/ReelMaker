import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });

// Ported from Docs/lyrics-prototype/main.js PRESETS.fire. The flame shader (fx.fire) and rising points are not drawn yet (later pass).
export const fire: Preset = {
  label: 'Fire', font: 'anton', skew: 0, text: 'FIRE', points: 'rise', pointColor: '#ffb040', streakColor: '#9ec1ff',
  bg: { inner: '#2a0c05', outer: '#060101', speckle: false },
  simple: {
    fx: { bloom: 0.12, env: 0.7, streak: 0, points: 0.0, key: 1.0, fire: 0.4 },
    layers: [
      L(0.0, 0, 0.05, 0.03, 0.028, { color: '#30140a', colorB: '#30140a', metal: 0.6, rough: 0.35, clear: 0.2 }),
      L(0.004, -0.02, 0.05, 0.01, 0.004, { color: '#ffb02e', colorB: '#ffb02e', metal: 1, rough: 0.25, clear: 0 }),
      L(0.006, -0.04, 0.05, 0.01, 0.004, { color: '#a82208', colorB: '#a82208', metal: 0.8, rough: 0.35, clear: 0 }),
      L(0.008, -0.06, 0.16, 0.01, 0.006, { color: '#1a0804', colorB: '#1a0804', metal: 0.6, rough: 0.5, clear: 0 }),
    ],
  },
  extreme: {
    fx: { bloom: 0.35, env: 0.8, streak: 0, points: 0.8, key: 1.0, fire: 1.15 },
    layers: [
      L(0.0, 0, 0.09, 0.045, 0.04, { color: '#2a0f06', colorB: '#2a0f06', metal: 0.7, rough: 0.28, clear: 0.6 }),
      L(0.022, -0.04, 0.09, 0.025, 0.016, { color: '#ffd24a', colorB: '#ff8a1c', metal: 1, rough: 0.2, clear: 0.4 }),
      L(0.05, -0.08, 0.1, 0.03, 0.025, { color: '#c42a0a', colorB: '#7a1204', metal: 0.8, rough: 0.28, clear: 0.4 }),
      L(0.064, -0.12, 0.4, 0.03, 0.028, { color: '#241008', colorB: '#0c0402', metal: 0.7, rough: 0.4, clear: 0.2 }),
    ],
  },
};
