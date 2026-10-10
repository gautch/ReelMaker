import type { MediaItem } from '../../media/mediaTypes';
import type { Dials, Project, Ratio } from '../../model/types';

export function parseTags(input: string): string[] {
  return Array.from(new Set(input.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)));
}
export function filterByTag(items: MediaItem[], tag: string | null): MediaItem[] {
  return tag ? items.filter((i) => i.tags.includes(tag)) : items;
}
export function isOverridden(project: Project, ratio: Ratio, key: keyof Dials | 'focus'): boolean {
  return project.overrides[ratio]?.[key] !== undefined;
}

export const TEXT_COLOUR_LABEL = 'Changed text colour';

/** Hex colours compared without case (the colour input reports lower case). */
export function sameColor(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** The project with this text colour; the same object when it is already that colour (so nothing is recorded). */
export function withTextColor(p: Project, color: string): Project {
  return sameColor(p.textColor, color) ? p : { ...p, textColor: color };
}
