import type { LayoutId, Position, Ratio, TextFields, WaveformStyle } from '../model/types';
import type { DrawCmd } from '../renderer/commands';
import type { TitlePlacement } from '../model/lyrics';
import type { Typeface } from './typefaces';

export interface LayoutInput {
  width: number; height: number; ratio: Ratio;
  text: TextFields; typeface: Typeface; accent: string;
  textColor?: string; // text and the waveform's unplayed part (default WHITE)
  textScale: number; position: Position;
  nudge?: number; // text nudge: the positioned text block lifts by nudge * height (default 0)
  waveform: { style: WaveformStyle; columns: Float32Array; progress: number; thickness?: number };
  timeCurrent: string; timeTotal: string;
  lyrics?: { line: string | null; placement: TitlePlacement }; // Lyrics projects only: the line showing now and where title and artist go
}

export interface LayoutDef {
  id: LayoutId; label: string; defaultPosition: Position;
  render(i: LayoutInput): DrawCmd[];
}
