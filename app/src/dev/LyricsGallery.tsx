import { useEffect, useRef } from 'react';
import { loadFont } from '../lyrics/fonts';
import { PRESETS, PRESET_IDS, type PresetId } from '../lyrics/presets';
import { createTextRenderer } from '../lyrics/text3d';

const W = 640, H = 360;

// Every preset at intensity 0 and 1 with the prototype's own sample word, for comparing with Docs/lyrics-prototype/template.html.
// Open the app with #lyrics-looks on the address.
function Row({ id }: { id: PresetId }) {
  const simple = useRef<HTMLCanvasElement>(null);
  const extreme = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let dead = false;
    const preset = PRESETS[id];
    void loadFont(preset.font).then((font) => {
      if (dead) return;
      const r = createTextRenderer({ width: W, height: H, font, preset });
      for (const [q, ref] of [[0, simple], [1, extreme]] as const) {
        r.draw([preset.text], q, 0);
        const ctx = ref.current!.getContext('2d')!;
        ctx.fillStyle = '#6b6f7a';
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(r.canvas, 0, 0);
      }
      r.dispose();
    });
    return () => { dead = true; };
  }, [id]);
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 16 }}>
      <b style={{ width: 120 }}>{PRESETS[id].label}</b>
      <canvas ref={simple} width={W} height={H} style={{ width: W / 2, height: H / 2 }} />
      <canvas ref={extreme} width={W} height={H} style={{ width: W / 2, height: H / 2 }} />
    </div>
  );
}

export function LyricsGallery() {
  return (
    <div style={{ padding: 24, background: '#222', color: '#eee', minHeight: '100vh' }}>
      <h3>Lyrics looks: Simple (left) and Extreme (right)</h3>
      {PRESET_IDS.map((id) => <Row key={id} id={id} />)}
    </div>
  );
}
