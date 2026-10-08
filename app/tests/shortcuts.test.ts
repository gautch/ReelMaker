import { describe, it, expect } from 'vitest';
import { historyShortcut, isTextEntry, markerShortcut } from '../src/ui/shortcuts';
import { historyButton } from '../src/ui/historyLabels';
import { EMPTY_HISTORY } from '../src/state/history';
import { defaultProject } from '../src/model/types';

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe('history shortcuts', () => {
  it('maps Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (and Cmd)', () => {
    expect(historyShortcut(key('z', { ctrlKey: true }))).toBe('undo');
    expect(historyShortcut(key('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(key('y', { ctrlKey: true }))).toBe('redo');
    expect(historyShortcut(key('z', { metaKey: true }))).toBe('undo');
    expect(historyShortcut(key('z'))).toBeNull();
    expect(historyShortcut(key('z', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(historyShortcut(key('x', { ctrlKey: true }))).toBeNull();
  });
  it('treats inputs, text areas, selects and contenteditable as text entry', () => {
    expect(isTextEntry({ tagName: 'INPUT' })).toBe(true);
    expect(isTextEntry({ tagName: 'textarea' })).toBe(true);
    expect(isTextEntry({ tagName: 'SELECT' })).toBe(true);
    expect(isTextEntry({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTextEntry({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntry({ tagName: 'CANVAS' })).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});

describe('historyButton', () => {
  it('shows the count, greys out at zero and names the step in the tooltip', () => {
    expect(historyButton('undo', EMPTY_HISTORY)).toEqual({ text: 'Undo 0', title: 'Undo', disabled: true });
    const h = { ...EMPTY_HISTORY, past: [{ project: defaultProject }, { project: defaultProject, label: 'Moved marker' }], future: [{ project: defaultProject }] };
    expect(historyButton('undo', h)).toEqual({ text: 'Undo 2', title: 'Undo: Moved marker', disabled: false });
    expect(historyButton('redo', h)).toEqual({ text: 'Redo 1', title: 'Redo', disabled: false });
  });
});

describe('marker shortcuts', () => {
  it('maps M, [, ], Delete and Escape, ignoring Ctrl, Cmd and Alt+M', () => {
    expect(markerShortcut(key('m'))).toBe('drop');
    expect(markerShortcut(key('M', { shiftKey: true }))).toBe('drop');
    expect(markerShortcut(key('m', { altKey: true }))).toBeNull();
    expect(markerShortcut(key('['))).toBe('prev');
    expect(markerShortcut(key(']'))).toBe('next');
    expect(markerShortcut(key('Delete'))).toBe('delete');
    expect(markerShortcut(key('Escape'))).toBe('deselect');
    expect(markerShortcut(key('m', { ctrlKey: true }))).toBeNull();
    expect(markerShortcut(key('Delete', { metaKey: true }))).toBeNull();
    expect(markerShortcut(key('x'))).toBeNull();
  });
});
