import { useStore, type AudioState } from '../state/store';
import { startAnalysis, type AnalysisJob } from './client';
import { AnalysisError } from './errors';

let current: AnalysisJob | null = null;

export function cancelAnalysis(): void {
  const job = current;
  current = null;
  job?.cancel();
}

function failureMessage(err: unknown): { status: string; notice: string } {
  const code = err instanceof AnalysisError ? err.code : 'failed';
  const status = err instanceof Error ? err.message : String(err);
  if (code === 'too-short') return { status, notice: 'This track is too short to detect a tempo. Type a BPM.' };
  if (code === 'silent') return { status, notice: 'This track is silent. Type a BPM.' };
  return { status, notice: "Couldn't detect tempo. Type a BPM." };
}

export function runAnalysis(audio: Pick<AudioState, 'buffer'>, opts: { replaceTempo?: boolean } = {}): void {
  cancelAnalysis();
  useStore.getState().setAnalysisStatus({ state: 'running', stage: 'spectrum', fraction: 0 });
  const job = startAnalysis(audio.buffer, (p) => {
    if (current === job) useStore.getState().setAnalysisStatus({ state: 'running', stage: p.stage, fraction: p.fraction });
  });
  current = job;
  job.promise.then(
    (result) => {
      if (current !== job) return;
      current = null;
      const s = useStore.getState();
      s.setAnalysis(result);
      s.setAnalysisStatus({ state: 'done' });
      if (opts.replaceTempo || !s.tempoUserEdited) {
        s.setTempo({ bpm: result.detected.bpm, offset: result.detected.offset });
        if (opts.replaceTempo) s.setTempoUserEdited(false);
      }
    },
    (err) => {
      if (current !== job) return;
      current = null;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const m = failureMessage(err);
      const s = useStore.getState();
      s.setAnalysisStatus({ state: 'failed', message: m.status });
      s.setNotice(m.notice, 'warning');
    },
  );
}
