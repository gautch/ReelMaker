import type { FaqEntry, HelpTopic } from './types';

// Help and FAQ text: plain ASCII strings, no markup. The Help drawer renders the blocks; FAQ is exported on its own so
// the home page can reuse it. Checked by tests/helpContent.test.ts.

export const HELP_TOPICS: HelpTopic[] = [
  { id: 'start', title: 'Getting started', blocks: [{ kind: 'p', text: 'Reel Maker turns a finished track into a short promo video in 9:16 or 16:9, right here in your browser.' }] },
  { id: 'audio', tab: 'audio', title: 'Audio tab', blocks: [{ kind: 'p', text: 'Load your song here. The beat grid, the drum lanes, the sections and the reactions all come from it.' }] },
  { id: 'layout', tab: 'layout', title: 'Layout tab', blocks: [{ kind: 'p', text: 'Choose how the text and the waveform sit on the picture.' }] },
  { id: 'text', tab: 'text', title: 'Text tab', blocks: [{ kind: 'p', text: 'The words on the video.' }] },
  { id: 'background', tab: 'background', title: 'Background tab', blocks: [{ kind: 'p', text: 'Your own pictures and video clips behind the text.' }] },
  { id: 'style', tab: 'style', title: 'Style tab', blocks: [{ kind: 'p', text: 'Colours, the waveform height and the overall look.' }] },
  { id: 'direct', tab: 'direct', title: 'Direct tab', blocks: [{ kind: 'p', text: 'Reactions make the picture move with the music.' }] },
  { id: 'export', tab: 'export', title: 'Export tab', blocks: [{ kind: 'p', text: 'Render the clip to MP4 files on your computer.' }] },
  { id: 'timeline', title: 'Timeline and markers', blocks: [{ kind: 'p', text: 'The timeline under the preview shows the whole song and your markers.' }] },
  { id: 'shortcuts', title: 'Keyboard shortcuts', blocks: [{ kind: 'table', columns: ['Key', 'What it does'], rows: [['?', 'Open or close Help']] }] },
  { id: 'faq', title: 'FAQ', blocks: [{ kind: 'p', text: 'Short answers to common questions.' }] },
];

export const FAQ: FaqEntry[] = [
  { id: 'uploads', question: 'Is anything uploaded?', answer: [{ kind: 'p', text: 'No. The app runs entirely in your browser and your files stay on this computer.' }] },
];
