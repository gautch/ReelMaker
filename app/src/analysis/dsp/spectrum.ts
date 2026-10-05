import { fft } from './fft';

export const FRAME = 1024;
export const HOP = 256;
/**
 * Calibration knob: log-spectral flux peaks in the first frame whose window contains an onset, so the onset
 * is roughly at the END of that window. Adjust this single constant if the grid-offset tests show a constant bias.
 */
export const ONSET_DELAY_SAMPLES = FRAME - HOP / 2;
export const BANDS = { low: [30, 150], mid: [200, 3000], high: [6000, 11000] } as const;
const GAMMA = 20;
/** Kick "punch" band (Hz): a kick re-attacks here, while a sub-bass line mostly lives below it. */
export const PUNCH_BAND = [100, 165] as const;

export type BandName = keyof typeof BANDS;
export type PerBand = Record<BandName, Float32Array>;

export interface Spectrum {
  sampleRate: number;
  frameRate: number; // frames per second = sampleRate / HOP
  frames: number;
  flux: PerBand;     // log-compressed positive spectral flux per band
  /**
   * Positive flux of the LINEAR magnitude in the low band (no log compression). Loud low attacks (kicks)
   * dominate it, while quiet low-band rises (a snare's body, noise in a quiet bin) that log flux would
   * amplify barely register. Used by the kick lane.
   */
  lowLinFlux: Float32Array;
  punchEnergy: Float32Array; // log10 mean power in PUNCH_BAND
  energy: PerBand;   // log10 mean power per band
  rms: Float32Array;
  centroid: Float32Array; // Hz
}

export const onsetTime = (spec: Spectrum, frame: number) => (frame * HOP + ONSET_DELAY_SAMPLES) / spec.sampleRate;

function binRange(f0: number, f1: number, sr: number): [number, number] {
  return [Math.max(1, Math.ceil((f0 * FRAME) / sr)), Math.min(FRAME / 2, Math.floor((f1 * FRAME) / sr))];
}

export function computeSpectrum(samples: Float32Array, sampleRate: number, onProgress?: (fraction: number) => void): Spectrum {
  const frames = Math.max(0, Math.floor((samples.length - FRAME) / HOP) + 1);
  const mk = () => new Float32Array(frames);
  const flux: PerBand = { low: mk(), mid: mk(), high: mk() };
  const energy: PerBand = { low: mk(), mid: mk(), high: mk() };
  const rms = mk(), centroid = mk(), lowLinFlux = mk(), punchEnergy = mk();

  const win = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const names = ['low', 'mid', 'high'] as const;
  const punch = binRange(...PUNCH_BAND, sampleRate);
  const ranges = { low: binRange(...BANDS.low, sampleRate), mid: binRange(...BANDS.mid, sampleRate), high: binRange(...BANDS.high, sampleRate) };

  const bins = FRAME / 2 + 1;
  const re = new Float32Array(FRAME), im = new Float32Array(FRAME);
  const mag = new Float32Array(bins), logMag = new Float32Array(bins), prev = new Float32Array(bins), prevMag = new Float32Array(bins);
  const binHz = sampleRate / FRAME;

  for (let f = 0; f < frames; f++) {
    const base = f * HOP;
    let sq = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = samples[base + i];
      sq += s * s;
      re[i] = s * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let magSum = 0, weighted = 0;
    for (let k = 0; k < bins; k++) {
      const m = Math.hypot(re[k], im[k]);
      mag[k] = m;
      logMag[k] = Math.log1p(m * GAMMA);
      magSum += m;
      weighted += m * k;
    }
    rms[f] = Math.sqrt(sq / FRAME);
    centroid[f] = magSum > 1e-9 ? (weighted / magSum) * binHz : 0;
    for (const name of names) {
      const [k0, k1] = ranges[name];
      const n = Math.max(1, k1 - k0 + 1);
      let fl = 0, en = 0;
      for (let k = k0; k <= k1; k++) {
        const d = logMag[k] - prev[k];
        if (d > 0) fl += d;
        en += mag[k] * mag[k];
      }
      flux[name][f] = f === 0 ? 0 : fl / n;
      energy[name][f] = Math.log10(1e-10 + en / n);
    }
    {
      const [k0, k1] = ranges.low;
      let lf = 0;
      for (let k = k0; k <= k1; k++) { const d = mag[k] - prevMag[k]; if (d > 0) lf += d; }
      lowLinFlux[f] = f === 0 ? 0 : lf / Math.max(1, k1 - k0 + 1);
      let pe = 0;
      for (let k = punch[0]; k <= punch[1]; k++) pe += mag[k] * mag[k];
      punchEnergy[f] = Math.log10(1e-10 + pe / Math.max(1, punch[1] - punch[0] + 1));
    }
    prev.set(logMag);
    prevMag.set(mag);
    if (onProgress && f % 512 === 0) onProgress(f / frames);
  }
  onProgress?.(1);
  return { sampleRate, frameRate: sampleRate / HOP, frames, flux, lowLinFlux, punchEnergy, energy, rms, centroid };
}
