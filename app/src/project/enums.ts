import type { LayoutId, TypefaceId, WaveformStyle, Position, ClipLength, CutEvery, DialId, SignalSource, Curve, ReactionPreset, TextSwapMode, Ratio } from '../model/types';
import type { GridMode, LaneName } from '../state/store';

export const LAYOUT_IDS = ['poster', 'headline', 'minimal', 'vinyl', 'editorial', 'spec-sheet', 'caption-box', 'plain-caption', 'letterbox', 'waveform-card'] as const satisfies readonly LayoutId[];
export const TYPEFACE_IDS = ['grotesk', 'condensed', 'serif', 'mono', 'clean', 'tiktok'] as const satisfies readonly TypefaceId[];
export const WAVEFORM_STYLES = ['none', 'bars', 'mirror', 'oscilloscope', 'dots', 'radial'] as const satisfies readonly WaveformStyle[];
export const POSITIONS = ['top', 'center', 'bottom'] as const satisfies readonly Position[];
export const CLIP_LENGTHS = [15, 30, 60, 'full'] as const satisfies readonly ClipLength[];
export const CUT_EVERY = ['beat', '2beats', 'bar', '2bars', '4bars', 'kick', 'snare'] as const satisfies readonly CutEvery[];
export const DIAL_IDS = ['darken', 'flash', 'zoom', 'textScale', 'waveGain'] as const satisfies readonly DialId[];
export const SIGNAL_SOURCES = ['kick', 'snare', 'hat', 'low', 'mid', 'high', 'beatPhase', 'barPhase'] as const satisfies readonly SignalSource[];
export const CURVES = ['linear', 'ease', 'exp'] as const satisfies readonly Curve[];
export const REACTION_PRESETS = ['off', 'subtle', 'punchy', 'heavy', 'custom'] as const satisfies readonly ReactionPreset[];
export const TEXT_SWAP_MODES = ['off', 'bar', '2bars', 'kick'] as const satisfies readonly TextSwapMode[];
export const RATIOS = ['9:16', '16:9'] as const satisfies readonly Ratio[];
export const GRID_MODES = ['none', 'bars', 'beats'] as const satisfies readonly GridMode[];
export const LANE_NAMES = ['kick', 'snare', 'hat'] as const satisfies readonly LaneName[];
