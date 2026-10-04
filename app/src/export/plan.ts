import { buildFileName } from '../model/format';
import type { Project, Ratio } from '../model/types';

export function defaultFileNames(project: Project, ratios: Ratio[]): Record<Ratio, string> {
  const out = {} as Record<Ratio, string>;
  for (const r of ratios) out[r] = buildFileName(project.text.title, r, project.clip.length);
  return out;
}

export const overallFraction = (ratioIndex: number, ratioCount: number, fraction: number) => (ratioIndex + fraction) / ratioCount;

export function estimateRemainingSec(elapsedMs: number, overall: number): number | null {
  if (overall < 0.02) return null;
  return (elapsedMs / overall - elapsedMs) / 1000;
}

export function sanitizeFileNames(names: Partial<Record<Ratio, string>>, ratios: Ratio[], defaults: Record<Ratio, string>): Record<Ratio, string> {
  const out = {} as Record<Ratio, string>;
  const used = new Set<string>();
  for (const r of ratios) {
    let n = (names[r] ?? '').trim().replace(/[\\/:*?"<>|]/g, '').trim();
    if (!n) n = defaults[r];
    if (!/\.mp4$/i.test(n)) n += '.mp4';
    if (used.has(n.toLowerCase())) n = n.replace(/(\.mp4)$/i, `_${r.replace(':', 'x')}$1`);
    used.add(n.toLowerCase());
    out[r] = n;
  }
  return out;
}
