import type { TabId } from '../state/store';

/** Every tab, in tab order. The Help has one topic per tab. */
export const HELP_TAB_IDS = ['audio', 'layout', 'text', 'lyrics', 'textstyle', 'motion', 'background', 'style', 'direct', 'export'] as const satisfies readonly TabId[];
/** Compile-time check: this line stops type-checking if a TabId is missing from HELP_TAB_IDS. */
export const HELP_TABS_COMPLETE: [Exclude<TabId, (typeof HELP_TAB_IDS)[number]>] extends [never] ? true : false = true;

export type HelpTopicId = 'start' | TabId | 'timeline' | 'shortcuts' | 'faq';
/** The topics in drawer order. */
export const HELP_TOPIC_IDS: readonly HelpTopicId[] = ['start', ...HELP_TAB_IDS, 'timeline', 'shortcuts', 'faq'];

/** One piece of Help text. Plain strings only: the drawer renders them, there is no markup language. */
export type HelpBlock =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'note'; text: string }
  | { kind: 'table'; columns: string[]; rows: string[][] };

export interface HelpTopic { id: HelpTopicId; title: string; tab?: TabId; blocks: HelpBlock[] }
export interface FaqEntry { id: string; question: string; answer: HelpBlock[] }

/** The DOM id of a topic heading in the Help drawer (FAQ questions use helpAnchorId('faq-' + id)). */
export const helpAnchorId = (id: string): string => `help-${id}`;

const PLAIN = /^[\x20-\x7E]*$/;
const MARKUP = /\*\*|`|<|>|\]\(/;
const FAQ_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function textIssue(s: string): string | null {
  if (s.trim() === '') return 'empty text';
  if (!PLAIN.test(s)) return 'not plain ASCII text';
  if (MARKUP.test(s)) return 'markup in text';
  return null;
}

function blockProblems(where: string, b: HelpBlock): string[] {
  const out: string[] = [];
  const text = (w: string, s: string) => { const issue = textIssue(s); if (issue) out.push(`${w}: ${issue}`); };
  if (b.kind === 'p' || b.kind === 'note') text(where, b.text);
  else if (b.kind === 'steps' || b.kind === 'bullets') {
    if (b.items.length === 0) out.push(`${where}: empty list`);
    b.items.forEach((s, i) => text(`${where} item ${i + 1}`, s));
  } else {
    if (b.columns.length === 0) out.push(`${where}: table has no columns`);
    if (b.rows.length === 0) out.push(`${where}: table has no rows`);
    b.columns.forEach((s, i) => text(`${where} column ${i + 1}`, s));
    b.rows.forEach((row, i) => {
      if (row.length !== b.columns.length) out.push(`${where} row ${i + 1}: ${row.length} cells for ${b.columns.length} columns`);
      row.forEach((s, j) => text(`${where} row ${i + 1} cell ${j + 1}`, s));
    });
  }
  return out;
}

/** Every problem in the Help content, as readable lines; an empty list means it is valid. */
export function checkHelpContent(topics: readonly HelpTopic[], faq: readonly FaqEntry[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of topics) {
    if (seen.has(t.id)) out.push(`duplicate topic id ${t.id}`);
    seen.add(t.id);
    if (!(HELP_TOPIC_IDS as readonly string[]).includes(t.id)) out.push(`unknown topic id ${t.id}`);
    const wantTab = (HELP_TAB_IDS as readonly string[]).includes(t.id) ? t.id : undefined;
    if (t.tab !== wantTab) out.push(`topic ${t.id} must have tab ${wantTab ?? 'none'}`);
    const title = textIssue(t.title);
    if (title) out.push(`topic ${t.id} title: ${title}`);
    if (t.blocks.length === 0) out.push(`topic ${t.id} has no blocks`);
    t.blocks.forEach((b, i) => out.push(...blockProblems(`topic ${t.id} block ${i + 1}`, b)));
  }
  for (const id of HELP_TOPIC_IDS) if (!seen.has(id)) out.push(`missing topic ${id}`);
  const faqSeen = new Set<string>();
  for (const f of faq) {
    if (faqSeen.has(f.id)) out.push(`duplicate faq id ${f.id}`);
    faqSeen.add(f.id);
    if (!FAQ_ID.test(f.id)) out.push(`faq id ${f.id} is not lower-case-with-dashes`);
    const q = textIssue(f.question);
    if (q) out.push(`faq ${f.id} question: ${q}`);
    else if (!f.question.endsWith('?')) out.push(`faq ${f.id} question must end with ?`);
    if (f.answer.length === 0) out.push(`faq ${f.id} has no answer`);
    f.answer.forEach((b, i) => out.push(...blockProblems(`faq ${f.id} block ${i + 1}`, b)));
  }
  return out;
}
