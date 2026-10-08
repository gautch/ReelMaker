import type { MediaItem } from '../media/mediaTypes';
import type { Project, Ratio } from '../model/types';
import { STEM_IDS, type StemId } from '../model/stems';
import type { AudioState, GridMode, LaneName, StemState } from '../state/store';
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
  media: Pick<MediaItem, 'id' | 'name' | 'kind' | 'tags' | 'inPoint' | 'outPoint' | 'file' | 'sourceFps' | 'sourcePhase'>[];
  /** Loaded stems (absent or empty: none). */
  stems?: Partial<Record<StemId, Pick<StemState, 'file'>>>;
}

/** Maps store state to the serializer input: the track from `audio.file`, the stems (in stem order) and the media from each one's `file`. */
export function buildSerializeInput(state: SessionState): SerializeInput {
  const f = state.audio?.file;
  return {
    name: state.projectName,
    project: state.project,
    view: { ratio: state.ratio, grid: state.grid, mutedLanes: { ...state.mutedLanes } },
    track: f ? { name: f.name, size: f.size, type: f.type, lastModified: f.lastModified } : null,
    stems: STEM_IDS.flatMap((id) => {
      const sf = state.stems?.[id]?.file;
      return sf ? [{ id, name: sf.name, size: sf.size, type: sf.type, lastModified: sf.lastModified }] : [];
    }),
    media: state.media.map((m) => ({
      id: m.id, name: m.name, kind: m.kind, tags: m.tags, inPoint: m.inPoint, outPoint: m.outPoint,
      ...(typeof m.sourceFps === 'number' ? { sourceFps: m.sourceFps, sourcePhase: m.sourcePhase } : {}),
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
