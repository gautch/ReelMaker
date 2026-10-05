import type { AnalysisProgress } from './analyze';
import { AnalysisError } from './errors';
import type { WorkerRequest, WorkerResponse } from './protocol';
import type { AnalysisResult } from './types';

const ANALYSIS_RATE = 22050;

export async function prepareMono(buffer: AudioBuffer, targetRate = ANALYSIS_RATE): Promise<Float32Array> {
  const length = Math.max(1, Math.ceil(buffer.duration * targetRate));
  const ctx = new OfflineAudioContext(1, length, targetRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

export interface AnalysisJob { promise: Promise<AnalysisResult>; cancel(): void }

let nextId = 1;

export function startAnalysis(buffer: AudioBuffer, onProgress: (p: AnalysisProgress) => void, timeoutMs = 180_000): AnalysisJob {
  const id = nextId++;
  let worker: Worker | null = null;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectFn: (e: unknown) => void = () => undefined;

  const finish = () => { settled = true; clearTimeout(timer); worker?.terminate(); worker = null; };

  const promise = new Promise<AnalysisResult>((resolve, reject) => {
    rejectFn = reject;
    prepareMono(buffer)
      .then((samples) => {
        if (settled) return;
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
          const m = e.data;
          if (m.id !== id || settled) return;
          if (m.type === 'progress') onProgress({ stage: m.stage, fraction: m.fraction });
          else if (m.type === 'result') { finish(); resolve(m.result); }
          else { finish(); reject(new AnalysisError(m.code, m.message)); }
        };
        worker.onerror = (e) => { if (settled) return; finish(); reject(new AnalysisError('failed', e.message || 'Analysis worker failed.')); };
        timer = setTimeout(() => { if (settled) return; finish(); reject(new AnalysisError('failed', 'Analysis timed out.')); }, timeoutMs);
        const req: WorkerRequest = { id, samples, sampleRate: ANALYSIS_RATE };
        worker.postMessage(req, [samples.buffer]);
      })
      .catch((err) => {
        if (settled) return;
        finish();
        reject(new AnalysisError('failed', err instanceof Error ? err.message : String(err)));
      });
  });

  return {
    promise,
    cancel() {
      if (settled) return;
      finish();
      rejectFn(new DOMException('Aborted', 'AbortError'));
    },
  };
}
