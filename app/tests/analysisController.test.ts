import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalysisError } from '../src/analysis/errors';
import type { AnalysisResult } from '../src/analysis/types';

type Job = { promise: Promise<AnalysisResult>; cancel: () => void; resolve: (r: AnalysisResult) => void; reject: (e: unknown) => void; onProgress: (p: { stage: 'spectrum' | 'stems' | 'tempo' | 'hits' | 'sections'; fraction: number }) => void; cancelled: boolean; stems: unknown };
const jobs: Job[] = [];

vi.mock('../src/analysis/client', () => ({
  startAnalysis: (_buffer: unknown, onProgress: Job['onProgress'], _timeoutMs?: number, stems?: unknown) => {
    let resolve!: Job['resolve'], reject!: Job['reject'];
    const promise = new Promise<AnalysisResult>((res, rej) => { resolve = res; reject = rej; });
    const job: Job = { promise, resolve, reject, onProgress, cancelled: false, stems, cancel: () => { job.cancelled = true; reject(new DOMException('Aborted', 'AbortError')); } };
    jobs.push(job);
    return job;
  },
}));

import { runAnalysis, cancelAnalysis } from '../src/analysis/controller';
import { useStore, type StemState } from '../src/state/store';
import type { StemId } from '../src/model/stems';
import { defaultProject } from '../src/model/types';

const result = (bpm: number): AnalysisResult => ({
  detected: { bpm, offset: 0.2, confidence: 0.9, alternatives: [] },
  hits: { kick: [], snare: [], hat: [] }, sections: [], durationSec: 100, analysisMs: 5,
  energy: { rate: 86, t0: 0, low: new Float32Array(0), mid: new Float32Array(0), high: new Float32Array(0) },
  tempoSource: 'mix', stemLevels: {}, stemNotes: [],
});
const audio = { fileName: 'a.wav', duration: 100, sampleRate: 44100, peaks: { data: new Float32Array(0), perSecond: 100 }, buffer: {} as AudioBuffer };
const tick = () => new Promise((r) => setTimeout(r, 0));
const stemOf = (id: StemId, buffer: AudioBuffer): StemState => ({ id, fileName: `${id}.wav`, duration: buffer.duration, sampleRate: 44100, buffer, peaks: { data: new Float32Array(0), perSecond: 100 }, file: {} as File });

beforeEach(() => {
  jobs.length = 0;
  cancelAnalysis();
  useStore.setState({ project: defaultProject, audio: null, analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false, notice: null, stems: {} });
});

