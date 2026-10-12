import { describe, it, expect } from 'vitest';
import { countingStream } from '../src/export/countingStream';
import { clock, formatBytes, formatExportCancelled, formatExportDone, formatExportProgress, withDecodeReport } from '../src/export/progress';

function sink() {
  const calls: unknown[] = [];
  return { calls, async write(c: unknown) { calls.push(c); }, async close() { calls.push('close'); }, async abort() { calls.push('abort'); } };
}

describe('countingStream', () => {
  it('forwards writes and tracks the file size by position', async () => {
    const s = sink(); const w = countingStream(s);
    await w.write({ type: 'write', data: new Uint8Array(100), position: 0 });
    await w.write({ type: 'write', data: new Uint8Array(50), position: 100 });
    expect(w.bytes).toBe(150);
    await w.write({ type: 'write', data: new Uint8Array(10), position: 20 }); // a patch inside the file
    expect(w.bytes).toBe(150);
    expect(s.calls).toHaveLength(3);
  });
  it('sums plain chunks and forwards close and abort', async () => {
    const s = sink(); const w = countingStream(s);
    await w.write(new Uint8Array(7)); await w.write(new Uint8Array(5));
    expect(w.bytes).toBe(12);
    await w.close(); await w.abort();
    expect(s.calls.slice(-2)).toEqual(['close', 'abort']);
  });
});

describe('countingStream sizes and identity', () => {
  it('measures Blob, ArrayBuffer, DataView and size-only data', async () => {
    const w = countingStream(sink());
    await w.write({ type: 'write', data: new Blob([new Uint8Array(10)]), position: 0 });
    expect(w.bytes).toBe(10);
    await w.write({ type: 'write', data: new ArrayBuffer(5), position: 10 });
    expect(w.bytes).toBe(15);
    await w.write({ type: 'write', data: new DataView(new ArrayBuffer(3)), position: 15 });
    expect(w.bytes).toBe(18);
    await w.write({ type: 'write', data: { size: 4 }, position: 18 });
    expect(w.bytes).toBe(22);
  });
  it('keeps instanceof and private-field methods working through the Proxy', async () => {
    class Stream {
      #n = 0;
      async write(c: unknown) { this.#n += (c as Uint8Array).byteLength; }
      async close() { /* nothing */ }
      async abort() { /* nothing */ }
      get total() { return this.#n; }
    }
    const inner = new Stream();
    const w = countingStream(inner);
    expect(w instanceof Stream).toBe(true);
    await w.write(new Uint8Array(9));
    expect(w.total).toBe(9);
    expect(w.bytes).toBe(9);
  });
});

describe('clock', () => {
  it('prints m:ss and h:mm:ss from one hour', () => {
    expect(clock(70)).toBe('1:10');
    expect(clock(59.9)).toBe('0:59');
    expect(clock(3599)).toBe('59:59');
    expect(clock(3600)).toBe('1:00:00');
    expect(clock(75 * 60)).toBe('1:15:00');
    expect(clock(-5)).toBe('0:00');
  });
});

describe('formatBytes', () => {
  it('uses 1024-based units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12.4 MB');
    expect(formatBytes(2.35 * 1024 ** 3)).toBe('2.35 GB');
  });
  it('rounds before choosing the unit at boundaries', () => {
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1048575)).toBe('1.0 MB');
    expect(formatBytes(1024 ** 3 - 1)).toBe('1.00 GB');
    expect(formatBytes(1024 ** 2)).toBe('1.0 MB');
  });
});

describe('formatExportProgress', () => {
  const base = { ratio: '9:16', frame: 4200, total: 14400, elapsedSec: 70, remainingSec: 150, bytes: 12.4 * 1024 * 1024 };
  it('shows frames, size, elapsed and remaining', () => {
    const s = formatExportProgress(base);
    expect(s).toContain('9:16');
    expect(s).toContain('frame 4,200 / 14,400');
    expect(s).toContain('12.4 MB');
    expect(s).toContain('elapsed 1:10');
    expect(s).toContain('about 2:30 left');
  });
  it('uses one format for hours and a thousands separator from a million', () => {
    const s = formatExportProgress({ ...base, frame: 1234567, total: 2000000, elapsedSec: 3725, remainingSec: 75 * 60 });
    expect(s).toContain('frame 1,234,567 / 2,000,000');
    expect(s).toContain('elapsed 1:02:05');
    expect(s).toContain('about 1:15:00 left');
  });
  it('shows the shape only with more than one ratio', () => {
    expect(formatExportProgress({ ...base, shapeIndex: 1, shapeCount: 2 })).toContain('shape 2 of 2');
    expect(formatExportProgress({ ...base, shapeIndex: 0, shapeCount: 1 })).not.toContain('shape');
    expect(formatExportProgress(base)).not.toContain('shape');
  });
  it('omits size and remaining when unknown', () => {
    const s = formatExportProgress({ ...base, bytes: null, remainingSec: null });
    expect(s).not.toContain('MB');
    expect(s).not.toContain('left');
  });
});

describe('formatExportDone', () => {
  it('names the file, the video length and the render time', () => {
    expect(formatExportDone({ names: ['song-9x16.mp4'], clipSec: 240, elapsedSec: 69.1, shapes: 1 }))
      .toBe('Exported song-9x16.mp4 to the folder you chose. Video length 4:00, rendered in 1:09.');
  });
  it('keeps one sentence for several shapes', () => {
    expect(formatExportDone({ names: ['a.mp4', 'b.mp4'], clipSec: 95, elapsedSec: 200, shapes: 2 }))
      .toBe('Exported a.mp4, b.mp4 to the folder you chose. Video length 1:35 each, rendered in 3:20.');
  });
  it('uses h:mm:ss over an hour', () => {
    expect(formatExportDone({ names: ['a.mp4'], clipSec: 3725, elapsedSec: 7300, shapes: 1 }))
      .toContain('Video length 1:02:05, rendered in 2:01:40.');
  });
});

describe('withDecodeReport', () => {
  it('appends the decode line to the finished notice', () => {
    expect(withDecodeReport('Exported a.mp4.', 'Fast video decode: 1 of 1 clip.')).toBe('Exported a.mp4. Fast video decode: 1 of 1 clip.');
    expect(withDecodeReport('Exported a.mp4.', null)).toBe('Exported a.mp4.');
  });
});

describe('formatExportCancelled', () => {
  it('says no file was kept when nothing had finished', () => {
    expect(formatExportCancelled([])).toBe('Export cancelled. No file was kept.');
  });
  it('names a finished shape that stays in the folder', () => {
    expect(formatExportCancelled(['track_9x16_30s.mp4'])).toBe('Export cancelled. The shape in progress was not kept; track_9x16_30s.mp4 was finished and stays in the folder.');
  });
  it('names several finished files', () => {
    expect(formatExportCancelled(['a.mp4', 'b.mp4'])).toBe('Export cancelled. The shape in progress was not kept; a.mp4, b.mp4 were finished and stay in the folder.');
  });
});
