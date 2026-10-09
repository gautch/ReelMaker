import { waveformLevels } from '../audio/peaks';
import { peaksForWaveform } from '../audio/waveSource';
import { frameState } from '../engine/frameState';
import { createPlanner } from '../cuts/plan';
import { backgroundAt } from '../cuts/schedule';
import { createClockPlanner } from '../direction/clock';
import { getTypeface, loadTypeface } from '../layouts/typefaces';
import type { MediaItem } from '../media/mediaTypes';
import { clearExportCache, exportLayers, resetPreviewHold } from '../media/sources';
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
      try {
        await encodeClip({
          width, height, fps: req.fps, durationSec: dur,
          audio: { buffer: audio.buffer, startSec: clipStart, fadeOutSec: req.fadeOutSec },
          target: { kind: 'stream', stream: counted },
          signal: req.signal,
          onProgress: (fraction, frame, total) => req.onProgress({ ratioIndex, ratio, fraction, frame, total, bytes: counted.bytes }),
          drawFrame: async (ctx, tSec) => {
            const fs = frameState(clipStart + tSec, project, ratio, audio.duration, analysis);
            const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs, clock);
            const item = req.media.find((m) => m.id === bg.mediaId) ?? null;
            const layers = await exportLayers(item, bg.layerTime);
            renderFrame(ctx, width, height, fs, layers, buildLayoutCommands(project, ratio, width, height, fs, columns));
          },
        });
        await stream.close();
        written.push(name);
      } catch (err) {
        await stream.abort().catch(() => undefined);
        if (!existed) await req.dir.removeEntry(name).catch(() => undefined);
        throw err;
      }
    }
    return written;
  } finally {
    clearExportCache();
    resetPreviewHold();
  }
}
