import { useEffect, useRef, useState } from 'react';
import './timeline.css';
import { transport } from '../../audio/transport';
import { clipPeaks } from '../../audio/peaks';
import { clipDuration, snapClipStart } from '../../model/clip';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';
import { centerOn, fitViewport, niceStep, panViewport, timeToX, xToTime, zoomViewport, type Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RULER_H = 22;

export function Timeline() {
  const audio = useStore((s) => s.audio);
  const setTab = useStore((s) => s.setTab);
  const clip = useStore((s) => s.project.clip);
  const updateProject = useStore((s) => s.updateProject);
  const area = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLDivElement>(null);
  const miniCanvas = useRef<HTMLCanvasElement>(null);
  const clipEl = useRef<HTMLDivElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const viewEl = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(120);
  const [vp, setVp] = useState<Viewport>({ start: 0, span: 30 });
  const total = audio?.duration ?? 0;
  const zoomed = total > 0 && vp.span < total - 0.01;

  useEffect(() => { if (audio) setVp(fitViewport(audio.duration)); }, [audio]);

  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([e]) => { setWidth(Math.max(100, Math.floor(e.contentRect.width))); setHeight(Math.max(60, Math.floor(e.contentRect.height))); });
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [audio]);

  // waveform + ruler
  useEffect(() => {
    const canvas = wave.current;
    if (!canvas || !audio) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const cols = clipPeaks(audio.peaks, vp.start, vp.span, width);
    const dur = clipDuration(clip.length, audio.duration);
    const cs = clip.length === 'full' ? 0 : clip.start;
    const on = cssVar('--viz-wave'), off = cssVar('--viz-wave-dim');
    const mid = RULER_H + (height - RULER_H) / 2, maxH = height - RULER_H - 4;
    for (let x = 0; x < width; x++) {
      const t = xToTime(x, vp, width);
      ctx.fillStyle = t >= cs && t <= cs + dur ? on : off;
      const h = Math.max(1, cols[x] * maxH);
      ctx.fillRect(x, mid - h / 2, 1, h);
    }
    const step = niceStep(vp.span, width);
    ctx.fillStyle = cssVar('--color-grey-400');
    ctx.strokeStyle = cssVar('--viz-grid-bar');
    ctx.font = `14px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    for (let t = Math.ceil(vp.start / step) * step; t <= vp.start + vp.span; t += step) {
      const x = Math.round(timeToX(t, vp, width)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      ctx.fillText(formatTime(t), x + 4, 2);
    }
  }, [audio, vp, width, height, clip]);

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
      const dur = clipDuration(project.clip.length, audio.duration);
      const cs = project.clip.length === 'full' ? 0 : project.clip.start;
      if (headEl.current) headEl.current.style.left = `${timeToX(t, vp, width)}px`;
      if (clipEl.current) {
        const x0 = timeToX(cs, vp, width), x1 = timeToX(cs + dur, vp, width);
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
      if (e.code === 'Space') { e.preventDefault(); if (transport.isPlaying) transport.pause(); else void transport.play(); }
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

  const gripDrag = useRef<{ x: number; start: number } | null>(null);
  const dur = audio ? clipDuration(clip.length, audio.duration) : 0;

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

  return (
    <div className="tl">
      <div className="tl-head">
        <span>MIX</span>
        <span>Click or drag to scrub · Ctrl + wheel to zoom · Space to play</span>
        <button className="btn ghost grow" onClick={(e) => { setVp((v) => zoomViewport(v, 0.5, v.start + v.span / 2, total)); e.currentTarget.blur(); }}>Zoom in</button>
        <button className="btn ghost" onClick={(e) => { setVp((v) => zoomViewport(v, 2, v.start + v.span / 2, total)); e.currentTarget.blur(); }}>Zoom out</button>
        <button className="btn ghost" onClick={(e) => { setVp(fitViewport(total)); e.currentTarget.blur(); }}>Fit</button>
      </div>
      <div
        ref={area} className="tl-area"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId) && !gripDrag.current) scrub(e); }}
      >
        <canvas ref={wave} />
        <div ref={clipEl} className="tl-clip">
          {clip.length !== 'full' && (
            <div
              className="grip"
              onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); gripDrag.current = { x: e.clientX, start: clip.start }; }}
              onPointerMove={(e) => {
                const g = gripDrag.current; if (!g) return;
                const start = snapClipStart(g.start + ((e.clientX - g.x) / width) * vp.span, dur, total);
                updateProject((p) => ({ ...p, clip: { ...p.clip, start } }));
              }}
              onPointerUp={() => { gripDrag.current = null; }}
            >CLIP {formatTime(clip.start)}</div>
          )}
        </div>
        <div ref={headEl} className="tl-head-line" />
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
      ) : <div />}
    </div>
  );
}
