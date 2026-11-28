import { useEffect, useRef, useState } from 'react';
import { loadFont } from '../lyrics/fonts';
import { PRESETS, PRESET_IDS, type PresetId } from '../lyrics/presets';
import { REST } from '../lyrics/motion';
import { DEFAULT_CAMERA, withCamera } from '../lyrics/camera';
import { createTextRenderer, type TextRenderer } from '../lyrics/text3d';

const W = 640, H = 360;
const BACKGROUNDS = [{ name: 'dark', colour: '#101018' }, { name: 'grey', colour: '#6b6f7a' }, { name: 'bright', colour: '#e8e8ee' }];
const INTENSITIES = [0, 1];

// Every look at intensity 0 and 1, over a dark, a grey and a bright background, with the prototype's own sample word, for comparing with
// Docs/lyrics-prototype/template.html. The sparkles and streak move with time: drag the slider or press Play. Open the app with #lyrics-looks.
function Row({ id, t }: { id: PresetId; t: number }) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const renderer = useRef<TextRenderer | null>(null);
  const timeRef = useRef(t);
  timeRef.current = t;

  const paint = () => {
    const r = renderer.current;
    if (!r) return;
    INTENSITIES.forEach((q, qi) => {
      const ctxs = BACKGROUNDS.map((bg, bi) => {
        const ctx = canvases.current[qi * BACKGROUNDS.length + bi]?.getContext('2d');
        if (ctx) { ctx.fillStyle = bg.colour; ctx.fillRect(0, 0, W, H); }
        return ctx;
      });
      // the line, then the sparkles and streak, each laid over every background
      r.drawLine([PRESETS[id].text], q, timeRef.current, withCamera(REST, DEFAULT_CAMERA), 1);
      ctxs.forEach((ctx) => ctx?.drawImage(r.canvas, 0, 0));
      r.drawExtras(q, timeRef.current);
      ctxs.forEach((ctx) => ctx?.drawImage(r.canvas, 0, 0));
    });
  };

  useEffect(() => {
    let dead = false;
    const preset = PRESETS[id];
    void loadFont(preset.font).then((font) => {
      if (dead) return;
      renderer.current = createTextRenderer({ width: W, height: H, font, preset });
      paint();
    });
    return () => { dead = true; renderer.current?.dispose(); renderer.current = null; };
  }, [id]);

  useEffect(paint, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ marginBottom: 16 }}>
      <b>{PRESETS[id].label}</b>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        {INTENSITIES.flatMap((q, qi) => BACKGROUNDS.map((bg, bi) => (
          <div key={`${q}-${bg.name}`}>
            <canvas ref={(el) => { canvases.current[qi * BACKGROUNDS.length + bi] = el; }} width={W} height={H} style={{ width: W / 3, height: H / 3, display: 'block' }} />
            <small>{q === 0 ? 'Simple' : 'Extreme'} on {bg.name}</small>
          </div>
        )))}
      </div>
    </div>
  );
}

export function LyricsGallery() {
  const [t, setT] = useState(3);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const loop = (now: number) => { setT((v) => v + (now - last) / 1000); last = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  return (
    <div style={{ padding: 24, background: '#222', color: '#eee', minHeight: '100vh' }}>
      <h3>Lyrics looks: Simple and Extreme over dark, grey and bright backgrounds</h3>
      <label>Time {t.toFixed(1)} s <input type="range" min={0} max={20} step={0.1} value={Math.min(20, t)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} /></label>
      <label style={{ marginLeft: 16 }}><input type="checkbox" checked={playing} onChange={(e) => setPlaying(e.target.checked)} /> Play</label>
      {PRESET_IDS.map((id) => <Row key={id} id={id} t={t} />)}
    </div>
  );
}
