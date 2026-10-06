import { decodeAudioFile } from '../audio/decode';
import { transport } from '../audio/transport';
import { runAnalysis, cancelAnalysis } from '../analysis/controller';
import { importFiles, type ImportOptions } from '../media/import';
import { preloadImage } from '../media/sources';
import type { MediaItem } from '../media/mediaTypes';
import { availableLengths, snapClipStart, clipDuration } from '../model/clip';
import { defaultProject, type Project } from '../model/types';
import { useStore, type AudioState } from '../state/store';

/** Fits the clip length and start to a track of `duration` seconds (a length the track cannot hold falls back to the next shorter one). */
export function fitClip(project: Project, duration: number): Project {
  const lengths = availableLengths(duration);
  const length = lengths.includes(project.clip.length) ? project.clip.length : lengths[lengths.length - 2] ?? 'full';
  const start = snapClipStart(project.clip.start, clipDuration(length, duration), duration);
  return { ...project, clip: { start, length } };
}

/**
 * Decodes a track and loads it into the transport, keeping the original file and handle.
 * Normal path (Replace audio): starts a new track in the project, follows the file name for the title,
 * fits the clip and starts analysis, exactly as the Audio panel always did. On a read failure it sets
 * the notice and rethrows.
 * `keepProject` (Open): only decodes and loads the transport; the caller passes the state to
 * `applyLoaded` and then calls `runAnalysis`.
 */
export async function ingestTrack(file: File, handle?: FileSystemFileHandle, opts: { keepProject?: boolean } = {}): Promise<AudioState> {
  const store = useStore.getState();
  try {
    transport.pause();
    const { buffer, peaks } = await decodeAudioFile(file, transport.ctx);
    transport.load(buffer);
    const state: AudioState = { fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, peaks, buffer, file, ...(handle ? { handle } : {}) };
    cancelAnalysis();
    if (opts.keepProject) return state;
    const prevName = useStore.getState().audio?.fileName;
    useStore.getState().beginNewTrack();
    store.setAudio(state);
    const titleOf = (n: string) => n.replace(/\.[^.]+$/, '');
    const title = titleOf(file.name);
    // follow the file name unless the user has typed their own title
    const autoTitles = [defaultProject.text.title, ...(prevName ? [titleOf(prevName)] : [])];
    store.updateProject((p) => {
      const fitted = fitClip(p, buffer.duration);
      return { ...fitted, text: autoTitles.includes(p.text.title) ? { ...p.text, title } : p.text };
    });
    runAnalysis(state);
    store.setNotice(null);
    return state;
  } catch (err) {
    if (!opts.keepProject) store.setNotice(`Couldn't read "${file.name}". Try a WAV, MP3, M4A or FLAC file.`, 'error');
    throw err;
  }
}

/** Imports background files (keeping ids and handles when given) and preloads the image with `preloadId`, if any. */
export async function ingestMedia(files: File[], opts: ImportOptions & { preloadId?: string | null } = {}): Promise<{ items: MediaItem[]; rejected: { name: string; reason: string }[] }> {
  const result = await importFiles(files, opts);
  const target = opts.preloadId ? result.items.find((m) => m.id === opts.preloadId) : undefined;
  if (target) preloadImage(target);
  return result;
}
