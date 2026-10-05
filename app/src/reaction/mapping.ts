import type { Mapping } from '../model/types';

const DT = 1 / 60;

export function shape(m: Mapping, raw: number): number {
  let v = Math.min(1, Math.max(0, raw));
  if (m.invert) v = 1 - v;
  const th = Math.min(m.threshold, 0.99);
  v = Math.max(0, (v - th) / (1 - th));
  const c = m.curve === 'ease' ? v * v * (3 - 2 * v) : m.curve === 'exp' ? v * v : v;
  return c * m.amount;
}

export function mappingValue(m: Mapping, sample: (t: number) => number, t: number): number {
  const tau = Math.max(m.attack, m.release);
  if (tau <= 0) return shape(m, sample(t));
  const n = Math.ceil(Math.min(1.5, 5 * tau) / DT);
  let y = shape(m, sample(t - n * DT));
  for (let k = n - 1; k >= 0; k--) {
    const x = shape(m, sample(t - k * DT));
    const tc = x > y ? m.attack : m.release;
    y = tc <= 0 ? x : y + (x - y) * (1 - Math.exp(-DT / tc));
  }
  return y;
}
