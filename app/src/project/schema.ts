import type { Project, Ratio } from '../model/types';
import type { GridMode, LaneName } from '../state/store';
import type { StemId } from '../model/stems';
import { validSourceGrid } from '../media/sourceFps';

export const CURRENT_VERSION = 1;

export interface FileRef { id: string; role: 'track' | 'media' | 'stem'; stem?: StemId; name: string; size: number; type: string; lastModified: number; kind?: 'image' | 'video'; tags?: string[]; inPoint?: number; outPoint?: number; sourceFps?: number; sourcePhase?: number }
export interface ViewState { ratio: Ratio; grid: GridMode; mutedLanes: Record<LaneName, boolean> }
export interface ProjectFile { app: 'mvt'; version: number; name: string; project: Project; files: FileRef[]; view: ViewState }
export interface SerializeInput {
  name: string; project: Project; view: ViewState;
  track: { name: string; size: number; type: string; lastModified: number } | null;
  /** Loaded stems, written after the track as `stem:<id>` refs. */
  stems?: { id: StemId; name: string; size: number; type: string; lastModified: number }[];
  media: { id: string; name: string; kind: 'image' | 'video'; tags: string[]; inPoint: number; outPoint: number; sourceFps?: number | null; sourcePhase?: number; file: { size: number; type: string; lastModified: number } }[];
}

export function serializeProject(input: SerializeInput): ProjectFile {
  const files: FileRef[] = [];
  if (input.track) {
    const t = input.track;
    files.push({ id: 'track', role: 'track', name: t.name, size: t.size, type: t.type, lastModified: t.lastModified });
  }
  for (const st of input.stems ?? []) {
    files.push({ id: `stem:${st.id}`, role: 'stem', stem: st.id, name: st.name, size: st.size, type: st.type, lastModified: st.lastModified });
  }
  for (const m of input.media) {
    const ref: FileRef = {
      id: m.id, role: 'media', name: m.name, size: m.file.size, type: m.file.type, lastModified: m.file.lastModified,
      kind: m.kind, tags: [...m.tags], inPoint: m.inPoint, outPoint: m.outPoint,
    };
    // Written only when measured, so files without a frame grid stay as they were.
    const grid = validSourceGrid(m.sourceFps, m.sourcePhase);
    if (grid) { ref.sourceFps = grid.fps; ref.sourcePhase = grid.phase; }
    files.push(ref);
  }
  return { app: 'mvt', version: CURRENT_VERSION, name: input.name, project: input.project, files, view: input.view };
}
