import { useEffect, useRef } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { waveformLevels, type Peaks } from '../../audio/peaks';
import { peaksForWaveform } from '../../audio/waveSource';
import { frameState } from '../../engine/frameState';
import { getTypeface, loadTypeface } from '../../layouts/typefaces';
import { panFocus } from '../../media/crop';
import { prefetchBackground, previewLayers } from '../../media/sources';
import { createPlanner } from '../../cuts/plan';
import { backgroundAt, upcomingBackground } from '../../cuts/schedule';
import { createClockPlanner, directionAt } from '../../direction/clock';
import { createLyricsLayer, type LyricsLayer } from '../../lyrics/layerHost';
import { previewSize } from '../../model/ratio';
import type { Ratio } from '../../model/types';
import { resolveDials } from '../../model/resolve';
import { renderFrame } from '../../renderer/renderFrame';
import { buildLayoutCommands, WAVE_COLUMNS } from '../../renderer/scene';
import { useStore } from '../../state/store';
import { newGestureKey } from '../../state/history';

const PLACEHOLDER_DURATION = 30;
const PREFETCH_LOOKAHEAD = 0.5;

export function Preview() {
  const ref = useRef<HTMLCanvasElement>(null);
  const ratio = useStore((s) => s.ratio);
  const typefaceId = useStore((s) => s.project.typefaceId);
  const { width, height } = previewSize(ratio);

  useEffect(() => { void loadTypeface(getTypeface(typefaceId)); }, [typefaceId]);

  useEffect(() => {
    let raf = 0;
    const planner = createPlanner();
    const clockPlanner = createClockPlanner();
    // The 3D lyric text: one layer for the ratio on screen, created when a Lyrics project first draws and disposed when it stops or the ratio changes.
    let lyric: { ratio: Ratio; layer: LyricsLayer } | null = null;
    let lyricTime = 0;
    const lyricLayerFor = (r: Ratio): LyricsLayer => {
      if (lyric && lyric.ratio !== r) { lyric.layer.dispose(); lyric = null; }
      if (!lyric) {
        lyric = {
          ratio: r,
          layer: createLyricsLayer({
            getProject: () => useStore.getState().project, getTime: () => lyricTime, ratio: r, size: previewSize(r),
            deps: { onError: (m) => useStore.getState().setNotice(m, 'error') },
          }),
        };
      }
      return lyric.layer;
    };
    let cache: { source: string; peaks: Peaks; clipStart: number; clipDur: number; rest: number; peak: number; cols: Float32Array } | null = null;
    const loop = () => {
      try {
        const { project, audio, media, ratio: r, exporting, analysis, stems } = useStore.getState();
        const canvas = ref.current;
        if (canvas && !exporting) {
          const size = previewSize(r);
          const duration = audio?.duration ?? PLACEHOLDER_DURATION;
          const t = audio ? transport.tick() : 0;
          const fs = frameState(t, project, r, duration, analysis);
          let cols: Float32Array;
          if (audio) {
            // keyed on the chosen source and the chosen peaks object, so switching source or replacing a stem refreshes
            const peaks = peaksForWaveform(project.waveformSource, audio.peaks, stems);
            if (!cache || cache.source !== project.waveformSource || cache.peaks !== peaks || cache.clipStart !== fs.clipStart || cache.clipDur !== fs.clipDur || cache.rest !== project.waveRange.rest || cache.peak !== project.waveRange.peak) {
              cache = { source: project.waveformSource, peaks, clipStart: fs.clipStart, clipDur: fs.clipDur, rest: project.waveRange.rest, peak: project.waveRange.peak, cols: waveformLevels(peaks, fs.clipStart, fs.clipDur, WAVE_COLUMNS, project.waveRange) };
            }
            cols = cache.cols;
          } else {
            cols = Float32Array.from({ length: WAVE_COLUMNS }, (_, k) => 0.2 + 0.6 * Math.abs(Math.sin(k / 7)));
          }
          const plan = planner(project.cuts, media, analysis, project.tempo, fs.clipStart, fs.clipStart + fs.clipDur, project.markers);
          const clock = clockPlanner(project.direction, analysis, project.tempo, fs.clipStart, fs.clipStart + fs.clipDur);
          const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs, clock);
          const item = media.find((m) => m.id === bg.mediaId) ?? null;
          // Reversed stretches are drawn by seeking a paused element every frame (browsers cannot play backwards smoothly).
          const reverse = clock ? directionAt(clock, fs.t) < 0 : false;
          const layers = previewLayers(item, bg.layerTime, transport.isPlaying && !reverse);
          const up = upcomingBackground(plan, project.cuts.playback, fs, PREFETCH_LOOKAHEAD, clock);
          const upItem = up ? media.find((m) => m.id === up.mediaId) : undefined;
          if (up && upItem && up.mediaId !== bg.mediaId) prefetchBackground(upItem, up.layerTime);
          const cmds = buildLayoutCommands(project, r, size.width, size.height, fs, cols);
          let lyricLayer: LyricsLayer | undefined;
          if (project.kind === 'lyrics') { lyricTime = fs.t; lyricLayer = lyricLayerFor(r); }
          else if (lyric) { lyric.layer.dispose(); lyric = null; }
          renderFrame(canvas.getContext('2d')!, size.width, size.height, fs, layers, cmds, lyricLayer);
        }
      } catch (err) {
        console.error(err);
      } finally {
        raf = requestAnimationFrame(loop);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); lyric?.layer.dispose(); lyric = null; };
  }, []);

  const drag = useRef<{ x: number; y: number; focus: { x: number; y: number }; key: string } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { project, media, ratio: r } = useStore.getState();
    if (!media.some((m) => m.id === project.background.mediaId)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, focus: resolveDials(project, r).focus, key: newGestureKey() };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const { project, media, ratio: r, setOverride } = useStore.getState();
    const item = media.find((m) => m.id === project.background.mediaId);
    if (!item) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const size = previewSize(r);
    setOverride(r, { focus: panFocus(drag.current.focus, (e.clientX - drag.current.x) / rect.width, (e.clientY - drag.current.y) / rect.height, item.width, item.height, size.width, size.height) }, { key: drag.current.key, label: 'Moved focus' });
  };

  return (
    <div className="stage">
      <canvas ref={ref} width={width} height={height} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} aria-label="Video preview" />
    </div>
  );
}
