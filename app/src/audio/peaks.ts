import type { WaveRange } from '../model/types';

export interface Peaks { data: Float32Array; perSecond: number }

export function computePeaks(channels: Float32Array[], sampleRate: number, perSecond = 100): Peaks {
  const length = channels[0]?.length ?? 0;
  const win = Math.max(1, Math.floor(sampleRate / perSecond));
  const count = Math.ceil(length / win);
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const end = Math.min(length, (i + 1) * win);
    let max = 0;
    for (const ch of channels) {
      for (let s = i * win; s < end; s++) {
        const v = Math.abs(ch[s]);
        if (v > max) max = v;
      }
    }
    data[i] = max;
  }
  return { data, perSecond: sampleRate / win };
}

export function clipPeaks(peaks: Peaks, startSec: number, durSec: number, columns: number): Float32Array {
  const out = new Float32Array(columns);
  const first = startSec * peaks.perSecond;
  const span = (durSec * peaks.perSecond) / columns;
  for (let c = 0; c < columns; c++) {
    const a = Math.floor(first + c * span);
    const b = Math.max(a + 1, Math.floor(first + (c + 1) * span));
    let max = 0;
    for (let i = a; i < b && i < peaks.data.length; i++) if (peaks.data[i] > max) max = peaks.data[i];
    out[c] = max;
  }
  return out;
}

export const WAVE_FLOOR = 0.25;
export const DEFAULT_WAVE_RANGE: WaveRange = { rest: WAVE_FLOOR, peak: 1 };

/**
 * Per-column loudness for the video waveform. Uses the mean of the peak values in each column (a loudness
 * envelope) instead of the maximum, which sits near full scale for any mastered track, then stretches the
 * clip's own range so the quietest parts rest at range.rest and the loudest reach range.peak.
 */
export function waveformLevels(peaks: Peaks, startSec: number, durSec: number, columns: number, range: WaveRange = DEFAULT_WAVE_RANGE): Float32Array {
  const raw = new Float32Array(columns);
  const first = startSec * peaks.perSecond;
  const span = (durSec * peaks.perSecond) / columns;
  for (let c = 0; c < columns; c++) {
    const a = Math.floor(first + c * span);
    const b = Math.max(a + 1, Math.floor(first + (c + 1) * span));
    let sum = 0, n = 0;
    for (let i = a; i < b && i < peaks.data.length; i++) { sum += peaks.data[i]; n++; }
    raw[c] = n ? sum / n : 0;
  }
  const sorted = Float32Array.from(raw).sort();
  const at = (q: number) => sorted[Math.min(columns - 1, Math.max(0, Math.round(q * (columns - 1))))];
  const lo = at(0.05), hi = at(0.98);
  const out = new Float32Array(columns);
  if (hi - lo < 1e-4) { out.fill(hi > 0.02 ? Math.max(range.rest, range.peak * 0.6) : range.rest); return out; }
  for (let c = 0; c < columns; c++) {
    const v = Math.min(1, Math.max(0, (raw[c] - lo) / (hi - lo)));
    out[c] = range.rest + (range.peak - range.rest) * v;
  }
  return out;
}
