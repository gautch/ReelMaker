export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function percentile(a: ArrayLike<number>, p: number): number {
  if (a.length === 0) return 0;
  const c = Float32Array.from(a as ArrayLike<number>).sort();
  return c[Math.min(c.length - 1, Math.max(0, Math.floor(p * (c.length - 1))))];
}

/** Linear interpolation of `a` at fractional index `x`; 0 outside the array. */
export function lerpAt(a: ArrayLike<number>, x: number): number {
  if (x < 0) return 0;
  const i = Math.floor(x);
  if (i + 1 >= a.length) return i < a.length ? a[i] : 0;
  const f = x - i;
  return a[i] * (1 - f) + a[i + 1] * f;
}
