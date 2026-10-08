import { useEffect } from 'react';
import { useStore } from '../state/store';
import { historyShortcut, isTextEntry } from './shortcuts';

/** Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, from any tab; text fields keep their own undo. */
export function useHistoryShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyShortcut(e);
      if (!action || isTextEntry(e.target as HTMLElement | null)) return;
      e.preventDefault();
      const s = useStore.getState();
      if (action === 'undo') s.undo(); else s.redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
