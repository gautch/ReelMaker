import { detectSections } from './dsp/sections';
import { computeSpectrum, type Spectrum } from './dsp/spectrum';
import { estimateTempo, type TempoEstimate } from './dsp/tempo';
import { pickHits } from './dsp/hits';
import { buildEnergy } from './energy';
import { AnalysisError } from './errors';
import { buildLevel } from './level';
import { STEM_LABELS, type StemId } from '../model/stems';
import type { AnalysisResult } from './types';

export interface AnalysisProgress { stage: 'spectrum' | 'stems' | 'tempo' | 'hits' | 'sections'; fraction: number }
/** A stem as mono samples. The client resamples every stem to the mix's analysis rate, so times share one axis. */
export interface StemInput { id: StemId; samples: Float32Array; sampleRate: number }
export const MIN_SECONDS = 8;

function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  return peak;
}

const hasTempo = (est: TempoEstimate) => est.confidence > 0 || est.alternatives.length > 0;

export function analyze(samples: Float32Array, sampleRate: number, onProgress?: (p: AnalysisProgress) => void, stems?: StemInput[]): AnalysisResult {
  const durationSec = samples.length / sampleRate;
  if (durationSec < MIN_SECONDS) throw new AnalysisError('too-short', 'Audio is too short to analyze.');
  if (peakOf(samples) < 1e-4) throw new AnalysisError('silent', 'Audio is silent.');

  const t0 = performance.now();
  const spec = computeSpectrum(samples, sampleRate, (f) => onProgress?.({ stage: 'spectrum', fraction: f }));

  // Stems: a level curve for each; the drums stem also gets its own spectrum and tempo estimate.
  const stemLevels: AnalysisResult['stemLevels'] = {};
  const stemNotes: string[] = [];
  let drums: { spec: Spectrum; est: TempoEstimate } | null = null;
  let drumsSupplied = false;
  let drumsTooShort = false;
  const list = stems ?? [];
  if (list.length > 0) {
    onProgress?.({ stage: 'stems', fraction: 0 });
    for (let i = 0; i < list.length; i++) {
      const stem = list[i];
      const step = (f: number) => onProgress?.({ stage: 'stems', fraction: (i + f) / list.length });
      try {
        stemLevels[stem.id] = buildLevel(stem.samples, stem.sampleRate);
      } catch (err) {
        stemNotes.push(`The ${STEM_LABELS[stem.id].toLowerCase()} stem could not be read (${err instanceof Error ? err.message : String(err)}).`);
      }
      if (stem.id === 'drums') {
        drumsSupplied = true;
        try {
          const stemSec = stem.samples.length / stem.sampleRate;
          if (stemSec >= MIN_SECONDS && stemSec < 0.9 * durationSec) drumsTooShort = true;
          else if (stemSec >= MIN_SECONDS && peakOf(stem.samples) >= 1e-4) {
            const dSpec = computeSpectrum(stem.samples, stem.sampleRate, (f) => step(0.9 * f));
            const dEst = estimateTempo(dSpec);
            if (hasTempo(dEst)) drums = { spec: dSpec, est: dEst };
          }
        } catch { drums = null; }
      }
      step(1);
    }
  }
  if (drumsSupplied && !drums && drumsTooShort) stemNotes.push('The drums stem is too short compared with the mix; using the mix.');
  else if (drumsSupplied && !drums) stemNotes.push('The drums stem could not be used (silent, too short or no clear beat); using the mix.');

  onProgress?.({ stage: 'tempo', fraction: 0 });
  const chosen: { spec: Spectrum; est: TempoEstimate } | null = drums;
  const est = chosen ? chosen.est : estimateTempo(spec);
  if (!hasTempo(est)) throw new AnalysisError('failed', 'No tempo could be detected.');
  onProgress?.({ stage: 'tempo', fraction: 1 });
  onProgress?.({ stage: 'hits', fraction: 0 });
  const rawHits = pickHits(chosen ? chosen.spec : spec);
  // A drums stem longer than the mix must not put hits past the end of the song.
  const hits = chosen ? { kick: rawHits.kick.filter((h) => h.t <= durationSec), snare: rawHits.snare.filter((h) => h.t <= durationSec), hat: rawHits.hat.filter((h) => h.t <= durationSec) } : rawHits;
  onProgress?.({ stage: 'hits', fraction: 1 });
  onProgress?.({ stage: 'sections', fraction: 0 });
  const sections = detectSections(spec, { bpm: est.bpm, offset: est.offset }, durationSec);
  onProgress?.({ stage: 'sections', fraction: 1 });

  return {
    detected: { bpm: est.bpm, offset: est.offset, confidence: est.confidence, alternatives: est.alternatives },
    hits, sections, energy: buildEnergy(spec), durationSec, analysisMs: performance.now() - t0,
    tempoSource: chosen ? 'drums' : 'mix', stemLevels, stemNotes,
  };
}
