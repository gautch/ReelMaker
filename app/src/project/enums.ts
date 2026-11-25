import type { ReelLayoutId, LyricsLayoutId, ProjectKind, TypefaceId, WaveformStyle, Position, ClipLength, CutEvery, CutTrigger, DialId, SignalSource, Curve, ReactionPreset, TextSwapMode, Ratio } from '../model/types';
import type { IntensityCurve, TitlePlacement, TweakId } from '../model/lyrics';
import type { Direction, Easing, MotionId } from '../lyrics/motion';
import { DIRECTIONS, EASINGS, MOTION_IDS } from '../lyrics/motion';
import type { StemId } from '../model/stems';
import { MARKER_KINDS, POINT_ACTIONS, RANGE_STATES, type MarkerKind, type PointAction, type RangeState } from '../model/markers';
import type { GridMode, LaneName } from '../state/store';

export { MARKER_KINDS, POINT_ACTIONS, RANGE_STATES };
export const LAYOUT_IDS = ['poster', 'headline', 'minimal', 'vinyl', 'editorial', 'spec-sheet', 'caption-box', 'plain-caption', 'letterbox', 'waveform-card'] as const satisfies readonly ReelLayoutId[];
export const LYRICS_LAYOUT_IDS = ['lyrics-plain', 'lyrics-rule'] as const satisfies readonly LyricsLayoutId[];
export const PROJECT_KINDS = ['reel', 'lyrics'] as const satisfies readonly ProjectKind[];
export const TITLE_PLACEMENTS = ['bottom-left', 'bottom-centre', 'top', 'none'] as const satisfies readonly TitlePlacement[];
export const TWEAK_IDS = ['depth', 'bevel', 'glow', 'light', 'gloss'] as const satisfies readonly TweakId[];
export const INTENSITY_CURVES = ['linear', 'ease-in', 'ease-out', 's-curve', 'hard'] as const satisfies readonly IntensityCurve[];
export const WORD_SOURCES = ['lrc', 'enhanced', 'estimated'] as const satisfies readonly ('lrc' | 'enhanced' | 'estimated')[];
export const TYPEFACE_IDS = ['grotesk', 'condensed', 'serif', 'mono', 'clean', 'tiktok'] as const satisfies readonly TypefaceId[];
export const WAVEFORM_STYLES = ['none', 'bars', 'mirror', 'oscilloscope', 'dots', 'radial'] as const satisfies readonly WaveformStyle[];
export const POSITIONS = ['top', 'center', 'bottom'] as const satisfies readonly Position[];
export const CLIP_LENGTHS = [15, 30, 60, 'full'] as const satisfies readonly ClipLength[];
export const CUT_EVERY = ['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare'] as const satisfies readonly CutEvery[];
export const CUT_TRIGGERS = ['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare', 'marker'] as const satisfies readonly CutTrigger[];
export const DIAL_IDS = ['darken', 'flash', 'zoom', 'textScale', 'waveGain', 'textNudge'] as const satisfies readonly DialId[];
export const SIGNAL_SOURCES = ['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase', 'drumsLevel', 'bassLevel', 'vocalsLevel', 'otherLevel', 'marker'] as const satisfies readonly SignalSource[];
export const STEM_ID_LIST = ['drums', 'bass', 'vocals', 'other'] as const satisfies readonly StemId[];
export const WAVEFORM_SOURCES = ['mix', 'drums', 'bass', 'vocals', 'other'] as const satisfies readonly ('mix' | StemId)[];
export const CURVES = ['linear', 'ease', 'exp'] as const satisfies readonly Curve[];
export const REACTION_PRESETS = ['off', 'subtle', 'punchy', 'heavy', 'custom'] as const satisfies readonly ReactionPreset[];
export const TEXT_SWAP_MODES = ['off', 'bar', '2bars', 'kick'] as const satisfies readonly TextSwapMode[];
export const RATIOS = ['9:16', '16:9'] as const satisfies readonly Ratio[];
export const GRID_MODES = ['none', 'bars', 'beats'] as const satisfies readonly GridMode[];
export const LANE_NAMES = ['kick', 'snare', 'hat'] as const satisfies readonly LaneName[];
export const CUT_ORDERS = ['sequence', 'shuffle'] as const satisfies readonly ('sequence' | 'shuffle')[];
export const CUT_PLAYBACKS = ['running', 'restart'] as const satisfies readonly ('running' | 'restart')[];
export const MEDIA_KINDS = ['image', 'video'] as const satisfies readonly ('image' | 'video')[];

// Compile-time exhaustiveness: tsc fails here when a union gains a member that a list above lacks.
type Exhaustive<U, L extends readonly unknown[]> = [Exclude<U, L[number]>] extends [never] ? true : never;
export const ENUMS_EXHAUSTIVE: [
  Exhaustive<ReelLayoutId, typeof LAYOUT_IDS>, Exhaustive<LyricsLayoutId, typeof LYRICS_LAYOUT_IDS>, Exhaustive<ProjectKind, typeof PROJECT_KINDS>,
  Exhaustive<TitlePlacement, typeof TITLE_PLACEMENTS>, Exhaustive<TweakId, typeof TWEAK_IDS>, Exhaustive<IntensityCurve, typeof INTENSITY_CURVES>,
  Exhaustive<MotionId, typeof MOTION_IDS>, Exhaustive<Easing, typeof EASINGS>, Exhaustive<Direction, typeof DIRECTIONS>, Exhaustive<TypefaceId, typeof TYPEFACE_IDS>,
  Exhaustive<WaveformStyle, typeof WAVEFORM_STYLES>, Exhaustive<Position, typeof POSITIONS>,
  Exhaustive<ClipLength, typeof CLIP_LENGTHS>, Exhaustive<CutEvery, typeof CUT_EVERY>, Exhaustive<CutTrigger, typeof CUT_TRIGGERS>,
  Exhaustive<DialId, typeof DIAL_IDS>, Exhaustive<SignalSource, typeof SIGNAL_SOURCES>,
  Exhaustive<Curve, typeof CURVES>, Exhaustive<ReactionPreset, typeof REACTION_PRESETS>,
  Exhaustive<TextSwapMode, typeof TEXT_SWAP_MODES>, Exhaustive<Ratio, typeof RATIOS>,
  Exhaustive<GridMode, typeof GRID_MODES>, Exhaustive<LaneName, typeof LANE_NAMES>,
  Exhaustive<'sequence' | 'shuffle', typeof CUT_ORDERS>, Exhaustive<'running' | 'restart', typeof CUT_PLAYBACKS>,
  Exhaustive<'image' | 'video', typeof MEDIA_KINDS>,
  Exhaustive<StemId, typeof STEM_ID_LIST>, Exhaustive<'mix' | StemId, typeof WAVEFORM_SOURCES>,
  Exhaustive<PointAction, typeof POINT_ACTIONS>, Exhaustive<RangeState, typeof RANGE_STATES>, Exhaustive<MarkerKind, typeof MARKER_KINDS>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];
