import { analyze } from './analyze';
import { AnalysisError } from './errors';
import type { WorkerRequest, WorkerResponse } from './protocol';

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(m: WorkerResponse): void;
};

ctx.onmessage = (e) => {
  const { id, samples, sampleRate, stems } = e.data;
  try {
    const result = analyze(samples, sampleRate, (p) => ctx.postMessage({ type: 'progress', id, stage: p.stage, fraction: p.fraction }), stems);
    ctx.postMessage({ type: 'result', id, result });
  } catch (err) {
    const code = err instanceof AnalysisError ? err.code : 'failed';
    ctx.postMessage({ type: 'error', id, code, message: err instanceof Error ? err.message : String(err) });
  }
};
