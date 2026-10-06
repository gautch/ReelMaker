import { describe, it, expect, vi, afterEach } from 'vitest';
import { startAnalysis } from '../src/analysis/client';
import type { WorkerRequest } from '../src/analysis/protocol';
import type { AnalysisResult } from '../src/analysis/types';

type FakeBuffer = { duration: number; fail?: boolean };

class FakeOfflineContext {
  private src: { buffer: FakeBuffer | null; connect(): void; start(): void } = { buffer: null, connect() {}, start() {} };
  constructor(_channels: number, private length: number) {}
  createBufferSource() { return this.src; }
  startRendering() {
    if (this.src.buffer?.fail) return Promise.reject(new Error('render failed'));
    const data = new Float32Array(this.length);
    return Promise.resolve({ getChannelData: () => data });
  }
}

const sent: { req: WorkerRequest; transfer: Transferable[] }[] = [];
const workerNotes: string[] = [];

class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  postMessage(req: WorkerRequest, transfer: Transferable[]) {
    sent.push({ req, transfer });
    const result: AnalysisResult = {
      detected: { bpm: 120, offset: 0, confidence: 1, alternatives: [] },
      hits: { kick: [], snare: [], hat: [] }, sections: [], durationSec: 10, analysisMs: 1,
      energy: { rate: 1, t0: 0, low: new Float32Array(0), mid: new Float32Array(0), high: new Float32Array(0) },
      tempoSource: 'mix', stemLevels: {}, stemNotes: [...workerNotes],
    };
    setTimeout(() => this.onmessage?.({ data: { type: 'result', id: req.id, result } }), 0);
  }
  terminate() {}
}

vi.stubGlobal('OfflineAudioContext', FakeOfflineContext);
vi.stubGlobal('Worker', FakeWorker);

afterEach(() => { sent.length = 0; workerNotes.length = 0; });

const buf = (b: FakeBuffer) => b as unknown as AudioBuffer;

describe('startAnalysis', () => {
  it('sends no stems when called without them', async () => {
    await startAnalysis(buf({ duration: 10 }), () => undefined).promise;
    expect(sent[0].req.stems).toBeUndefined();
    expect(sent[0].transfer.length).toBe(1);
  });

  it('resamples and transfers each stem with the mix', async () => {
    await startAnalysis(buf({ duration: 10 }), () => undefined, undefined, { drums: buf({ duration: 10 }), bass: buf({ duration: 9 }) }).promise;
    const stems = sent[0].req.stems!;
    expect(stems.map((s) => s.id).sort()).toEqual(['bass', 'drums']);
    expect(stems.every((s) => s.sampleRate === 22050)).toBe(true);
    expect(stems.find((s) => s.id === 'bass')!.samples.length).toBe(9 * 22050);
    expect(sent[0].transfer.length).toBe(3);
  });

  it('drops a stem that fails to convert and reports it in the stem notes', async () => {
    workerNotes.push('From the worker.');
    const r = await startAnalysis(buf({ duration: 10 }), () => undefined, undefined, { drums: buf({ duration: 10 }), bass: buf({ duration: 10, fail: true }) }).promise;
    expect(sent[0].req.stems!.map((s) => s.id)).toEqual(['drums']);
    expect(sent[0].transfer.length).toBe(2);
    expect(r.stemNotes.length).toBe(2);
    expect(r.stemNotes[0].toLowerCase()).toContain('bass stem');
    expect(r.stemNotes[1]).toBe('From the worker.');
  });

  it('still fails when the mix cannot be converted', async () => {
    await expect(startAnalysis(buf({ duration: 10, fail: true }), () => undefined, undefined, { drums: buf({ duration: 10 }) }).promise).rejects.toThrow('render failed');
  });
});
