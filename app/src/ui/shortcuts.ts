export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }
export interface TargetLike { tagName?: string; isContentEditable?: boolean }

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

export type MarkerShortcut = 'drop' | 'prev' | 'next' | 'delete' | 'deselect';

export function markerShortcut(e: KeyLike): MarkerShortcut | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === 'm' || e.key === 'M') return e.altKey ? null : 'drop';
  if (e.key === '[') return 'prev';
  if (e.key === ']') return 'next';
  if (e.key === 'Delete') return 'delete';
  if (e.key === 'Escape') return 'deselect';
  return null;
}
