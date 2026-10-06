export type StemId = 'drums' | 'bass' | 'vocals' | 'other';
export const STEM_IDS: readonly StemId[] = ['drums', 'bass', 'vocals', 'other'];
export const STEM_LABELS: Record<StemId, string> = { drums: 'Drums', bass: 'Bass', vocals: 'Vocals', other: 'Other' };

export type StemLength = { kind: 'match' } | { kind: 'shorter' | 'longer'; diffSec: number };

export function stemLengthStatus(mixDuration: number, stemDuration: number): StemLength {
  const diff = stemDuration - mixDuration;
  if (Math.abs(diff) <= 0.1) return { kind: 'match' };
  return { kind: diff < 0 ? 'shorter' : 'longer', diffSec: Math.abs(diff) };
}

// Unpadded m:ss (the shared formatTime pads minutes).
function mss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function stemLengthWarning(id: StemId, mixDuration: number, stemDuration: number): string | null {
  if (stemLengthStatus(mixDuration, stemDuration).kind === 'match') return null;
  return `${STEM_LABELS[id]} is ${mss(stemDuration)} but the mix is ${mss(mixDuration)}.`;
}
