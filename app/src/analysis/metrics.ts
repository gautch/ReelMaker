import type { Hit } from './types';

export function matchHits(detected: Hit[], reference: Hit[], toleranceSec: number): { precision: number; recall: number; matched: number } {
  const d = [...detected].sort((a, b) => a.t - b.t);
  const r = [...reference].sort((a, b) => a.t - b.t);
  const usedRef = new Array<boolean>(r.length).fill(false);
  let matched = 0;
  let start = 0;
  for (const hit of d) {
    while (start < r.length && r[start].t < hit.t - toleranceSec) start++;
    let best = -1;
    let bestDist = Infinity;
    for (let j = start; j < r.length && r[j].t <= hit.t + toleranceSec; j++) {
      const dist = Math.abs(r[j].t - hit.t);
      if (!usedRef[j] && dist < bestDist) { best = j; bestDist = dist; }
    }
    if (best >= 0) { usedRef[best] = true; matched++; }
  }
  return {
    precision: d.length === 0 ? 1 : matched / d.length,
    recall: r.length === 0 ? 1 : matched / r.length,
    matched,
  };
}
