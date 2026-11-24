import { describe, it, expect } from 'vitest';
import { claimSelection, intensityKeyAction, markerDeleteAllowed, selectionOwner } from '../src/ui/timeline/selectionOwner';

const key = (k: string, o: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...o });
const ctx = (o: Partial<Parameters<typeof intensityKeyAction>[1]> = {}) => ({ selected: true, textEntry: false, exporting: false, relink: false, owner: 'range' as const, ...o });

describe('intensityKeyAction', () => {
  it('deletes on Delete and Backspace and deselects on Escape when a range is selected', () => {
    expect(intensityKeyAction(key('Delete'), ctx())).toBe('delete');
    expect(intensityKeyAction(key('Backspace'), ctx())).toBe('delete');
    expect(intensityKeyAction(key('Escape'), ctx())).toBe('deselect');
  });
  it('does nothing without a selection, in a text field, while exporting or in the relink dialog', () => {
    for (const o of [{ selected: false }, { textEntry: true }, { exporting: true }, { relink: true }]) {
      expect(intensityKeyAction(key('Delete'), ctx(o))).toBeNull();
    }
  });
  it('does nothing when a marker owns the selection, so one key press never deletes both', () => {
    expect(intensityKeyAction(key('Delete'), ctx({ owner: 'marker' }))).toBeNull();
    expect(intensityKeyAction(key('Delete'), ctx({ owner: null }))).toBe('delete');
  });
  it('ignores keys with Ctrl, Cmd or Alt held and other keys', () => {
    expect(intensityKeyAction(key('Backspace', { ctrlKey: true }), ctx())).toBeNull();
    expect(intensityKeyAction(key('Delete', { metaKey: true }), ctx())).toBeNull();
    expect(intensityKeyAction(key('Delete', { altKey: true }), ctx())).toBeNull();
    expect(intensityKeyAction(key('a'), ctx())).toBeNull();
  });
});

describe('selection owner', () => {
  it('tracks who clicked last, and a marker may delete unless a range owns the selection', () => {
    claimSelection('range');
    expect(selectionOwner()).toBe('range');
    expect(markerDeleteAllowed(selectionOwner())).toBe(false);
    claimSelection('marker');
    expect(markerDeleteAllowed(selectionOwner())).toBe(true);
    claimSelection(null);
    expect(markerDeleteAllowed(selectionOwner())).toBe(true);
  });
});
