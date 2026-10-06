import { describe, it, expect } from 'vitest';
import { effectiveWaveSource, peaksForWaveform, waveSourceOptions } from '../src/audio/waveSource';
import type { Peaks } from '../src/audio/peaks';

const mix: Peaks = { data: new Float32Array([0.5, 0.6]), perSecond: 100 };
const bass: Peaks = { data: new Float32Array([0.1, 0.2]), perSecond: 100 };
const drums: Peaks = { data: new Float32Array([0.9, 0.0]), perSecond: 100 };

describe('peaksForWaveform', () => {
  it('returns the mix peaks for mix', () => {
    expect(peaksForWaveform('mix', mix, { bass: { peaks: bass } })).toBe(mix);
  });
  it('returns the loaded stem peaks (same object)', () => {
    expect(peaksForWaveform('bass', mix, { bass: { peaks: bass }, drums: { peaks: drums } })).toBe(bass);
    expect(peaksForWaveform('drums', mix, { bass: { peaks: bass }, drums: { peaks: drums } })).toBe(drums);
  });
  it('falls back to the same mix object when the stem is not loaded', () => {
    expect(peaksForWaveform('vocals', mix, { bass: { peaks: bass } })).toBe(mix);
    expect(peaksForWaveform('bass', mix, {})).toBe(mix);
  });
});

describe('effectiveWaveSource', () => {
  it('keeps mix and loaded stems, falls back to mix for unloaded stems', () => {
    expect(effectiveWaveSource('mix', { bass: { peaks: bass } })).toBe('mix');
    expect(effectiveWaveSource('bass', { bass: { peaks: bass } })).toBe('bass');
    expect(effectiveWaveSource('other', { bass: { peaks: bass } })).toBe('mix');
  });
});

describe('waveSourceOptions', () => {
  it('lists Mix then the loaded stems in stem order', () => {
    expect(waveSourceOptions({})).toEqual([{ id: 'mix', label: 'Mix' }]);
    expect(waveSourceOptions({ other: { peaks: mix }, drums: { peaks: drums } })).toEqual([
      { id: 'mix', label: 'Mix' }, { id: 'drums', label: 'Drums' }, { id: 'other', label: 'Other' },
    ]);
  });
});
