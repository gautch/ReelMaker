import { useEffect, useMemo, useRef, useState } from 'react';
import './timeline.css';
import { transport } from '../../audio/transport';
import { clipPeaks, type Peaks } from '../../audio/peaks';
import { barIndexAt, barLength } from '../../analysis/tempoMath';
import type { DrumLane } from '../../analysis/types';
import { clipWindow, snapClipStart, snapStartToBars } from '../../model/clip';
import { formatTime } from '../../model/format';
import { useStore, type GridMode } from '../../state/store';
import { newGestureKey } from '../../state/history';
import { cutTimes } from '../../cuts/schedule';
import { flipTimes, reverseSpans } from '../../direction/clock';
import { LaneCanvas } from './LaneCanvas';
import { IntensityTrack } from './IntensityTrack';
import { LyricsLane } from './LyricsTrack';
import { MarkersLane } from './MarkersLane';
import { gridLines, sectionColorVar, sectionRects, stemLanes, visibleCutTicks, visibleSpans, visibleTicks } from './lanes';
import { laneMetrics, markersVisible } from './timelineFit';
import { centerOn, fitViewport, niceStep, panViewport, timeToX, xToTime, zoomViewport, type Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RULER_H = 22;
const LANES: { name: DrumLane; label: string; color: string }[] = [
  { name: 'kick', label: 'KICK', color: '--viz-lane-kick' },
  { name: 'snare', label: 'SNARE', color: '--viz-lane-snare' },
  { name: 'hat', label: 'HATS', color: '--viz-lane-hat' },
];

export function Timeline() {
  const audio = useStore((s) => s.audio);
  const setTab = useStore((s) => s.setTab);
  const clip = useStore((s) => s.project.clip);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const grid = useStore((s) => s.grid);
  const setGrid = useStore((s) => s.setGrid);
  const muted = useStore((s) => s.mutedLanes);
  const toggleLane = useStore((s) => s.toggleLane);
  const updateProject = useStore((s) => s.updateProject);
  const cuts = useStore((s) => s.project.cuts);
  const markers = useStore((s) => s.project.markers);
  const kind = useStore((s) => s.project.kind);
  const direction = useStore((s) => s.project.direction);
  const hasVideo = useStore((s) => s.media.some((m) => m.kind === 'video'));
  const showFlips = direction.enabled && hasVideo;
  const stems = useStore((s) => s.stems);
  const showStemLanes = useStore((s) => s.showStemLanes);
  const setShowStemLanes = useStore((s) => s.setShowStemLanes);
  const markersSetting = useStore((s) => s.showMarkers);
  const setShowMarkers = useStore((s) => s.setShowMarkers);
  const stemRows = useMemo(() => stemLanes(stems), [stems]);
  const area = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLDivElement>(null);
  const miniCanvas = useRef<HTMLCanvasElement>(null);
  const clipEl = useRef<HTMLDivElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const viewEl = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(96);
  const [vp, setVp] = useState<Viewport>({ start: 0, span: 30 });
  const [viewH, setViewH] = useState(() => window.innerHeight);
  const markersOn = markersVisible(markersSetting, kind);
  const lm = laneMetrics(viewH, kind === 'lyrics', markersOn);
  const total = audio?.duration ?? 0;
  const zoomed = total > 0 && vp.span < total - 0.01;

  useEffect(() => { if (audio) setVp(fitViewport(audio.duration)); }, [audio]);

  // lane sizes follow the window height (timelineFit.ts)
  useEffect(() => {
    const ro = new ResizeObserver(() => setViewH(window.innerHeight));
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([e]) => { setWidth(Math.max(100, Math.floor(e.contentRect.width))); setHeight(Math.max(60, Math.floor(e.contentRect.height))); });
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [audio]);

  // waveform, ruler and grid lines
  useEffect(() => {
    const canvas = wave.current;
    if (!canvas || !audio) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const cols = clipPeaks(audio.peaks, vp.start, vp.span, width);
    const w = clipWindow({ clip, tempo }, audio.duration);
    const on = cssVar('--viz-wave'), off = cssVar('--viz-wave-dim');
    const mid = RULER_H + (height - RULER_H) / 2, maxH = height - RULER_H - 4;
    for (let x = 0; x < width; x++) {
      const t = xToTime(x, vp, width);
      ctx.fillStyle = t >= w.start && t <= w.start + w.duration ? on : off;
      const h = Math.max(1, cols[x] * maxH);
      ctx.fillRect(x, mid - h / 2, 1, h);
    }
    if (tempo) {
      for (const g of gridLines(tempo, vp, width, grid)) {
        ctx.strokeStyle = cssVar(g.bar ? '--viz-grid-bar' : '--viz-grid-beat');
        ctx.beginPath(); ctx.moveTo(Math.round(g.x) + 0.5, RULER_H); ctx.lineTo(Math.round(g.x) + 0.5, height); ctx.stroke();
      }
    }
    const step = niceStep(vp.span, width);
    ctx.fillStyle = cssVar('--color-grey-400');
    ctx.strokeStyle = cssVar('--viz-grid-bar');
    ctx.font = `14px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    for (let t = Math.ceil(vp.start / step) * step; t <= vp.start + vp.span; t += step) {
      const x = Math.round(timeToX(t, vp, width)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, RULER_H); ctx.stroke();
      ctx.fillText(formatTime(t), x + 4, 2);
    }
  }, [audio, vp, width, height, clip, tempo, grid]);

  // minimap waveform
  useEffect(() => {
    const canvas = miniCanvas.current;
    if (!canvas || !audio || !zoomed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w; canvas.height = h;
    const cols = clipPeaks(audio.peaks, 0, audio.duration, w);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = cssVar('--viz-wave');
    for (let x = 0; x < w; x++) { const bh = Math.max(1, cols[x] * (h - 4)); ctx.fillRect(x, (h - bh) / 2, 1, bh); }
  }, [audio, zoomed, width]);

  // overlays follow the transport without re-rendering React
  useEffect(() => {
    if (!audio) return;
    let raf = 0;
    // Follow the playhead only when it leaves the view because time advanced. This effect
    // re-runs when vp changes, so wasInside is re-initialised after a manual pan/zoom and a
    // pan that puts the playhead out of view does not snap back.
    const isInside = (t: number) => t >= vp.start && t <= vp.start + vp.span;
    let wasInside = isInside(transport.time());
    const loop = () => {
      const t = transport.time();
      const inside = isInside(t);
      const { project } = useStore.getState();
      const w = clipWindow(project, audio.duration);
      if (headEl.current) headEl.current.style.left = `${timeToX(t, vp, width)}px`;
      if (clipEl.current) {
        const x0 = timeToX(w.start, vp, width), x1 = timeToX(w.start + w.duration, vp, width);
        clipEl.current.style.left = `${x0}px`; clipEl.current.style.width = `${Math.max(0, x1 - x0)}px`;
      }
      if (viewEl.current && mini.current) {
        const mw = mini.current.clientWidth;
        viewEl.current.style.left = `${(vp.start / total) * mw}px`; viewEl.current.style.width = `${(vp.span / total) * mw}px`;
      }
      if (transport.isPlaying && zoomed && wasInside && !inside) setVp((v) => centerOn(v, t, total));
      wasInside = inside;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio, vp, width, total, zoomed]);

  // wheel: ctrl/cmd zooms at the pointer, plain wheel pans
  useEffect(() => {
    const el = area.current;
    if (!el || !audio) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) setVp((v) => zoomViewport(v, e.deltaY > 0 ? 1.25 : 0.8, xToTime(e.clientX - r.left, v, width), total));
      else setVp((v) => panViewport(v, ((e.deltaX || e.deltaY) / width) * v.span, total));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [audio, width, total]);

  // keyboard: Space play/pause, Left/Right nudge
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, button, [role="slider"]')) return;
      if (useStore.getState().exporting) return;
      if (e.code === 'Space') { e.preventDefault(); if (!useStore.getState().audio) return; if (transport.isPlaying) transport.pause(); else void transport.play(); }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        const step = (e.shiftKey ? 5 : 0.5) * (e.code === 'ArrowLeft' ? -1 : 1);
        transport.seek(Math.min(total, Math.max(0, transport.time() + step)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const scrub = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    transport.seek(Math.min(total, Math.max(0, xToTime(e.clientX - r.left, vp, width))));
  };

  // buttons zoom around the playhead when it is in view, else around the view centre
  const zoomAnchor = (v: Viewport) => { const t = transport.time(); return t >= v.start && t <= v.start + v.span ? t : v.start + v.span / 2; };
  const gripDrag = useRef<{ x: number; start: number } | null>(null);
  const gripKey = useRef('');
  const win = audio ? clipWindow({ clip, tempo }, audio.duration) : { start: 0, duration: 0 };

  // shown whenever cuts are on, even before two clips are in the pool, so the trigger and gap can be judged first
  const cutMoments = cuts.enabled ? cutTimes(cuts, analysis, tempo, win.start, win.start + win.duration, markers) : null;

  // plain call like cutMoments: needs no video or pool
  const flips = showFlips ? flipTimes(direction, analysis, tempo, win.start, win.start + win.duration) : null;

  if (!audio) {
    return (
      <div className="tl-empty">
        <div className="empty">
          <h3>No audio loaded</h3>
          <p>Load your final mix to see the waveform and choose a clip.</p>
          <button className="btn" onClick={() => setTab('audio')}>Load audio</button>
        </div>
      </div>
    );
  }

  const gripLabel = tempo && clip.length !== 'full'
    ? `CLIP bar ${barIndexAt(tempo, win.start)} \u2192 ${barIndexAt(tempo, win.start) + Math.round(win.duration / barLength(tempo.bpm))}`
    : `CLIP ${formatTime(win.start)}`;
  const totalBars = tempo ? Math.max(0, Math.floor((total - tempo.offset) / barLength(tempo.bpm))) : 0;

  const drawSections = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!analysis) return;
    for (const r of sectionRects(analysis.sections, tempo, audio.duration, vp, w)) {
      ctx.fillStyle = cssVar(sectionColorVar(r.label));
      ctx.fillRect(r.x, 0, r.w, h);
      ctx.fillStyle = cssVar('--color-black');
      ctx.fillRect(Math.max(0, Math.min(w - 2, r.x + r.w - 2)), 0, 2, h);
      if (r.w > 44) {
        ctx.save();
        ctx.beginPath(); ctx.rect(r.x, 0, r.w - 2, h); ctx.clip();
        ctx.font = `700 14px ${cssVar('--font-display')}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(r.label.toUpperCase(), r.x + 6, h / 2);
        ctx.restore();
      }
    }
  };
  const drawTicks = (lane: DrumLane, color: string) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!analysis || muted[lane]) return;
    ctx.fillStyle = cssVar(color);
    for (const tick of visibleTicks(analysis.hits[lane], vp, w)) {
      ctx.globalAlpha = 0.4 + 0.6 * tick.strength;
      ctx.fillRect(tick.x - 1, 6, 2, h - 12);
    }
    ctx.globalAlpha = 1;
  };
  const drawCuts = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!cutMoments) return;
    ctx.fillStyle = cssVar('--viz-clip-edge');
    for (const x of visibleCutTicks(cutMoments, vp, w)) ctx.fillRect(x - 1, 6, 2, h - 12);
  };
  const drawFlips = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!flips) return;
    ctx.fillStyle = cssVar('--viz-clip-edge');
    ctx.globalAlpha = 0.2;
    for (const s of visibleSpans(reverseSpans(flips, win.start + win.duration), vp, w)) ctx.fillRect(s.x, 0, s.w, h);
    ctx.globalAlpha = 1;
    for (const x of visibleCutTicks(flips, vp, w)) ctx.fillRect(x - 1, 6, 2, h - 12);
  };
  // read-only stem waveform, drawn like the MIX lane from that stem's own peaks
  const drawStem = (peaks: Peaks) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const cols = clipPeaks(peaks, vp.start, vp.span, w);
    const on = cssVar('--viz-wave'), off = cssVar('--viz-wave-dim');
    const mid = h / 2, maxH = h - 4;
    for (let x = 0; x < w; x++) {
      const t = xToTime(x, vp, w);
      ctx.fillStyle = t >= win.start && t <= win.start + win.duration ? on : off;
      const bh = Math.max(1, cols[x] * maxH);
      ctx.fillRect(x, mid - bh / 2, 1, bh);
    }
  };
  const GRID_MODES: { id: GridMode; label: string }[] = [{ id: 'none', label: 'None' }, { id: 'bars', label: 'Bars' }, { id: 'beats', label: 'Beats' }];

  return (
    <div className="tl" style={{ '--tl-wave-h': `${lm.wave}px`, '--tl-lane-h': `${lm.lane}px`, '--tl-stem-h': `${lm.stem}px`, '--tl-gap': `${lm.gap}px`, '--tl-pad': `${lm.pad}px` } as React.CSSProperties}>
      <div className="tl-head">
        <span>MIX</span>
        {tempo && (
          <>
            <span>GRID</span>
            <div className="seg" role="group" aria-label="Grid">
              {GRID_MODES.map((m) => <button key={m.id} aria-pressed={grid === m.id} onClick={() => setGrid(m.id)}>{m.label}</button>)}
            </div>
            <span>{tempo.bpm} BPM{' \u00b7 '}4/4{' \u00b7 '}{totalBars} bars</span>
          </>
        )}
        <button className="chip" aria-pressed={markersOn} title="Show or hide the Markers rows (markers keep working while hidden)" onClick={(e) => { setShowMarkers(!markersOn); e.currentTarget.blur(); }}>Markers</button>
        {stemRows.length > 0 && (
          <button className="chip" aria-pressed={showStemLanes} onClick={(e) => { setShowStemLanes(!showStemLanes); e.currentTarget.blur(); }}>Stems</button>
        )}
        <span className="hint">Click or drag to scrub{' \u00b7 '}Ctrl + wheel to zoom{' \u00b7 '}Space to play</span>
        <button className="btn ghost grow" onClick={(e) => { setVp((v) => zoomViewport(v, 0.5, zoomAnchor(v), total)); e.currentTarget.blur(); }}>Zoom in</button>
        <button className="btn ghost" onClick={(e) => { setVp((v) => zoomViewport(v, 2, zoomAnchor(v), total)); e.currentTarget.blur(); }}>Zoom out</button>
        <button className="btn ghost" onClick={(e) => { setVp(fitViewport(total)); e.currentTarget.blur(); }}>Fit</button>
      </div>
      <div className="tl-body">
        <div className="tl-rows">
          <div className="tl-lab">MIX</div>
          <div
            ref={area} className="tl-area"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId) && !gripDrag.current) scrub(e); }}
          >
            <canvas ref={wave} />
          </div>

          {showStemLanes && stemRows.length > 0 && (
            <div className="tl-lane-row" style={{ display: 'contents' }}>
              <div className="tl-group">STEMS</div>
              {stemRows.map((l) => (
                <div className="tl-lane-row" key={l.id} style={{ display: 'contents' }}>
                  <div className="tl-lab">{l.label}</div>
                  <div className="tl-lane tl-lane-stem"><LaneCanvas width={width} height={lm.stem} draw={drawStem(l.peaks)} deps={[l.peaks, vp, win.start, win.duration]} /></div>
                </div>
              ))}
            </div>
          )}

          <div className="tl-lab">SECTIONS</div>
          <div className="tl-lane"><LaneCanvas width={width} height={lm.lane} draw={drawSections} deps={[analysis, tempo, vp, audio]} /></div>

          {cuts.enabled && (
            <div className="tl-lane-row" style={{ display: 'contents' }}>
              <div className="tl-lab">CUTS</div>
              <div className="tl-lane"><LaneCanvas width={width} height={lm.lane} draw={drawCuts} deps={[cuts, markers, analysis, tempo, win.start, win.duration, vp]} /></div>
            </div>
          )}

          {showFlips && (
            <div className="tl-lane-row" style={{ display: 'contents' }}>
              <div className="tl-lab">FLIPS</div>
              <div className="tl-lane"><LaneCanvas width={width} height={lm.lane} draw={drawFlips} deps={[direction, analysis, tempo, win.start, win.duration, vp]} /></div>
            </div>
          )}

          {LANES.map((l) => (
            <div className="tl-lane-row" key={l.name} style={{ display: 'contents' }}>
              <div className="tl-lab">
                <span>{l.label}</span>
                <button className="chip" aria-pressed={muted[l.name]} onClick={(e) => { toggleLane(l.name); e.currentTarget.blur(); }}>Mute</button>
              </div>
              <div className="tl-lane"><LaneCanvas width={width} height={lm.lane} draw={drawTicks(l.name, l.color)} deps={[analysis, muted[l.name], vp]} /></div>
            </div>
          ))}

          {kind === 'lyrics' && <div className="tl-lane-row" style={{ display: 'contents' }}><LyricsLane width={width} vp={vp} /><IntensityTrack width={width} vp={vp} duration={audio.duration} /></div>}

          {markersOn && (
            <div className="tl-lane-row" style={{ display: 'contents' }}>
              <MarkersLane width={width} vp={vp} clipStart={win.start} clipEnd={win.start + win.duration} duration={audio.duration} />
            </div>
          )}

          <div className="tl-over">
            <div ref={clipEl} className="tl-clip">
              {clip.length !== 'full' && (
                <div
                  className="grip"
                  onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); gripDrag.current = { x: e.clientX, start: win.start }; gripKey.current = newGestureKey(); }}
                  onPointerMove={(e) => {
                    const g = gripDrag.current; if (!g) return;
                    const raw = g.start + ((e.clientX - g.x) / width) * vp.span;
                    const start = tempo ? snapStartToBars(raw, tempo, win.duration, total) : snapClipStart(raw, win.duration, total);
                    updateProject((p) => ({ ...p, clip: { ...p.clip, start } }), { key: gripKey.current, label: 'Moved clip' });
                  }}
                  onPointerUp={() => { gripDrag.current = null; }}
                  onPointerCancel={() => { gripDrag.current = null; }}
                  onLostPointerCapture={() => { gripDrag.current = null; }}
                >{gripLabel}</div>
              )}
            </div>
            <div ref={headEl} className="tl-head-line" />
          </div>
        </div>
      </div>
      {zoomed ? (
        <div
          ref={mini} className="tl-mini"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
          onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
        >
          <canvas ref={miniCanvas} />
          <div ref={viewEl} className="view" />
        </div>
      ) : <div className="tl-mini-slot" />}
    </div>
  );
}
