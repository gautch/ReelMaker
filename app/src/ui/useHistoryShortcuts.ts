import { useEffect } from 'react';
import { useStore } from '../state/store';
import { useProjectFlow } from './projectActions';
import { historyKeyAction } from './shortcuts';

/** Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, from any tab (also on selects and non-text inputs); text fields keep their own undo; off while Relink is open. */
export function useHistoryShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyKeyAction(e, e.target as HTMLInputElement | null, useProjectFlow.getState().relink !== null);
      if (!action) return;
      e.preventDefault();
      const s = useStore.getState();
      if (action === 'undo') s.undo(); else s.redo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
