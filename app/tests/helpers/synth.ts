export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Segment { bars: number; kick?: boolean; snare?: boolean; hat?: boolean; gain?: number; silent?: boolean; bass?: boolean; bassline?: boolean }
export interface SongOptions { bpm: number; offset: number; segments: Segment[]; sampleRate?: number }

export function songFromSegments(o: SongOptions): Float32Array {
  const sr = o.sampleRate ?? 22050;
  const beatLen = 60 / o.bpm;
  const totalBars = o.segments.reduce((s, g) => s + g.bars, 0);
  const out = new Float32Array(Math.ceil((o.offset + totalBars * 4 * beatLen + 0.4) * sr));
  const rnd = mulberry32(12345);

  const add = (t0: number, len: number, fn: (tt: number, n: number) => number) => {
    const i0 = Math.round(t0 * sr);
    const n = Math.round(len * sr);
    for (let n0 = 0; n0 < n && i0 + n0 < out.length; n0++) out[i0 + n0] += fn(n0 / sr, n0);
  };
  const kick = (t: number, amp: number) => {
    let ph = 0;
    add(t, 0.15, (tt) => { ph += (2 * Math.PI * (50 + 90 * Math.exp(-tt * 40))) / sr; return amp * Math.sin(ph) * Math.exp(-tt * 22); });
  };
  const snare = (t: number, amp: number) => {
    let y = 0;
    add(t, 0.18, (tt) => {
      y += 0.25 * ((rnd() * 2 - 1) - y);
      return amp * (0.9 * y + 0.35 * Math.sin(2 * Math.PI * 250 * tt) + 0.2 * Math.sin(2 * Math.PI * 400 * tt)) * Math.exp(-tt * 28);
    });
  };
  // Sub-bass note: 25 ms linear attack then exponential decay, 0.2 s long.
  const bassNote = (t: number, hz: number, amp: number) => {
    add(t, 0.2, (tt) => {
      const env = tt < 0.025 ? tt / 0.025 : Math.exp(-(tt - 0.025) * 12);
      return amp * env * Math.sin(2 * Math.PI * hz * tt);
    });
  };
  const hat = (t: number, amp: number) => {
    let y = 0;
    add(t, 0.05, (tt) => { const x = rnd() * 2 - 1; y += 0.5 * (x - y); return amp * (x - y) * Math.exp(-tt * 90); });
  };

  let bar0 = 0;
  for (const seg of o.segments) {
    if (!seg.silent) {
      const g = seg.gain ?? 1;
      for (let k = 0; k < seg.bars * 4; k++) {
        const t = o.offset + (bar0 * 4 + k) * beatLen;
        const inBar = k % 4;
        if (seg.kick ?? true) kick(t, g * (inBar === 0 ? 1 : 0.65));
        if ((seg.snare ?? false) && (inBar === 1 || inBar === 3)) snare(t, g * 0.8);
        if (seg.hat ?? false) hat(t + beatLen / 2, g * 0.6);
        if (seg.bassline) for (let s = 0; s < 4; s++) bassNote(t + (s * beatLen) / 4, s % 2 === 0 ? 41 : 55, 0.7 * g);
      }
      if (seg.bass) {
        const i0 = Math.round((o.offset + bar0 * 4 * beatLen) * sr);
        const n = Math.round(seg.bars * 4 * beatLen * sr);
        for (let i = 0; i < n && i0 + i < out.length; i++) out[i0 + i] += 0.5 * g * Math.sin((2 * Math.PI * 55 * i) / sr);
      }
    }
    bar0 += seg.bars;
  }
  return out;
}

export interface DrumOptions { bpm: number; offset: number; seconds: number; kick?: boolean; snare?: boolean; hat?: boolean; bass?: boolean; bassline?: boolean; gaps?: [number, number][]; sampleRate?: number }

export function drumPattern(o: DrumOptions): Float32Array {
  const sr = o.sampleRate ?? 22050;
  const bars = Math.ceil((o.seconds * o.bpm) / 240);
  const full = songFromSegments({ bpm: o.bpm, offset: o.offset, sampleRate: sr, segments: [{ bars, kick: o.kick ?? true, snare: o.snare ?? false, hat: o.hat ?? false, bass: o.bass ?? false, bassline: o.bassline ?? false }] });
  const out = full.slice(0, Math.round(o.seconds * sr));
  for (const [a, b] of o.gaps ?? []) out.fill(0, Math.round(a * sr), Math.min(out.length, Math.round(b * sr)));
  return out;
}
