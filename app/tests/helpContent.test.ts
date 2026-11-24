import { describe, it, expect } from 'vitest';
import { FAQ, HELP_TOPICS } from '../src/help/content';
import {
  HELP_TAB_IDS, HELP_TABS_COMPLETE, HELP_TOPIC_IDS, checkHelpContent, helpAnchorId,
  type FaqEntry, type HelpBlock, type HelpTopic, type HelpTopicId,
} from '../src/help/types';
import type { TabId } from '../src/state/store';

const isTab = (id: HelpTopicId): id is TabId => (HELP_TAB_IDS as readonly string[]).includes(id);
const topics = (): HelpTopic[] => HELP_TOPIC_IDS.map((id): HelpTopic => (isTab(id)
  ? { id, title: `Topic ${id}`, tab: id, blocks: [{ kind: 'p', text: 'Text.' }] }
  : { id, title: `Topic ${id}`, blocks: [{ kind: 'p', text: 'Text.' }] }));
const faq = (): FaqEntry[] => [{ id: 'one', question: 'Why?', answer: [{ kind: 'p', text: 'Because.' }] }];
/** The fixture with the start topic's blocks replaced. */
const startWith = (blocks: HelpBlock[]): HelpTopic[] => topics().map((t) => (t.id === 'start' ? { ...t, blocks } : t));

describe('help content', () => {
  it('the real topics and FAQ pass every check', () => {
    expect(checkHelpContent(HELP_TOPICS, FAQ)).toEqual([]);
  });
  it('has one topic per id, in drawer order, and every tab has its topic', () => {
    expect(HELP_TOPICS.map((t) => t.id)).toEqual([...HELP_TOPIC_IDS]);
    for (const id of HELP_TAB_IDS) expect(HELP_TOPICS.find((t) => t.id === id)?.tab).toBe(id);
    expect(HELP_TABS_COMPLETE).toBe(true);
    expect(HELP_TOPIC_IDS).toEqual(['start', 'audio', 'layout', 'text', 'lyrics', 'textstyle', 'motion', 'background', 'style', 'direct', 'export', 'timeline', 'shortcuts', 'faq']);
  });
  it('has a FAQ with unique ids', () => {
    expect(FAQ.length).toBeGreaterThan(0);
    expect(new Set(FAQ.map((f) => f.id)).size).toBe(FAQ.length);
  });
  it('anchors are prefixed', () => {
    expect(helpAnchorId('audio')).toBe('help-audio');
    expect(helpAnchorId('faq-uploads')).toBe('help-faq-uploads');
  });
});

describe('checkHelpContent', () => {
  it('accepts a complete fixture', () => {
    expect(checkHelpContent(topics(), faq())).toEqual([]);
  });
  it('reports duplicate, unknown and missing topics', () => {
    const t = topics();
    expect(checkHelpContent([...t, { ...t[0] }], faq())).toContain('duplicate topic id start');
    expect(checkHelpContent([...t, { id: 'bogus' as HelpTopicId, title: 'X', blocks: [{ kind: 'p', text: 'x' }] }], faq())).toContain('unknown topic id bogus');
    expect(checkHelpContent(t.filter((x) => x.id !== 'direct'), faq())).toContain('missing topic direct');
  });
  it('requires tab topics to name their tab and other topics to name none', () => {
    const noTab = topics().map((x) => (x.id === 'audio' ? { ...x, tab: undefined } : x));
    expect(checkHelpContent(noTab, faq())).toContain('topic audio must have tab audio');
    const wrong = topics().map((x) => (x.id === 'start' ? { ...x, tab: 'audio' as const } : x));
    expect(checkHelpContent(wrong, faq())).toContain('topic start must have tab none');
  });
  it('reports empty titles, blocks, lists and items', () => {
    expect(checkHelpContent(topics().map((x) => (x.id === 'start' ? { ...x, title: '' } : x)), faq())).toContain('topic start title: empty text');
    expect(checkHelpContent(startWith([]), faq())).toContain('topic start has no blocks');
    expect(checkHelpContent(startWith([{ kind: 'p', text: ' ' }]), faq())).toContain('topic start block 1: empty text');
    expect(checkHelpContent(startWith([{ kind: 'steps', items: [] }]), faq())).toContain('topic start block 1: empty list');
    expect(checkHelpContent(startWith([{ kind: 'bullets', items: ['a', ''] }]), faq())).toContain('topic start block 1 item 2: empty text');
    expect(checkHelpContent(startWith([{ kind: 'note', text: 'ok' }, { kind: 'note', text: '' }]), faq())).toContain('topic start block 2: empty text');
  });
  it('checks tables: rows, columns and cell counts', () => {
    expect(checkHelpContent(startWith([{ kind: 'table', columns: ['Key', 'Action'], rows: [['Space']] }]), faq())).toContain('topic start block 1 row 1: 1 cells for 2 columns');
    expect(checkHelpContent(startWith([{ kind: 'table', columns: ['Key'], rows: [] }]), faq())).toContain('topic start block 1: table has no rows');
    expect(checkHelpContent(startWith([{ kind: 'table', columns: [], rows: [] }]), faq())).toContain('topic start block 1: table has no columns');
    expect(checkHelpContent(startWith([{ kind: 'table', columns: ['Key', ''], rows: [['a', '']] }]), faq())).toEqual(expect.arrayContaining([
      'topic start block 1 column 2: empty text', 'topic start block 1 row 1 cell 2: empty text',
    ]));
    expect(checkHelpContent(startWith([{ kind: 'table', columns: ['Key', 'Action'], rows: [['Space', 'Play']] }]), faq())).toEqual([]);
  });
  it('allows plain ASCII text only, with no markup', () => {
    expect(checkHelpContent(startWith([{ kind: 'note', text: 'caf\u00e9' }]), faq())).toContain('topic start block 1: not plain ASCII text');
    for (const text of ['a **bold** word', 'run `npm`', 'a <b>tag</b>', 'see [here](x)']) {
      expect(checkHelpContent(startWith([{ kind: 'p', text }]), faq())).toContain('topic start block 1: markup in text');
    }
    expect(checkHelpContent(startWith([{ kind: 'p', text: 'Press ? or [ and ] (Ctrl + Z: undo).' }]), faq())).toEqual([]);
  });
  it('checks FAQ ids, questions and answers', () => {
    expect(checkHelpContent(topics(), [...faq(), ...faq()])).toContain('duplicate faq id one');
    expect(checkHelpContent(topics(), [{ ...faq()[0], id: 'Bad Id' }])).toContain('faq id Bad Id is not lower-case-with-dashes');
    expect(checkHelpContent(topics(), [{ ...faq()[0], question: 'Why' }])).toContain('faq one question must end with ?');
    expect(checkHelpContent(topics(), [{ ...faq()[0], question: '' }])).toContain('faq one question: empty text');
    expect(checkHelpContent(topics(), [{ ...faq()[0], answer: [] }])).toContain('faq one has no answer');
    expect(checkHelpContent(topics(), [{ ...faq()[0], answer: [{ kind: 'p', text: '' }] }])).toContain('faq one block 1: empty text');
  });
});
