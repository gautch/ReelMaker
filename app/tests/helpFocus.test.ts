import { describe, it, expect } from 'vitest';
import { HELP_BUTTON_ID, HELP_DRAWER_ID, focusAfterClose, helpKeyStopsOthers, shownHelpTopic } from '../src/ui/helpFocus';
import { helpKeyAction } from '../src/ui/shortcuts';

const el = (isConnected = true) => ({ isConnected });
const body = el();

describe('focusAfterClose', () => {
  it('a pointer close moves focus nowhere (Space and the marker keys keep working)', () => {
    expect(focusAfterClose(false, el(), body, el())).toBeNull();
  });
  it('a keyboard close returns focus to the control that opened Help', () => {
    const opener = el();
    expect(focusAfterClose(true, opener, body, el())).toBe(opener);
  });
  it('falls back to the Help button when the opener was the page body or has gone', () => {
    const button = el();
    expect(focusAfterClose(true, body, body, button)).toBe(button);
    expect(focusAfterClose(true, el(false), body, button)).toBe(button);
    expect(focusAfterClose(true, null, body, button)).toBe(button);
  });
  it('returns null when nothing is left to focus', () => {
    expect(focusAfterClose(true, null, body, null)).toBeNull();
    expect(focusAfterClose(true, el(false), body, el(false))).toBeNull();
  });
  it('uses stable element ids', () => {
    expect(HELP_BUTTON_ID).toBe('help-button');
    expect(HELP_DRAWER_ID).toBe('help-drawer');
  });
});

describe('helpKeyStopsOthers', () => {
  const key = (k: string) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: k === '?', altKey: false });
  const btn = { tagName: 'BUTTON' };
  it('an Escape that closes Help is not also a Markers lane deselect', () => {
    expect(helpKeyStopsOthers(helpKeyAction(key('Escape'), btn, { exporting: false, relinkOpen: false, helpOpen: true }))).toBe(true);
  });
  it('an Escape while Help is closed reaches the Markers lane', () => {
    expect(helpKeyStopsOthers(helpKeyAction(key('Escape'), btn, { exporting: false, relinkOpen: false, helpOpen: false }))).toBe(false);
  });
  it('yields to the Relink dialog and to text fields', () => {
    expect(helpKeyStopsOthers(helpKeyAction(key('Escape'), btn, { exporting: false, relinkOpen: true, helpOpen: true }))).toBe(false);
    expect(helpKeyStopsOthers(helpKeyAction(key('Escape'), { tagName: 'INPUT' }, { exporting: false, relinkOpen: false, helpOpen: true }))).toBe(false);
  });
  it('a ? that toggles Help is consumed', () => {
    expect(helpKeyStopsOthers(helpKeyAction(key('?'), btn, { exporting: false, relinkOpen: false, helpOpen: false }))).toBe(true);
    expect(helpKeyStopsOthers(null)).toBe(false);
  });
});

describe('shownHelpTopic', () => {
  const ids = ['start', 'audio', 'faq'];
  it('shows a known topic', () => {
    expect(shownHelpTopic('audio', ids)).toBe('audio');
    expect(shownHelpTopic('faq', ids)).toBe('faq');
  });
  it('falls back to the start topic for an unknown id', () => {
    expect(shownHelpTopic('nope', ids)).toBe('start');
    expect(shownHelpTopic('', ids)).toBe('start');
  });
});
