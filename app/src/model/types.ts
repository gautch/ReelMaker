import { presetReaction } from './reactionPresets';
import type { StemId } from './stems';
import type { Marker } from './markers';
import { defaultLyrics, type LyricsData } from './lyrics';

export type Ratio = '9:16' | '16:9';
export type Position = 'top' | 'center' | 'bottom';
export type ClipLength = 15 | 30 | 60 | 'full';
export type ProjectKind = 'reel' | 'lyrics';
export type ReelLayoutId =
  | 'poster' | 'headline' | 'minimal' | 'vinyl' | 'editorial'
  | 'spec-sheet' | 'caption-box' | 'plain-caption' | 'letterbox' | 'waveform-card';
export type LyricsLayoutId = 'lyrics-plain' | 'lyrics-rule';
export type LayoutId = ReelLayoutId | LyricsLayoutId;
export const defaultLayoutFor = (kind: ProjectKind): LayoutId => (kind === 'lyrics' ? 'lyrics-plain' : 'spec-sheet');
export type TypefaceId = 'grotesk' | 'condensed' | 'serif' | 'mono' | 'clean' | 'tiktok';
export type WaveformStyle = 'none' | 'bars' | 'mirror' | 'oscilloscope' | 'dots' | 'radial';

export interface Dials { darken: number; textScale: number; position: Position } // darken 0..1, textScale 0.5..2
export interface Focus { x: number; y: number } // 0..1 within the source media
export interface TextFields { smallCaps: string; title: string; artist: string; tempo: string; key: string; showTempo: boolean; tempoAuto: boolean }
export interface BackgroundRef { mediaId: string | null; focus: Focus }
export interface Tempo { bpm: number; offset: number } // offset: seconds of beat 1 of a bar, in [0, barLength)
export type RatioOverride = Partial<Dials> & { focus?: Focus };

export type SignalSource = 'kick' | 'snare' | 'hat' | 'low' | 'mid' | 'high' | 'beatPhase' | 'barPhase'
  | 'drumsLevel' | 'bassLevel' | 'vocalsLevel' | 'otherLevel' | 'marker';
export type DialId = 'darken' | 'flash' | 'zoom' | 'textScale' | 'waveGain' | 'textNudge';
export type Curve = 'linear' | 'ease' | 'exp';
export type ReactionPreset = 'off' | 'subtle' | 'punchy' | 'heavy' | 'custom';
export type TextSwapMode = 'off' | 'bar' | '2bars' | 'kick';
export interface Mapping { id: string; dial: DialId; source: SignalSource; amount: number; curve: Curve; attack: number; release: number; threshold: number; invert: boolean }
export interface WaveRange { rest: number; peak: number } // fractions of the waveform box: quietest and loudest bar heights
export interface Reaction { preset: ReactionPreset; mappings: Mapping[]; textSwap: TextSwapMode }

export type CutEvery = 'beat' | '2beats' | 'bar' | '2bars' | '4bars' | 'kick' | 'snare';
// Direction keeps CutEvery: markers do not drive playback direction.
export type CutTrigger = CutEvery | 'marker';
export interface Cuts {
  enabled: boolean; pool: string[]; every: CutTrigger; minGap: number;
  order: 'sequence' | 'shuffle'; seed: number; playback: 'running' | 'restart';
}

export interface Direction { enabled: boolean; every: CutEvery; minGap: number }

export interface Project {
  kind: ProjectKind;
  lyrics: LyricsData; // always present; only used when kind is 'lyrics'
  text: TextFields;
  layoutId: LayoutId;
  typefaceId: TypefaceId;
  waveformStyle: WaveformStyle;
  waveformSource: 'mix' | StemId;
  accent: string;
  textColor: string; // #RRGGBB: the layouts' text and the waveform's unplayed part
  dials: Dials;
  overrides: Partial<Record<Ratio, RatioOverride>>;
  clip: { start: number; length: ClipLength };
  background: BackgroundRef;
  tempo: Tempo | null;
  reaction: Reaction;
  textAlternates: string[]; // two slots, may be empty strings
  waveRange: WaveRange;
  cuts: Cuts;
  direction: Direction;
  markers: Marker[];
}

export const defaultProject: Project = {
  kind: 'reel',
  lyrics: defaultLyrics,
  text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true, tempoAuto: true },
  layoutId: 'spec-sheet',
  typefaceId: 'grotesk',
  waveformStyle: 'dots',
  waveformSource: 'mix',
  accent: '#8C8CFF',
  textColor: '#FFFFFF',
  dials: { darken: 0.35, textScale: 1, position: 'top' },
  overrides: {},
  clip: { start: 0, length: 30 },
  background: { mediaId: null, focus: { x: 0.5, y: 0.5 } },
  tempo: null,
  reaction: presetReaction('subtle'),
  textAlternates: ['', ''],
  waveRange: { rest: 0.25, peak: 1 },
  cuts: { enabled: false, pool: [], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' },
  direction: { enabled: false, every: 'bar', minGap: 1 },
  markers: [],
};
