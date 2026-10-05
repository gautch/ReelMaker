export type Ratio = '9:16' | '16:9';
export type Position = 'top' | 'center' | 'bottom';
export type ClipLength = 15 | 30 | 60 | 'full';
export type LayoutId =
  | 'poster' | 'headline' | 'minimal' | 'vinyl' | 'editorial'
  | 'spec-sheet' | 'caption-box' | 'plain-caption' | 'letterbox' | 'waveform-card';
export type TypefaceId = 'grotesk' | 'condensed' | 'serif' | 'mono' | 'clean' | 'tiktok';
export type WaveformStyle = 'none' | 'bars' | 'mirror' | 'oscilloscope' | 'dots' | 'radial';

export interface Dials { darken: number; textScale: number; position: Position } // darken 0..1, textScale 0.5..2
export interface Focus { x: number; y: number } // 0..1 within the source media
export interface TextFields { smallCaps: string; title: string; artist: string; tempo: string; key: string; showTempo: boolean; tempoAuto: boolean }
export interface BackgroundRef { mediaId: string | null; focus: Focus }
export interface Tempo { bpm: number; offset: number } // offset: seconds of beat 1 of a bar, in [0, barLength)
export type RatioOverride = Partial<Dials> & { focus?: Focus };

export interface Project {
  text: TextFields;
  layoutId: LayoutId;
  typefaceId: TypefaceId;
  waveformStyle: WaveformStyle;
  accent: string;
  dials: Dials;
  overrides: Partial<Record<Ratio, RatioOverride>>;
  clip: { start: number; length: ClipLength };
  background: BackgroundRef;
  tempo: Tempo | null;
}

export const defaultProject: Project = {
  text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true, tempoAuto: true },
  layoutId: 'spec-sheet',
  typefaceId: 'grotesk',
  waveformStyle: 'dots',
  accent: '#8C8CFF',
  dials: { darken: 0.35, textScale: 1, position: 'top' },
  overrides: {},
  clip: { start: 0, length: 30 },
  background: { mediaId: null, focus: { x: 0.5, y: 0.5 } },
  tempo: null,
};
