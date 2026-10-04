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
