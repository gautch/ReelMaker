import type { Layer, LayerMat, Preset } from '../blend';

const L = (off: number, zf: number, d: number, bevT: number, bevS: number, mat: LayerMat): Layer => ({ off, zf, d, bevT, bevS, mat });

// Ported from Docs/lyrics-prototype/main.js PRESETS.candy. Sparkle points are not drawn yet (later pass).
export const candy: Preset = {
  label: 'Candy', font: 'lilita', skew: 0, text: 'Unicorn', points: 'float', pointColor: '#ffffff', streakColor: '#9ec1ff',
  bg: { inner: '#ff5bd0', outer: '#e3139a', speckle: false },
  simple: {
    fx: { bloom: 0.03, env: 0.3, streak: 0, points: 0.0, key: 1.2 },
    layers: [
      L(0.0, 0, 0.06, 0.05, 0.045, { color: '#10a0ff', colorB: '#ffe830', mid: '#7fe6c8', metal: 0, rough: 0.45, clear: 0.25 }),
      L(0.004, -0.02, 0.06, 0.01, 0.004, { color: '#ffffff', colorB: '#ffffff', metal: 0, rough: 0.4, clear: 0 }),
      L(0.016, -0.04, 0.06, 0.02, 0.01, { color: '#ff2f8f', colorB: '#ff2f8f', metal: 0, rough: 0.4, clear: 0.4 }),
      L(0.02, -0.06, 0.12, 0.02, 0.01, { color: '#8a2ad8', colorB: '#8a2ad8', metal: 0, rough: 0.5, clear: 0 }),
    ],
  },
  extreme: {
    fx: { bloom: 0.06, env: 0.3, streak: 0, points: 0.5, key: 1.3 },
    layers: [
      L(0.0, 0, 0.1, 0.075, 0.06, { color: '#10a0ff', colorB: '#ffe830', mid: '#7fe6c8', metal: 0, rough: 0.45, clear: 0.25 }),
      L(0.022, -0.05, 0.1, 0.03, 0.015, { color: '#ffffff', colorB: '#ffffff', metal: 0, rough: 0.3, clear: 0.8 }),
      L(0.07, -0.1, 0.1, 0.05, 0.04, { color: '#ff2f8f', colorB: '#ff2f8f', metal: 0, rough: 0.25, clear: 1 }),
      L(0.085, -0.15, 0.5, 0.04, 0.03, { color: '#7a1fd0', colorB: '#4a0f99', metal: 0, rough: 0.35, clear: 0.5 }),
    ],
  },
};
