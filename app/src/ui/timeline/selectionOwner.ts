// The marker lane and the Intensity lane each keep their own selection and each listens for Delete. Whoever was clicked last owns the
// keys, so one key press never deletes a selected range and a selected marker together.

export type SelectionOwner = 'marker' | 'range' | null;

let owner: SelectionOwner = null;
export const claimSelection = (o: SelectionOwner): void => { owner = o; };
export const selectionOwner = (): SelectionOwner => owner;

/** The marker lane may delete unless a range owns the selection. */
export const markerDeleteAllowed = (o: SelectionOwner): boolean => o !== 'range';

/** What a key press means for the selected intensity range, or null when it is not the range's key press. */
export function intensityKeyAction(
  e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  c: { selected: boolean; textEntry: boolean; exporting: boolean; relink: boolean; owner: SelectionOwner },
): 'delete' | 'deselect' | null {
  if (!c.selected || c.textEntry || c.exporting || c.relink || c.owner === 'marker') return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Delete' || e.key === 'Backspace') return 'delete';
  if (e.key === 'Escape') return 'deselect';
  return null;
}
