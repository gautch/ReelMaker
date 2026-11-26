import { useEffect, useRef, useState } from 'react';
import { createLyricsLayer, type LyricsLayer } from '../lyrics/layerHost';
import { DIRECTIONS, TRANSITIONS, defaultMotion, type Direction } from '../lyrics/motion';
import { PRESETS, PRESET_IDS, type PresetId } from '../lyrics/presets';
import { defaultStyle } from '../model/lyrics';
import { defaultProject, type Project, type Ratio } from '../model/types';

// Two sample lines through the real lyric layer, so each transition can be scrubbed on each look in both ratios. Open the app with #lyrics-motion.
const LINES = [{ id: 'a', start: 0, end: 3, text: 'Hello world' }, { id: 'b', start: 3, end: 6, text: 'Next line here' }];
const SIZES: Record<Ratio, { width: number; height: number }> = { '9:16': { width: 360, height: 640 }, '16:9': { width: 640, height: 360 } };
const RATIOS: Ratio[] = ['9:16', '16:9'];

function projectFor(preset: PresetId, transition: string, direction: Direction, duration: number, glint: boolean): Project {
  const pair = TRANSITIONS.find((x) => x.id === transition) ?? TRANSITIONS[1];
  return {
    ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain',
    lyrics: { ...defaultProject.lyrics, lines: glint ? LINES.map((l) => ({ ...l, glint: true as const })) : LINES, style: { ...defaultStyle, presetId: preset }, motion: { ...defaultMotion, enter: pair.enter, exit: pair.exit, direction, duration } },
  };
}

export function LyricsMotion() {
  const [preset, setPreset] = useState<PresetId>('gold');
  const [transition, setTransition] = useState('slide');
  const [direction, setDirection] = useState<Direction>('left');
  const [duration, setDuration] = useState(0.8);
  const [glint, setGlint] = useState(true);
  const [t, setT] = useState(2.6);
  const [playing, setPlaying] = useState(false);
  const canvases = useRef<Record<Ratio, HTMLCanvasElement | null>>({ '9:16': null, '16:9': null });
  const layers = useRef<Partial<Record<Ratio, LyricsLayer>>>({});
  const live = useRef({ project: projectFor(preset, transition, direction, duration, glint), t });
  live.current = { project: projectFor(preset, transition, direction, duration, glint), t };

  const paint = () => {
    for (const r of RATIOS) {
      const c = canvases.current[r], layer = layers.current[r];
      const ctx = c?.getContext('2d');
      if (!c || !ctx || !layer) continue;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#6b6f7a';
      ctx.fillRect(0, 0, c.width, c.height);
      layer.draw(ctx, c.width, c.height);
    }
  };

  useEffect(() => {
    let dead = false;
    for (const r of RATIOS) {
      layers.current[r] = createLyricsLayer({ getProject: () => live.current.project, getTime: () => live.current.t, ratio: r, size: SIZES[r] });
    }
    void Promise.all(RATIOS.map((r) => layers.current[r]!.prepare())).then(() => { if (!dead) paint(); });
    return () => { dead = true; RATIOS.forEach((r) => layers.current[r]?.dispose()); layers.current = {}; };
  }, []);

  // A look change needs the new font and look applied before drawing.
  useEffect(() => {
    let dead = false;
    void Promise.all(RATIOS.map((r) => layers.current[r]?.prepare())).then(() => { if (!dead) paint(); });
    return () => { dead = true; };
  }, [preset]);

  useEffect(paint, [transition, direction, duration, glint, t]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const loop = (now: number) => { setT((v) => (v + (now - last) / 1000) % 6.5); last = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <div style={{ padding: 24, background: '#222', color: '#eee', minHeight: '100vh' }}>
      <h3>Lyrics motion: two lines, 0 to 3 s and 3 to 6 s, crossing over at 3 s</h3>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <label>Look <select value={preset} onChange={(e) => setPreset(e.target.value as PresetId)}>{PRESET_IDS.map((id) => <option key={id} value={id}>{PRESETS[id].label}</option>)}</select></label>
        <label>Transition <select value={transition} onChange={(e) => setTransition(e.target.value)}>{TRANSITIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label>Direction <select value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>{DIRECTIONS.map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
        <label>Duration {duration.toFixed(1)} s <input type="range" min={0} max={3} step={0.1} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
        <label>Time {t.toFixed(2)} s <input type="range" min={0} max={6.5} step={0.05} value={Math.min(6.5, t)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} /></label>
        <label><input type="checkbox" checked={glint} onChange={(e) => setGlint(e.target.checked)} /> Glint</label>
        <label><input type="checkbox" checked={playing} onChange={(e) => setPlaying(e.target.checked)} /> Play</label>
      </div>
      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        {RATIOS.map((r) => <canvas key={r} ref={(el) => { canvases.current[r] = el; }} width={SIZES[r].width} height={SIZES[r].height} style={{ width: SIZES[r].width, height: SIZES[r].height }} />)}
      </div>
    </div>
  );
}
