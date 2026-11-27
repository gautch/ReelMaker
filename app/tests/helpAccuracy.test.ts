import { describe, it, expect } from 'vitest';
import { FAQ, HELP_TOPICS } from '../src/help/content';
import type { HelpBlock, HelpTopicId } from '../src/help/types';
import { layouts } from '../src/layouts/registry';
import { typefaces } from '../src/layouts/typefaces';
import { STEM_LABELS } from '../src/model/stems';
import { CUT_TRIGGERS, ORDERS, PLAYBACKS } from '../src/ui/panels/cutsLabels';
import { CURVES, DIALS, PRESETS, SOURCES, TEXT_SWAP_MODES } from '../src/ui/panels/direct/labels';
import { helpKeyAction, historyShortcut, markerShortcut, type KeyLike } from '../src/ui/shortcuts';
import { MARKER_TYPES, RANGE_LABEL } from '../src/ui/timeline/markerLabels';

const blockText = (b: HelpBlock): string =>
  b.kind === 'p' || b.kind === 'note' ? b.text : b.kind === 'table' ? [...b.columns, ...b.rows.flat()].join('\n') : b.items.join('\n');
const topicText = (id: HelpTopicId): string => HELP_TOPICS.find((t) => t.id === id)!.blocks.map(blockText).join('\n');
const faqText = (id: string): string => FAQ.find((f) => f.id === id)!.answer.map(blockText).join('\n');
const names = (xs: readonly { label: string }[]) => xs.map((x) => x.label);
const mentionsAll = (id: HelpTopicId, labels: readonly string[]) => {
  const text = topicText(id);
  for (const l of labels) expect(text, `${id} topic names "${l}"`).toContain(l);
};

describe('help names the controls exactly as the UI does', () => {
  it('Getting started', () => mentionsAll('start', ['Choose audio file', '9:16', '16:9', '15s', '30s', '60s', 'Full', 'CLIP', 'Cut with clips', 'Subtle', 'Punchy', 'Heavy', 'Play', 'Export', 'Save', '?']));
  it('Audio tab', () => mentionsAll('audio', [
    'Choose audio file', 'Replace audio', 'CONFIDENCE', 'CHECK THE TEMPO', 'SET BY YOU', 'Half', 'Double', 'Set BPM', 'Apply',
    'Grid offset', 'Earlier', 'Later', 'Analysis', 'Re-analyze', 'Stems', 'Choose', 'Remove', 'Clear stems', ...Object.values(STEM_LABELS),
  ]));
  it('Layout tab', () => mentionsAll('layout', [...names(layouts), 'None', 'Bars', 'Mirror', 'Oscilloscope', 'Dots', 'Radial', 'Position']));
  it('Text tab', () => mentionsAll('text', ['Small caps line', 'Track title', 'Artist', 'Tempo', 'Key', 'Show tempo and key', 'Alternate lines', 'Text swap', 'Next line', ...names(typefaces)]));
  it('Background tab', () => mentionsAll('background', [
    'Choose files', 'Tags', 'In (s)', 'Out (s)', 'Remove from bin', 'Reset focus', 'Cut with clips', 'Add all clips', 'Clear pool',
    'Cut every', 'Minimum gap', 'Order', 'Playback', 'Re-shuffle', 'Direction', 'Flip direction', 'Flip every', 'FLIPS',
    ...names(CUT_TRIGGERS), ...names(ORDERS), ...names(PLAYBACKS),
  ]));
  it('Style tab', () => mentionsAll('style', ['Accent', 'Text colour', 'Waveform height', 'Rest', 'Peak', 'Reset', 'Waveform source', 'Mix', 'Adjust', 'Darken', 'Text size', 'Position', 'Override for 9:16', 'OVERRIDE']));
  it('Direct tab', () => mentionsAll('direct', [
    ...names(PRESETS), 'CUSTOM', ...names(DIALS), 'Source', ...names(SOURCES), 'Amount', 'Release', 'Advanced', ...names(CURVES),
    'Attack', 'Threshold', 'Invert', '+ Add source', 'Remove', 'Text swap', ...names(TEXT_SWAP_MODES),
  ]));
  it('Export tab', () => mentionsAll('export', ['Clip', 'Shapes', '9:16', '16:9', '1080 x 1920', '1920 x 1080', 'File name', 'Quality', '30 fps', '60 fps', 'Fade out', 'Export', 'Cancel', 'Fast video decode']));
  it('Timeline and markers', () => mentionsAll('timeline', [
    'MIX', 'GRID', 'None', 'Bars', 'Beats', 'CLIP', 'SECTIONS', 'CUTS', 'FLIPS', 'KICK', 'SNARE', 'HATS', 'Mute', 'MARKERS', 'Stems',
    'Zoom in', 'Zoom out', 'Fit', 'Play', 'Pause', 'Section start', 'Previous marker', 'Next marker', 'Type', 'State', 'Alt',
    'Use detected sections', 'Delete', ...names(MARKER_TYPES), ...Object.values(RANGE_LABEL),
  ]));
});

