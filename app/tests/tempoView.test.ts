import { describe, it, expect } from 'vitest';
import { confidenceState, stageLabel, overallProgress, LOW_CONFIDENCE } from '../src/ui/panels/tempoView';

describe('confidenceState', () => {
  it('maps confidence and user edits to a status', () => {
    expect(confidenceState(null, false)).toBe('none');
    expect(confidenceState(0.9, false)).toBe('ok');
    expect(confidenceState(LOW_CONFIDENCE - 0.01, false)).toBe('low');
    expect(confidenceState(0.2, true)).toBe('user');
    expect(confidenceState(null, true)).toBe('user');
  });
});

describe('progress helpers', () => {
  it('labels stages', () => {
    expect(stageLabel('spectrum')).toBe('Reading audio');
    expect(stageLabel('stems')).toBe('Reading stems');
    expect(stageLabel('tempo')).toBe('Finding tempo');
    expect(stageLabel('hits')).toBe('Finding drum hits');
    expect(stageLabel('sections')).toBe('Finding sections');
  });
  it('combines stage progress into 0..1', () => {
    expect(overallProgress('spectrum', 0)).toBe(0);
    expect(overallProgress('spectrum', 1)).toBeCloseTo(0.7, 10);
    expect(overallProgress('tempo', 0.5)).toBeCloseTo(0.75, 10);
    expect(overallProgress('sections', 1)).toBeCloseTo(1, 10);
  });
  it('makes room for the stems stage only when stems are loaded', () => {
    expect(overallProgress('spectrum', 1, true)).toBeCloseTo(0.4, 10);
    expect(overallProgress('stems', 0, true)).toBeCloseTo(0.4, 10);
    expect(overallProgress('stems', 1, true)).toBeCloseTo(0.7, 10);
    expect(overallProgress('tempo', 0.5, true)).toBeCloseTo(0.75, 10);
    expect(overallProgress('sections', 1, true)).toBeCloseTo(1, 10);
  });
});
