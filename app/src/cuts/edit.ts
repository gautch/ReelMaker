import type { Cuts } from '../model/types';

export const patchCuts = (c: Cuts, patch: Partial<Cuts>): Cuts => ({ ...c, ...patch });
export const togglePool = (c: Cuts, id: string): Cuts => ({ ...c, pool: c.pool.includes(id) ? c.pool.filter((x) => x !== id) : [...c.pool, id] });
export const reshuffle = (c: Cuts): Cuts => ({ ...c, seed: c.seed + 1 });
export const pruneFromPool = (c: Cuts, id: string): Cuts => ({ ...c, pool: c.pool.filter((x) => x !== id) });
