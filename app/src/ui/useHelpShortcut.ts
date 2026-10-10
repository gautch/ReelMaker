import { useEffect } from 'react';
import { useStore } from '../state/store';
import { useProjectFlow } from './projectActions';
import { helpKeyAction } from './shortcuts';
import { helpKeyStopsOthers } from './helpFocus';

/**
 * ? opens or closes the Help drawer and Escape closes it (rules in helpKeyAction). The listener runs in the capture
 * phase on the window, before the Timeline and Markers lane listeners, and stops a key it acted on, so the Escape that
 * closes Help does not also deselect a marker. It yields to text fields and to the Relink dialog (its own Escape).
 */
export function useHelpShortcut(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const action = helpKeyAction(e, e.target as HTMLElement | null, { exporting: s.exporting, relinkOpen: useProjectFlow.getState().relink !== null, helpOpen: s.helpOpen });
      if (helpKeyStopsOthers(action)) { e.preventDefault(); e.stopPropagation(); }
      if (action === 'toggle') s.toggleHelp();
      else if (action === 'close') s.closeHelp();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
