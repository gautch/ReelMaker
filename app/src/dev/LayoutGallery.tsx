import { useEffect, useRef } from 'react';
import { canvasSize } from '../model/ratio';
import { executeCommands } from '../renderer/commands';
import { layouts } from '../layouts/registry';
import { getTypeface, loadTypeface } from '../layouts/typefaces';
import { formatTime } from '../model/format';
import type { Ratio } from '../model/types';

const columns = Float32Array.from({ length: 120 }, (_, k) => 0.2 + 0.8 * Math.abs(Math.sin(k / 7)));

function Tile({ id, ratio }: { id: string; ratio: Ratio }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const def = layouts.find((l) => l.id === id)!;
    const tf = getTypeface('grotesk');
    loadTypeface(tf).then(() => {
      const { width, height } = canvasSize(ratio);
      const ctx = ref.current!.getContext('2d')!;
      ctx.fillStyle = '#10182c'; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#1c4fb8'; ctx.globalAlpha = 0.5; ctx.fillRect(width * 0.5, height * 0.4, width * 0.5, height * 0.6); ctx.globalAlpha = 1;
      executeCommands(ctx, def.render({
        width, height, ratio,
        text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true, tempoAuto: true },
        typeface: tf, accent: '#8C8CFF', textScale: 1, position: def.defaultPosition,
        waveform: { style: 'dots', columns, progress: 0.3 }, timeCurrent: formatTime(4), timeTotal: formatTime(15),
      }));
    });
  }, [id, ratio]);
  const { width, height } = canvasSize(ratio);
  return <canvas ref={ref} width={width} height={height} style={{ width: ratio === '9:16' ? 180 : 320, height: ratio === '9:16' ? 320 : 180 }} />;
}

export function LayoutGallery() {
  return (
    <div style={{ padding: 24, display: 'grid', gap: 24 }}>
      {layouts.map((l) => (
        <div key={l.id}>
          <h3 style={{ fontFamily: 'var(--font-display)', textTransform: 'uppercase' }}>{l.label}</h3>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <Tile id={l.id} ratio="9:16" /><Tile id={l.id} ratio="16:9" />
          </div>
        </div>
      ))}
    </div>
  );
}
