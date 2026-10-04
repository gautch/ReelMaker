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
