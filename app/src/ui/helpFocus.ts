export const HELP_BUTTON_ID = 'help-button';
export const HELP_DRAWER_ID = 'help-drawer';

export interface FocusTarget { isConnected: boolean }

/**
 * Where focus goes when the Help drawer closes. After a pointer close: nowhere (the page keeps it, so Space and the
 * marker keys keep working). After a keyboard close: the control that had focus when Help opened, while it is still on
 * the page and is not the page body; else the header Help button; else nowhere.
 */
export function focusAfterClose<T extends FocusTarget>(returnFocus: boolean, opener: T | null, body: unknown, helpButton: T | null): T | null {
  if (!returnFocus) return null;
  if (opener && opener !== body && opener.isConnected) return opener;
  return helpButton && helpButton.isConnected ? helpButton : null;
}

/**
 * A key Help acted on goes no further: the Escape that closes Help must not also deselect the marker in the Markers
 * lane. helpKeyAction already returns null in text fields and while the Relink dialog is open, so their Escape is untouched.
 */
export function helpKeyStopsOthers(action: 'toggle' | 'close' | null): boolean {
  return action !== null;
}

/** The topic the drawer shows: the asked-for one when it exists, else the start topic. */
export function shownHelpTopic<T extends string>(topic: string, known: readonly T[]): T | 'start' {
  return (known as readonly string[]).includes(topic) ? (topic as T) : 'start';
}
