import type { Ratio } from '../src/model/types';
import { canvasSize } from '../src/model/ratio';
import { getTypeface } from '../src/layouts/typefaces';
import type { LayoutInput } from '../src/layouts/types';

export function makeInput(over: Partial<LayoutInput> = {}, ratio: Ratio = '9:16'): LayoutInput {
  const { width, height } = canvasSize(ratio);
  return {
    width, height, ratio,
    text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true, tempoAuto: true },
    typeface: getTypeface('grotesk'), accent: '#8C8CFF',
    textScale: 1, position: 'center',
    waveform: { style: 'dots', columns: Float32Array.from({ length: 120 }, (_, i) => 0.2 + 0.8 * Math.abs(Math.sin(i / 7))), progress: 0.3 },
    timeCurrent: '00:04', timeTotal: '00:15',
    ...over,
  };
}
