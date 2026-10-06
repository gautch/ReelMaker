import type { MediaItem } from '../media/mediaTypes';
import type { Project, Ratio } from '../model/types';
import type { AudioState, GridMode, LaneName } from '../state/store';
import { serializeProject, type ProjectFile, type SerializeInput } from './schema';
import type { DraftPayload } from './draft';

/** The slice of the store that saving and drafting read. */
export interface SessionState {
  projectName: string;
  project: Project;
  ratio: Ratio;
  grid: GridMode;
  mutedLanes: Record<LaneName, boolean>;
  audio: Pick<AudioState, 'file'> | null;
  media: Pick<MediaItem, 'id' | 'name' | 'kind' | 'tags' | 'inPoint' | 'outPoint' | 'file'>[];
}

/** Maps store state to the serializer input: the track from `audio.file`, the media from each item's `file`. */
export function buildSerializeInput(state: SessionState): SerializeInput {
  const f = state.audio?.file;
  return {
    name: state.projectName,
    project: state.project,
    view: { ratio: state.ratio, grid: state.grid, mutedLanes: { ...state.mutedLanes } },
    track: f ? { name: f.name, size: f.size, type: f.type, lastModified: f.lastModified } : null,
    media: state.media.map((m) => ({
      id: m.id, name: m.name, kind: m.kind, tags: m.tags, inPoint: m.inPoint, outPoint: m.outPoint,
      file: { size: m.file.size, type: m.file.type, lastModified: m.file.lastModified },
    })),
  };
}

export function buildProjectFile(state: SessionState): ProjectFile {
  return serializeProject(buildSerializeInput(state));
}

/** The session draft written to browser storage: the same document a save would write, plus a timestamp. */
export function buildDraftPayload(state: SessionState, now: () => number = Date.now): DraftPayload {
  return { savedAt: now(), name: state.projectName, file: buildProjectFile(state) };
}
