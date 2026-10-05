export interface LoopLayer { time: number; alpha: number; slot: 0 | 1 }

/** Cycle j starts at j*(length-fade) and the next cycle fades in over the last `fade` seconds of the previous one. */
export function loopLayers(t: number, length: number, fade: number): LoopLayer[] {
  if (length <= 0) return [{ time: 0, alpha: 1, slot: 0 }];
  if (fade <= 0 || length <= fade * 2) return [{ time: ((t % length) + length) % length, alpha: 1, slot: 0 }];
  const period = length - fade;
  const j = Math.floor(t / period);
  const local = t - j * period;
  const slot = (((j % 2) + 2) % 2) as 0 | 1;
  if (j !== 0 && local < fade) {
    return [
      { time: local + period, alpha: 1, slot: ((((j - 1) % 2) + 2) % 2) as 0 | 1 },
      { time: local, alpha: local / fade, slot },
    ];
  }
  return [{ time: local, alpha: 1, slot }];
}
