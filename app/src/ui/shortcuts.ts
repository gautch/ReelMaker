export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; repeat?: boolean }
export interface TargetLike { tagName?: string; isContentEditable?: boolean; type?: string }

export function historyShortcut(e: KeyLike): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !e.shiftKey) return 'redo';
  return null;
}

/** Keyboard shortcuts are ignored while a text field or input has focus. */
export function isTextEntry(el: TargetLike | null | undefined): boolean {
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const NON_TEXT_INPUTS = new Set(['color', 'checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'image']);

/** Where a text field keeps its own undo: text-like inputs, text areas and contenteditable (not selects or non-text inputs). */
export function isTextUndoTarget(el: TargetLike | null | undefined): boolean {
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  return tag === 'INPUT' && !NON_TEXT_INPUTS.has((el.type ?? '').toLowerCase());
}

/** The app-wide undo/redo key action, or null in a text field or while the Relink dialog is open (blocked). */
export function historyKeyAction(e: KeyLike, target: TargetLike | null | undefined, blocked: boolean): 'undo' | 'redo' | null {
  const action = historyShortcut(e);
  return !action || blocked || isTextUndoTarget(target) ? null : action;
}

export type MarkerShortcut = 'drop' | 'prev' | 'next' | 'delete' | 'deselect';

export function markerShortcut(e: KeyLike): MarkerShortcut | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === 'm' || e.key === 'M') return e.altKey || e.repeat ? null : 'drop'; // holding M must not spawn a burst
  if (e.key === '[') return 'prev';
  if (e.key === ']') return 'next';
  if (e.key === 'Delete') return 'delete';
  if (e.key === 'Escape') return 'deselect';
  return null;
}

export interface HelpKeyState { exporting: boolean; relinkOpen: boolean; helpOpen: boolean }

/**
 * The Help drawer keys: ? toggles it, Escape closes it. Both are ignored in text entry and while the Relink dialog is
 * open; ? also with Ctrl, Cmd or Alt (Shift is how ? is typed), when the key repeats and during an export.
 */
export function helpKeyAction(e: KeyLike, target: TargetLike | null | undefined, s: HelpKeyState): 'toggle' | 'close' | null {
  if (s.relinkOpen || isTextEntry(target)) return null;
  if (e.key === '?') return e.ctrlKey || e.metaKey || e.altKey || e.repeat || s.exporting ? null : 'toggle';
  if (e.key === 'Escape') return s.helpOpen ? 'close' : null;
  return null;
}
