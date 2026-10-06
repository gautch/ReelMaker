import type { AnalysisProgress, StemInput } from './analyze';
import { STEM_LABELS, type StemId } from '../model/stems';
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

export function startAnalysis(
  buffer: AudioBuffer, onProgress: (p: AnalysisProgress) => void, timeoutMs = 180_000, stems?: Partial<Record<StemId, AudioBuffer>>,
): AnalysisJob {
  const id = nextId++;
  let worker: Worker | null = null;
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectFn: (e: unknown) => void = () => undefined;

  const finish = () => { settled = true; clearTimeout(timer); worker?.terminate(); worker = null; };

  const promise = new Promise<AnalysisResult>((resolve, reject) => {
    rejectFn = reject;
    const stemEntries = Object.entries(stems ?? {}).filter((e): e is [StemId, AudioBuffer] => !!e[1]);
    // Every stem is resampled to the mix's analysis rate so hit and tempo times share one axis. A stem that
    // fails to convert is left out with a note; a mix that fails to convert fails the analysis.
    const clientNotes: string[] = [];
    const stemPrep = Promise.all(stemEntries.map(([, b]) => prepareMono(b).then((s) => s, (err: unknown) => err instanceof Error ? err : new Error(String(err)))));
    Promise.all([prepareMono(buffer), stemPrep])
      .then(([samples, stemResults]) => {
        if (settled) return;
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
          const m = e.data;
          if (m.id !== id || settled) return;
          if (m.type === 'progress') onProgress({ stage: m.stage, fraction: m.fraction });
          else if (m.type === 'result') {
            finish();
            resolve(clientNotes.length ? { ...m.result, stemNotes: [...clientNotes, ...m.result.stemNotes] } : m.result);
          }
          else { finish(); reject(new AnalysisError(m.code, m.message)); }
        };
        worker.onerror = (e) => { if (settled) return; finish(); reject(new AnalysisError('failed', e.message || 'Analysis worker failed.')); };
        timer = setTimeout(() => { if (settled) return; finish(); reject(new AnalysisError('failed', 'Analysis timed out.')); }, timeoutMs);
        const stemInputs: StemInput[] = [];
        stemEntries.forEach(([stemId], i) => {
          const r = stemResults[i];
          if (r instanceof Error) clientNotes.push(`The ${STEM_LABELS[stemId].toLowerCase()} stem could not be read (${r.message}); it was left out.`);
          else stemInputs.push({ id: stemId, samples: r, sampleRate: ANALYSIS_RATE });
        });
        const req: WorkerRequest = { id, samples, sampleRate: ANALYSIS_RATE, ...(stemInputs.length ? { stems: stemInputs } : {}) };
        worker.postMessage(req, [samples.buffer, ...stemInputs.map((s) => s.samples.buffer)]);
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
