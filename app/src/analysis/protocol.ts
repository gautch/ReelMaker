import type { AnalysisProgress, StemInput } from './analyze';
import type { AnalysisResult } from './types';

export interface WorkerRequest { id: number; samples: Float32Array; sampleRate: number; stems?: StemInput[] }
export type WorkerResponse =
  | { type: 'progress'; id: number; stage: AnalysisProgress['stage']; fraction: number }
  | { type: 'result'; id: number; result: AnalysisResult }
  | { type: 'error'; id: number; code: 'too-short' | 'silent' | 'failed'; message: string };
