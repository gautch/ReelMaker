import { useStore, type AudioState } from '../state/store';
import { startAnalysis, type AnalysisJob } from './client';
import { AnalysisError } from './errors';
import { STEM_IDS, type StemId } from '../model/stems';

let current: AnalysisJob | null = null;
// The last stem note shown and the stem files it was for, so a re-analysis does not repeat it.
let shown: { text: string; files: File[] } | null = null;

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
  // A notice the user dismisses while this job runs (often the one that started it, such as a stem length
  // warning) must not be followed by this job's stem note popping up in its place.
  const dismissalsAtStart = useStore.getState().noticeDismissals;
  useStore.getState().setAnalysisStatus({ state: 'running', stage: 'spectrum', fraction: 0 });
  const loaded = useStore.getState().stems;
  const stems: Partial<Record<StemId, AudioBuffer>> = {};
  for (const id of STEM_IDS) {
    const stem = loaded[id];
    if (stem) stems[id] = stem.buffer;
  }
  const job = startAnalysis(audio.buffer, (p) => {
    if (current === job) useStore.getState().setAnalysisStatus({ state: 'running', stage: p.stage, fraction: p.fraction });
  }, undefined, Object.keys(stems).length ? stems : undefined);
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
      const notes = result.stemNotes;
      if (notes.length) {
        const text = notes.length > 1 ? `${notes[0]} (+${notes.length - 1} more)` : notes[0];
        const files = STEM_IDS.flatMap((id) => (s.stems[id] ? [s.stems[id]!.file] : []));
        const same = shown !== null && shown.text === text && shown.files.length === files.length && shown.files.every((f, i) => f === files[i]);
        if (!same) {
          shown = { text, files };
          if (s.noticeDismissals === dismissalsAtStart) s.setNotice(text, 'warning');
        }
      } else shown = null;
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
