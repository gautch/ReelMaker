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
