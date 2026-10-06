export type StemId = 'drums' | 'bass' | 'vocals' | 'other';
export const STEM_IDS: readonly StemId[] = ['drums', 'bass', 'vocals', 'other'];
export const STEM_LABELS: Record<StemId, string> = { drums: 'Drums', bass: 'Bass', vocals: 'Vocals', other: 'Other' };

export type StemLength = { kind: 'match' } | { kind: 'shorter' | 'longer'; diffSec: number };

export function stemLengthStatus(mixDuration: number, stemDuration: number): StemLength {
  const diff = stemDuration - mixDuration;
  if (!Number.isFinite(diff)) return { kind: 'match' };
  if (Math.abs(diff) <= 0.1) return { kind: 'match' };
  return { kind: diff < 0 ? 'shorter' : 'longer', diffSec: Math.abs(diff) };
}

// Unpadded m:ss (the shared formatTime pads minutes).
function mss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function mssTenths(sec: number): string {
  const t = Math.max(0, Math.round(sec * 10));
  const s = Math.floor(t / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${t % 10}`;
}

export function stemLengthWarning(id: StemId, mixDuration: number, stemDuration: number): string | null {
  if (stemLengthStatus(mixDuration, stemDuration).kind === 'match') return null;
  let a = mss(stemDuration), b = mss(mixDuration);
  if (a === b) { a = mssTenths(stemDuration); b = mssTenths(mixDuration); } // a sub-second gap would read as equal
  return `${STEM_LABELS[id]} is ${a} but the mix is ${b}.`;
}