describe('runAnalysis', () => {
  it('shows progress then stores the result and the detected tempo', async () => {
    runAnalysis(audio);
    expect(useStore.getState().analysisStatus).toEqual({ state: 'running', stage: 'spectrum', fraction: 0 });
    jobs[0].onProgress({ stage: 'tempo', fraction: 0.5 });
    expect(useStore.getState().analysisStatus).toEqual({ state: 'running', stage: 'tempo', fraction: 0.5 });
    jobs[0].resolve(result(140));
    await tick();
    const s = useStore.getState();
    expect(s.analysisStatus).toEqual({ state: 'done' });
    expect(s.analysis?.detected.bpm).toBe(140);
    expect(s.project.tempo).toEqual({ bpm: 140, offset: 0.2 });
  });

  it('keeps a tempo the user already set', async () => {
    useStore.getState().setTempo({ bpm: 128, offset: 0 }, true);
    runAnalysis(audio);
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().project.tempo).toEqual({ bpm: 128, offset: 0 });
    expect(useStore.getState().analysis?.detected.bpm).toBe(140);
  });

  it('replaces the user tempo on request', async () => {
    useStore.getState().setTempo({ bpm: 128, offset: 0 }, true);
    runAnalysis(audio, { replaceTempo: true });
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().project.tempo?.bpm).toBe(140);
    expect(useStore.getState().tempoUserEdited).toBe(false);
  });

  it('cancels the previous job when a new one starts and ignores its result', async () => {
    runAnalysis(audio);
    runAnalysis(audio);
    expect(jobs[0].cancelled).toBe(true);
    jobs[0].resolve(result(90));
    jobs[1].resolve(result(148));
    await tick();
    expect(useStore.getState().analysis?.detected.bpm).toBe(148);
  });

  it('reports a failure with a warning notice and keeps the app usable', async () => {
    runAnalysis(audio);
    jobs[0].reject(new AnalysisError('failed', 'boom'));
    await tick();
    const s = useStore.getState();
    expect(s.analysisStatus).toEqual({ state: 'failed', message: 'boom' });
    expect(s.notice).toBe("Couldn't detect tempo. Type a BPM.");
    expect(s.noticeKind).toBe('warning');
    expect(s.project.tempo).toBeNull();
  });

  it('uses specific messages for short and silent audio', async () => {
    runAnalysis(audio);
    jobs[0].reject(new AnalysisError('too-short', 'short'));
    await tick();
    expect(useStore.getState().notice).toBe('This track is too short to detect a tempo. Type a BPM.');
    runAnalysis(audio);
    jobs[1].reject(new AnalysisError('silent', 'silent'));
    await tick();
    expect(useStore.getState().notice).toBe('This track is silent. Type a BPM.');
  });

  it('keeps the tempo of a loaded project', async () => {
    const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
    useStore.getState().applyLoaded({ project: { ...defaultProject, tempo: { bpm: 97, offset: 0.3 } }, name: 'p', view, audio: null, media: [] });
    runAnalysis(audio);
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().project.tempo).toEqual({ bpm: 97, offset: 0.3 });
    expect(useStore.getState().analysis?.detected.bpm).toBe(140);
    expect(useStore.getState().dirty).toBe(false);
  });

  it('cancelAnalysis does not report an error', async () => {
    runAnalysis(audio);
    cancelAnalysis();
    await tick();
    expect(useStore.getState().notice).toBeNull();
  });

  it('passes no stems when none are loaded', () => {
    runAnalysis(audio);
    expect(jobs[0].stems).toBeUndefined();
  });

  it('passes the loaded stem buffers to the analysis', () => {
    const drums = { duration: 100 } as AudioBuffer;
    const bass = { duration: 99 } as AudioBuffer;
    useStore.setState({ stems: { drums: stemOf('drums', drums), bass: stemOf('bass', bass) } });
    runAnalysis(audio);
    expect(jobs[0].stems).toEqual({ drums, bass });
    expect((jobs[0].stems as Record<string, AudioBuffer>).drums).toBe(drums);
  });

  it('shows the first stem note as a warning and still applies the tempo', async () => {
    runAnalysis(audio);
    jobs[0].resolve({ ...result(140), stemNotes: ['The drums stem could not be used (silent or too short); using the mix.', 'second'] });
    await tick();
    const s = useStore.getState();
    expect(s.notice).toBe('The drums stem could not be used (silent or too short); using the mix. (+1 more)');
    expect(s.noticeKind).toBe('warning');
    expect(s.project.tempo).toEqual({ bpm: 140, offset: 0.2 });
    expect(s.analysisStatus).toEqual({ state: 'done' });
  });

  it('does not set a notice when there are no stem notes', async () => {
    runAnalysis(audio);
    jobs[0].resolve(result(140));
    await tick();
    expect(useStore.getState().notice).toBeNull();
  });

  it('counts further stem notes after the first', async () => {
    runAnalysis(audio);
    jobs[0].resolve({ ...result(140), stemNotes: ['First note.', 'Second note.', 'Third note.'] });
    await tick();
    expect(useStore.getState().notice).toBe('First note. (+2 more)');
  });

  it('does not repeat the same stem note on a later analysis of the same stems, and shows it again when the stems change', async () => {
    const note = ['Dedupe note.'];
    const f1 = {} as File;
    useStore.setState({ stems: { drums: { ...stemOf('drums', {} as AudioBuffer), file: f1 } } });
    runAnalysis(audio);
    jobs[0].resolve({ ...result(140), stemNotes: note });
    await tick();
    expect(useStore.getState().notice).toBe('Dedupe note.');
    useStore.getState().setNotice(null);
    runAnalysis(audio);
    jobs[1].resolve({ ...result(140), stemNotes: note });
    await tick();
    expect(useStore.getState().notice).toBeNull();
    useStore.setState({ stems: { drums: { ...stemOf('drums', {} as AudioBuffer), file: {} as File } } });
    runAnalysis(audio);
    jobs[2].resolve({ ...result(140), stemNotes: note });
    await tick();
    expect(useStore.getState().notice).toBe('Dedupe note.');
  });

  it('keeps a stem note to itself when the user dismissed a notice while the job ran (the dismissed warning does not come back as another)', async () => {
    useStore.getState().setNotice('Drums is 0:15 but the mix is 0:20.', 'warning');
    runAnalysis(audio);
    useStore.getState().dismissNotice();
    jobs[0].resolve({ ...result(140), stemNotes: ['The drums stem is too short compared with the mix; using the mix.'] });
    await tick();
    expect(useStore.getState().notice).toBeNull();
    expect(useStore.getState().analysisStatus).toEqual({ state: 'done' });
    // the suppressed note counts as shown: a later analysis of the same stems does not raise it either
    runAnalysis(audio);
    jobs[1].resolve({ ...result(140), stemNotes: ['The drums stem is too short compared with the mix; using the mix.'] });
    await tick();
    expect(useStore.getState().notice).toBeNull();
  });

  it('still shows the stem note when the dismissal happened before the job started', async () => {
    useStore.getState().setNotice('Old notice.', 'error');
    useStore.getState().dismissNotice();
    runAnalysis(audio);
    jobs[0].resolve({ ...result(140), stemNotes: ['Fresh note.'] });
    await tick();
    expect(useStore.getState().notice).toBe('Fresh note.');
  });

  it('still reports a failed analysis after a dismissal during the job', async () => {
    runAnalysis(audio);
    useStore.getState().dismissNotice();
    jobs[0].reject(new AnalysisError('failed', 'boom'));
    await tick();
    expect(useStore.getState().notice).toBe("Couldn't detect tempo. Type a BPM.");
  });
});
