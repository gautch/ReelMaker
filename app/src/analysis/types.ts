export type DrumLane = 'kick' | 'snare' | 'hat';
export type SectionLabel = 'intro' | 'verse' | 'build' | 'chorus' | 'drop' | 'break' | 'outro';

export interface Hit { t: number; strength: number } // seconds, 0..1
export interface SectionGuess { start: number; label: SectionLabel; confidence: number } // runs to the next start or the track end

export interface AnalysisResult {
  detected: { bpm: number; offset: number; confidence: number; alternatives: { bpm: number; score: number }[] };
  hits: Record<DrumLane, Hit[]>;
  sections: SectionGuess[];
  durationSec: number;
  analysisMs: number;
}
