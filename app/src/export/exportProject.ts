import { waveformLevels } from '../audio/peaks';
import { peaksForWaveform } from '../audio/waveSource';
import { frameState } from '../engine/frameState';
import { createPlanner } from '../cuts/plan';
import { backgroundAt } from '../cuts/schedule';
import { createClockPlanner } from '../direction/clock';
import { getTypeface, loadTypeface } from '../layouts/typefaces';
import { browserDecodeEnv } from '../media/decodeEnv';
import { ExportDecodeSession, type VideoDecodeMode } from '../media/exportDecode';
import type { ClipDecode } from '../media/fastDecode';
import type { MediaItem } from '../media/mediaTypes';
import { clearExportCache, exportLayers, resetPreviewHold } from '../media/sources';
import { createLyricsLayer } from '../lyrics/layerHost';
import { clipWindow } from '../model/clip';
import { canvasSize } from '../model/ratio';
import type { Project, Ratio } from '../model/types';
import { renderFrame } from '../renderer/renderFrame';
import { buildLayoutCommands, WAVE_COLUMNS } from '../renderer/scene';
import { useStore, type AudioState } from '../state/store';
import { countingStream } from './countingStream';
import { encodeClip } from './encode';

export interface ExportRequest {
  project: Project; audio: AudioState; media: MediaItem[];
  ratios: Ratio[]; fps: 30 | 60; fadeOutSec: number;
  dir: FileSystemDirectoryHandle; fileNames: Record<Ratio, string>;
  onProgress: (p: { ratioIndex: number; ratio: Ratio; fraction: number; frame: number; total: number; bytes: number }) => void;
  signal: AbortSignal;
  /** 'seek' forces the seek path for every clip (internal switch for the check pages and timing). Default 'auto'. */
  videoDecode?: VideoDecodeMode;
  /** Called when a clip's frame source is chosen or a clip falls back to the seek path. */
  onDecodeReport?: (clips: ClipDecode[]) => void;
  /** Called when a shape's file has been written and closed (it stays even if a later shape is cancelled). */
  onFileWritten?: (name: string) => void;
}

export async function exportProject(req: ExportRequest): Promise<string[]> {
  const { project, audio } = req;
  await loadTypeface(getTypeface(project.typefaceId));
  const w = clipWindow(project, audio.duration);
  const dur = w.duration;
  const clipStart = w.start;
  const { analysis, stems } = useStore.getState(); // captured once so the whole export uses one analysis
  const columns = waveformLevels(peaksForWaveform(project.waveformSource, audio.peaks, stems), clipStart, dur, WAVE_COLUMNS, project.waveRange);
  // The cut plan is built once from the same analysis so every ratio cuts on the same frames as the preview.
  const plan = createPlanner()(project.cuts, req.media, analysis, project.tempo, clipStart, clipStart + dur, project.markers);
  // The direction clock uses the same inputs as the preview, so reversed stretches land on the same frames.
  const clock = createClockPlanner()(project.direction, analysis, project.tempo, clipStart, clipStart + dur);
  // One session for every ratio, so a clip keeps its path; closed in the finally (also on cancel and errors).
  // The fast path returns each decoder's cached frame, valid until that slot's next request: drawFrame draws it
  // (renderFrame is synchronous) before the next frame asks for another, so no copy is needed.
  const session = new ExportDecodeSession(req.videoDecode ?? 'auto', browserDecodeEnv(), req.onDecodeReport);
  const written: string[] = [];

  try {
    for (let ratioIndex = 0; ratioIndex < req.ratios.length; ratioIndex++) {
      const ratio = req.ratios[ratioIndex];
      const { width, height } = canvasSize(ratio);
      const name = req.fileNames[ratio];
      let existed = true;
      try { await req.dir.getFileHandle(name); } catch { existed = false; }
      const handle = await req.dir.getFileHandle(name, { create: true });
      const stream = await handle.createWritable();
      const counted = countingStream(stream);
      // The 3D lyric text for this ratio, at export size; it draws the same frames the preview does.
      let lyricTime = 0;
      const lyric = project.kind === 'lyrics'
        ? createLyricsLayer({ getProject: () => project, getTime: () => lyricTime, ratio, size: { width, height }, deps: { onError: (m) => useStore.getState().setNotice(m, 'error') } })
        : undefined;
      try {
        await lyric?.prepare(); // the font is loaded before the first frame, so no frame is drawn without text
        await encodeClip({
          width, height, fps: req.fps, durationSec: dur,
          audio: { buffer: audio.buffer, startSec: clipStart, fadeOutSec: req.fadeOutSec },
          target: { kind: 'stream', stream: counted },
          signal: req.signal,
          onProgress: (fraction, frame, total) => req.onProgress({ ratioIndex, ratio, fraction, frame, total, bytes: counted.bytes }),
          drawFrame: async (ctx, tSec) => {
            const fs = frameState(clipStart + tSec, project, ratio, audio.duration, analysis);
            lyricTime = fs.t;
            const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs, clock);
            const item = req.media.find((m) => m.id === bg.mediaId) ?? null;
            const layers = await exportLayers(item, bg.layerTime, session);
            renderFrame(ctx, width, height, fs, layers, buildLayoutCommands(project, ratio, width, height, fs, columns), lyric);
          },
        });
        await stream.close();
        written.push(name);
        req.onFileWritten?.(name);
      } catch (err) {
        await stream.abort().catch(() => undefined);
        if (!existed) await req.dir.removeEntry(name).catch(() => undefined);
        throw err;
      } finally {
        lyric?.dispose();
      }
    }
    return written;
  } finally {
    session.close();
    clearExportCache();
    resetPreviewHold();
  }
}
