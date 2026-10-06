import { describe, it, expect } from 'vitest';
import { countingStream } from '../src/export/countingStream';
import { formatBytes, formatExportProgress } from '../src/export/progress';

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

describe('formatBytes', () => {
  it('uses 1024-based units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12.4 MB');
    expect(formatBytes(2.35 * 1024 ** 3)).toBe('2.35 GB');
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
  it('omits size and remaining when unknown', () => {
    const s = formatExportProgress({ ...base, bytes: null, remainingSec: null });
    expect(s).not.toContain('MB');
    expect(s).not.toContain('left');
  });
});