describe('keyboard shortcuts table', () => {
  const table = HELP_TOPICS.find((t) => t.id === 'shortcuts')!.blocks.find((b) => b.kind === 'table');
  const keys = table && table.kind === 'table' ? table.rows.map((r) => r[0]) : [];
  const k = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
  it('lists every key the handlers use', () => {
    for (const cell of ['Space', 'Left / Right arrow', 'Shift + Left / Right arrow', 'M', '[ and ]', 'Delete', 'Esc', 'Ctrl + Z', 'Ctrl + Shift + Z or Ctrl + Y', '?']) expect(keys).toContain(cell);
  });
  it('agrees with the marker, history and help key rules', () => {
    expect(markerShortcut(k('m'))).toBe('drop');
    expect(markerShortcut(k('M', { shiftKey: true }))).toBe('drop');
    expect(markerShortcut(k('['))).toBe('prev');
    expect(markerShortcut(k(']'))).toBe('next');
    expect(markerShortcut(k('Delete'))).toBe('delete');
    expect(markerShortcut(k('Escape'))).toBe('deselect');
    expect(historyShortcut(k('z', { ctrlKey: true }))).toBe('undo');
    expect(historyShortcut(k('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(k('y', { ctrlKey: true }))).toBe('redo');
    expect(historyShortcut(k('z', { metaKey: true }))).toBe('undo');
    const open = { exporting: false, relinkOpen: false, helpOpen: true };
    expect(helpKeyAction(k('?', { shiftKey: true }), null, open)).toBe('toggle');
    expect(helpKeyAction(k('Escape'), null, open)).toBe('close');
  });
});

describe('FAQ', () => {
  it('has the starter set from the spec, in order', () => {
    expect(FAQ.map((f) => f.id)).toEqual(['export-time', 'slow-path', 'files-browsers', 'where-files', 'uploads', 'tempo-off', 'markers-ranges', 'undo', 'restore', 'moved-files', 'lyrics-start', 'lyrics-timing', 'export-fails', 'lyrics-slow', 'green-screen', 'website-storage']);
  });
  it('quotes the export report and names the slow-path reasons', () => {
    expect(faqText('export-time')).toContain('Fast video decode: N of M clips');
    expect(faqText('export-time')).toContain('Seek path');
    for (const w of ['H.264', 'MP4', 'MOV', 'WebM', 'HEVC', 'rotated', 'edit list', 'fragmented']) expect(faqText('slow-path')).toContain(w);
  });
  it('states the undo limits and the draft rules', () => {
    for (const w of ['100', 'stems', 'background bin', 'In and Out', 'project name', 'export settings']) expect(faqText('undo')).toContain(w);
    for (const w of ['Restore your last session?', 'Restore', 'Discard', '14 days']) expect(faqText('restore')).toContain(w);
    for (const w of ['Relink files', 'Locate folder', 'Pick file', 'Skip', 'Use a different track', 'Open project', 'Allow access']) expect(faqText('moved-files')).toContain(w);
  });
});

describe('release additions', () => {
  const rows: [string, string[]][] = [
    ['lyrics-start', ['Click Lyrics next to the project name', 'Import LRC', 'Add line at playhead']],
    ['lyrics-timing', ['Lyrics lane', 'Alt', 'Split', 'Merge']],
    ['export-fails', ['Chrome', 'Edge', 'Opera', 'folder']],
    ['lyrics-slow', ['keep', 'visible', '9:16', '16:9']],
    ['green-screen', ['green', 'glow', 'black', 'Screen', 'Darken', 'pick Off under Reaction', 'Flash', 'Breakdown', 'Spotlight', 'Blackout', 'fade']],
    ['website-storage', ['browser', 'Save', 'project file']],
    ['files-browsers', ['Chrome or Edge on a desktop or laptop', 'Opera']],
  ];
  for (const [id, words] of rows) {
    it(`FAQ ${id}`, () => {
      for (const w of words) expect(faqText(id), `${id} names "${w}"`).toContain(w);
    });
  }
  it('Motion pairs Lead-in with Overlap', () => mentionsAll('motion', ['Lead-in', 'pair it with Overlap']));
});

describe('first-use additions', () => {
  it('Getting started covers the analysis wait and the header', () => mentionsAll('start', [
    'Reading audio', 'Finding tempo', 'Finding drum hits', 'Finding sections', 'Done in', 'Open', 'Save as', 'Undo', 'Redo', 'OFFLINE', 'NOMINAL', 'Help',
  ]));
  it('Timeline and markers has a colour key', () => {
    const t = HELP_TOPICS.find((x) => x.id === 'timeline')!;
    const key = t.blocks.find((b) => b.kind === 'table' && b.columns[0] === 'Colour');
    expect(key && key.kind === 'table' ? key.rows.map((r) => r[0]) : []).toEqual([
      'Red line', 'Pale blue area, blue bar', 'Black and grey waveform', 'SECTIONS', 'Drum lanes', 'CUTS and FLIPS', 'Point markers', 'Range markers', 'Section markers', 'Faded markers',
    ]);
  });
  it('states the fast-path formats and the edit list rule', () => {
    for (const w of ['M4V', 'unusual edit list']) expect(faqText('slow-path')).toContain(w);
  });
});

