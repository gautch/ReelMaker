import { STEM_IDS, type StemId } from '../model/stems';

// A counter per stem row. A decode started for a row is only applied when its counter has not moved since,
// so a newer load, a removal, Clear stems or an opened project drops the stale result.
const gens: Record<StemId, number> = { drums: 0, bass: 0, vocals: 0, other: 0 };

export const stemGeneration = (id: StemId): number => gens[id];

/** Moves one stem's counter (or every stem's when no id is given) and returns the new value of `id`. */
export function bumpStemGeneration(id?: StemId): number {
  if (id) return ++gens[id];
  for (const k of STEM_IDS) gens[k]++;
  return 0;
}
