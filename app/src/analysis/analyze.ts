import { detectSections } from './dsp/sections';
import { computeSpectrum } from './dsp/spectrum';
import { estimateTempo } from './dsp/tempo';
import { pickHits } from './dsp/hits';
import { buildEnergy } from './energy';
import { AnalysisError } from './errors';
import type { AnalysisResult } from './types';

export interface AnalysisProgress { stage: 'spectrum' | 'tempo' | 'hits' | 'sections'; fraction: number }
export const MIN_SECONDS = 8;

export function analyze(samples: Float32Array, sampleRate: number, onProgress?: (p: AnalysisProgress) => void): AnalysisResult {
  const durationSec = samples.length / sampleRate;
  if (durationSec < MIN_SECONDS) throw new AnalysisError('too-short', 'Audio is too short to analyze.');
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  if (peak < 1e-4) throw new AnalysisError('silent', 'Audio is silent.');

  const t0 = performance.now();
  const spec = computeSpectrum(samples, sampleRate, (f) => onProgress?.({ stage: 'spectrum', fraction: f }));
  onProgress?.({ stage: 'tempo', fraction: 0 });
  const est = estimateTempo(spec);
  if (est.confidence === 0 && est.alternatives.length === 0) throw new AnalysisError('failed', 'No tempo could be detected.');
  onProgress?.({ stage: 'tempo', fraction: 1 });
  onProgress?.({ stage: 'hits', fraction: 0 });
  const hits = pickHits(spec);
  onProgress?.({ stage: 'hits', fraction: 1 });
  onProgress?.({ stage: 'sections', fraction: 0 });
  const sections = detectSections(spec, { bpm: est.bpm, offset: est.offset }, durationSec);
  onProgress?.({ stage: 'sections', fraction: 1 });

  return {
    detected: { bpm: est.bpm, offset: est.offset, confidence: est.confidence, alternatives: est.alternatives },
    hits, sections, energy: buildEnergy(spec), durationSec, analysisMs: performance.now() - t0,
    tempoSource: 'mix', stemLevels: {}, stemNotes: [],
  };
}
