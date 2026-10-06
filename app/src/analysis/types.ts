import type { StemId } from '../model/stems';

export type DrumLane = 'kick' | 'snare' | 'hat';
export type SectionLabel = 'intro' | 'verse' | 'build' | 'chorus' | 'drop' | 'break' | 'outro';

export interface Hit { t: number; strength: number } // seconds, 0..1
export interface SectionGuess { start: number; label: SectionLabel; confidence: number } // runs to the next start or the track end

export interface EnergyCurves { rate: number; t0: number; low: Float32Array; mid: Float32Array; high: Float32Array } // rate = values per second, t0 = time of value 0, each value 0..1

export interface LevelCurve { rate: number; t0: number; values: Float32Array } // loudness 0..1, rate = values per second, t0 = time of value 0

export interface AnalysisResult {
  detected: { bpm: number; offset: number; confidence: number; alternatives: { bpm: number; score: number }[] };
  hits: Record<DrumLane, Hit[]>;
  sections: SectionGuess[];
  energy: EnergyCurves;
  durationSec: number;
  analysisMs: number;
  tempoSource: 'mix' | 'drums';
  stemLevels: Partial<Record<StemId, LevelCurve>>;
  stemNotes: string[];
}
