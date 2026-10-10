# README and in-app Help Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A layered root `README.md` (producer quick start first, developer material underneath, 2 screenshots made with a synthetic track) and an in-app Help drawer (header Help button, the `?` key, a per-tab `?` button) that shows typed Help and FAQ content from one source, `app/src/help/content.ts`, with every statement checked against the code.

**Architecture:** `app/src/help/types.ts` defines the content model (topics with paragraph, steps, bullets, note and table blocks; FAQ entries), the topic id list (one per `TabId` plus `start`, `timeline`, `shortcuts`, `faq`) and a pure validator `checkHelpContent`. `app/src/help/content.ts` exports `HELP_TOPICS` and `FAQ` (plain ASCII strings, no markup). The store gets view-only Help state (`helpOpen`, `helpTopic`, `helpSeq`, `helpReturnFocus` and `openHelp`/`closeHelp`/`toggleHelp`), never part of the project, the saved file, the draft or the undo history. The key rule is a pure `helpKeyAction` in `app/src/ui/shortcuts.ts` built on `isTextEntry`. `app/src/ui/HelpDrawer.tsx` renders the blocks in a non-modal right-hand drawer; `Header.tsx` gets a Help button and `Shell.tsx` a `?` button at the end of the tab row. Spec: `Docs/superpowers/specs/2026-10-10-readme-and-help-design.md`.

**Tech Stack:** Vite 5, React 19, TypeScript (strict, noUnusedLocals, noUnusedParameters), zustand 5, vitest 2 (test environment `node`, tests are `tests/**/*.test.ts`, so no component tests: the drawer is checked in the browser).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`: run every `npm`/`npx` command from there. Windows; Git Bash or PowerShell.
- Source and test files are CRLF and ASCII only (match the file you edit; new source, test and CSS files CRLF). Use `\u` escapes for any non-ASCII text in JSX or strings (the Help content itself must be plain ASCII; the validator enforces it). Verify with a python byte scan (`grep -P` does not work in this shell):
  `python -c "import pathlib;b=[str(p) for d in ('src','tests') for p in pathlib.Path(d).rglob('*') if p.is_file() and any(c>127 for c in p.read_bytes())];print(b or 'ASCII OK')"`
  and check each new file is CRLF: `python -c "import sys;d=open(sys.argv[1],'rb').read();print(d.count(b'\n')==d.count(b'\r\n'))" <file>`.
- Markdown files (the READMEs, the spec, this plan) may use LF; `Docs/manual-test-checklist.md` is CRLF: keep it CRLF. All of them ASCII only.
- Type check with `npx tsc --noEmit`; never run `tsc -b`. The full suite `npx vitest run` (1232 tests before this plan) and `npm run build` must stay green after every task. Report the real test counts.
- Layout snapshots (`tests/__snapshots__/layouts.snapshot.test.ts.snap`) stay unchanged: nothing here touches layouts, the renderer or the scene. Never run vitest with `-u`; `git status` must never list `tests/__snapshots__`.
- No new dependencies (Node is v20.10: do not upgrade anything). The screenshot script uses only Node built-ins and the installed Microsoft Edge; it lives in your scratchpad directory and is never committed.
- Help state is view state only: it is never saved (not in `serializeProject`, the draft or `ViewState`), never recorded in the undo history, and never makes the session dirty.
- The drawer must not break the existing shortcuts: Space and Left/Right (Timeline.tsx), `M`, `[`, `]`, Delete, Escape (MarkersLane.tsx), Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (useHistoryShortcuts.ts), the Relink dialog's Escape and Tab trap. `?` acts only when no text field, select or contenteditable has focus, no export is running, the Relink dialog is closed and Ctrl, Cmd and Alt are up (Shift is how `?` is typed).
- Reuse the app theme (NASA Punk x Braun): the tokens in `app/src/tokens/tokens.css` and the existing classes `.hbtn`, `.chip`, `.btn`; no new colours.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it. Always `git add` explicit paths (never `git add -A` or `git add .`); leave nothing staged; `git status` clean apart from `Docs/Josh-Update-Ideas.md` after each commit.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Implementers commit their own work.
- Browser verification (Tasks 3, 5 and 6) uses the Browser tools (`mcp__Claude_Browser__*`) at `http://127.0.0.1:5173/`. If the page is blank or the server is down: stop the process on port 5173 (`Get-NetTCPConnection -LocalPort 5173 -State Listen` gives the PID; `Stop-Process -Id <pid>`), delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from the app folder, wait about 10 s. Take a screenshot first to wake a hidden pane. Load audio with the synthetic track snippet below (Audio tab open so its input is mounted).
- Page JS that needs the app's own modules must import the exact URL the page loaded, because Vite may serve them with a `?t=` version and a plain `import('/src/state/store.ts')` then gives a second, unconnected store (seen while writing this plan):
  `const appModule = (p) => import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes(p)) ?? p);`
  then `const { useStore } = await appModule('/src/state/store.ts')`, `const { transport } = await appModule('/src/audio/transport.ts')`. Check that a change made this way shows in the UI. Never add a debugging hook to the app; if one is ever needed, remove it before committing and check `git diff`. Do not run a real export that writes a file.

Synthetic track snippet (60 s, 120 BPM, a click on every beat, a louder noisy second half so analysis finds two sections):
```js
const sr = 22050, secs = 60, bpm = 120, n = sr * secs, d = new Float32Array(n);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
for (let b = 0; b * 60 / bpm < secs; b++) { const i0 = Math.round(b * 60 / bpm * sr); for (let k = 0; k < 2500 && i0 + k < n; k++) d[i0 + k] += Math.sin(2 * Math.PI * 60 * k / sr) * Math.exp(-k / 500) * 0.8; }
for (let i = n / 2; i < n; i++) d[i] += rnd() * 0.12;
const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
const file = new File([buf], 'synthetic.wav', { type: 'audio/wav' });
const input = [...document.querySelectorAll('input[type=file]')].find((x) => (x.accept || '').includes('audio'));
const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```

## Decisions taken while reading the code

- **No panel heading exists.** Every panel starts straight with `.group` blocks (the Audio panel even starts with Tempo only once a track is loaded). The per-tab `?` is therefore one button that `Shell.tsx` renders at the right end of the tab row, outside the `role="tablist"` element, for the active tab (accessible name "Help for the Audio tab", etc.). The side column is a fixed 340 px and the tabs always wrap to two rows, so the button sits in the free space after EXPORT on the second row.
- **Drawer side.** The spec says "from the right edge over the panels (the preview stays visible)", but the panels are on the left. The drawer follows "right edge" (fixed, 380 px, below the 56 px header to the bottom, full width under 700 px). At 1366 px in 9:16 the preview stays fully visible; at 900 px the drawer covers the right part of the centre column, including part of the preview. This is reported, not fixed, because the spec fixes the side and the width.
- **`?` toggles** (opens, or closes when open). The Header Help button toggles too. Both reopen at the last topic (`helpTopic`, initially `start`); the per-tab `?` opens at that tab's topic and always scrolls to it (`helpSeq`).
- **Focus on close.** The spec says focus returns to the Help button. That happens after a keyboard close (Escape, `?`, Enter or Space on Close): focus goes back to the control that had focus when Help opened, else the header Help button. After a pointer close (a mouse click on Close or on Help), focus is released instead, like the transport buttons do (`releasesFocus`), because a focused Help button would turn the next Space into "open Help" instead of play/pause. `focusAfterClose` (pure, tested) holds the rule.
- **Escape** closes the drawer when it is open and the focus is not in a text field (the marker time field and the project name keep their own Escape). It is not swallowed: the Markers lane still deselects on the same key press.
- **Topic titles** are short nouns ("Audio tab", "Timeline and markers"); the FAQ renders under the `faq` topic, after a one-line intro block (so no topic has empty blocks).
- **Drift guard.** `tests/helpAccuracy.test.ts` checks that each topic names the exact control labels the code uses (layouts, typefaces, marker types, range states, Direct dials and sources, cut options) and that the shortcut table agrees with `markerShortcut`, `historyShortcut` and `helpKeyAction`. Renaming a control without updating Help fails the suite.
- **Screenshots.** The Browser pane's screenshots come back to the agent only and cannot be written to disk, and `canvas.toDataURL` would show only the video preview, not the app. The method chosen and tested while writing this plan: a scratch Node script starts a fresh headless Microsoft Edge with `--remote-debugging-pipe`, runs the setup script in the page (synthetic track, generated background, markers) and saves `Page.captureScreenshot` as a PNG (about 150 KB at 1440 x 900). The Browser pane is used to look at the app and to compare.
- **Licence.** The user has not chosen one, so the README has no licence section (reported).
- **Space, arrows** are handled in `Timeline.tsx` (ignored when the event target is inside an input, select, textarea, button or `[role="slider"]`, or while exporting); the marker keys in `MarkersLane.tsx` (ignored in text entry, while exporting, while Relink is open). The Help text states these rules.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/help/types.ts` (create) | `HELP_TAB_IDS`, `HELP_TABS_COMPLETE`, `HelpTopicId`, `HELP_TOPIC_IDS`, `HelpBlock`, `HelpTopic`, `FaqEntry`, `helpAnchorId`, `checkHelpContent` |
| `app/src/help/content.ts` (create in Task 1, filled in Task 4) | `HELP_TOPICS`, `FAQ` |
| `app/src/state/store.ts` (modify) | `helpOpen`, `helpTopic`, `helpSeq`, `helpReturnFocus`, `openHelp`, `closeHelp`, `toggleHelp` |
| `app/src/ui/shortcuts.ts` (modify) | `HelpKeyState`, `helpKeyAction` |
| `app/src/ui/helpFocus.ts` (create) | `HELP_BUTTON_ID`, `HELP_DRAWER_ID`, `focusAfterClose` |
| `app/src/ui/useHelpShortcut.ts` (create) | Window key listener for `?` and Escape |
| `app/src/ui/HelpDrawer.tsx`, `app/src/ui/help.css` (create) | The drawer and its block renderer |
| `app/src/ui/Header.tsx`, `app/src/ui/Shell.tsx`, `app/src/ui/shell.css`, `app/src/App.tsx` (modify) | Help button, tab-row `?`, drawer mount, key hook |
| Tests | `tests/helpContent.test.ts`, `tests/helpStore.test.ts`, `tests/helpFocus.test.ts`, `tests/helpAccuracy.test.ts` (create); `tests/shortcuts.test.ts` (extend) |
| `README.md` (create, LF), `app/README.md` (replace, keep CRLF), `Docs/images/reel-maker.png`, `Docs/images/help-drawer.png` (create) | The README and its screenshots |
| `Docs/superpowers/specs/2026-10-10-readme-and-help-design.md`, `Docs/manual-test-checklist.md` (modify) | Deviations, checklist |

Task order and dependencies: 1 -> 2 -> 3 -> 4 -> 5 -> 6. Task 4 needs only Task 1 and Task 2's `helpKeyAction`; Task 5 needs the drawer (Task 3) for its second screenshot and the final content (Task 4).

---

### Task 1: Help content model, validator and content skeleton

**Files:**
- Create: `app/src/help/types.ts`, `app/src/help/content.ts`
- Test: `app/tests/helpContent.test.ts` (create)

**Interfaces:**
- Consumes: `type TabId` from `state/store.ts` (`'audio' | 'layout' | 'text' | 'background' | 'style' | 'direct' | 'export'`; type-only import, so `help/types.ts` never loads the store at runtime).
- Produces (`help/types.ts`):
```ts
export const HELP_TAB_IDS: readonly ['audio', 'layout', 'text', 'background', 'style', 'direct', 'export'];
export const HELP_TABS_COMPLETE: true; // fails to type-check if TabId gains a member missing from HELP_TAB_IDS
export type HelpTopicId = 'start' | TabId | 'timeline' | 'shortcuts' | 'faq';
export const HELP_TOPIC_IDS: readonly HelpTopicId[]; // start, the seven tabs, timeline, shortcuts, faq (drawer order)
export type HelpBlock =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'note'; text: string }
  | { kind: 'table'; columns: string[]; rows: string[][] };
export interface HelpTopic { id: HelpTopicId; title: string; tab?: TabId; blocks: HelpBlock[] }
export interface FaqEntry { id: string; question: string; answer: HelpBlock[] }
export const helpAnchorId: (id: string) => string; // 'help-' + id (FAQ entries use helpAnchorId('faq-' + id))
export function checkHelpContent(topics: readonly HelpTopic[], faq: readonly FaqEntry[]): string[]; // [] when valid
```
- Produces (`help/content.ts`): `export const HELP_TOPICS: HelpTopic[]` (in `HELP_TOPIC_IDS` order) and `export const FAQ: FaqEntry[]`.

Validator rules (exact problem strings, the tests use them):
- Text (titles, `p`/`note` text, list items, table columns and cells, FAQ questions): blank after trim -> `empty text`; any character outside `\x20`-`\x7E` -> `not plain ASCII text`; contains `**`, a backtick, `<`, `>` or `](` -> `markup in text`. Reported as `<where>: <issue>`.
- Topics: `duplicate topic id <id>`; `unknown topic id <id>`; a tab topic must have `tab` equal to its id and other topics no `tab`: `topic <id> must have tab <id|none>`; `topic <id> title: <issue>`; `topic <id> has no blocks`; blocks as `topic <id> block <n>` (1-based); after all topics, each id of `HELP_TOPIC_IDS` not seen -> `missing topic <id>`.
- Blocks: lists with no items -> `<where>: empty list`; items as `<where> item <n>`; tables: `<where>: table has no columns`, `<where>: table has no rows`, `<where> column <n>`, `<where> row <n>: <cells> cells for <columns> columns`, cells as `<where> row <n> cell <m>`.
- FAQ: `duplicate faq id <id>`; id not matching `^[a-z0-9]+(-[a-z0-9]+)*$` -> `faq id <id> is not lower-case-with-dashes`; `faq <id> question: <issue>`, else a question not ending in `?` -> `faq <id> question must end with ?`; `faq <id> has no answer`; blocks as `faq <id> block <n>`.

- [ ] **Step 1: Write the failing test** `app/tests/helpContent.test.ts` (CRLF):
```ts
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
    expect(HELP_TOPIC_IDS).toEqual(['start', 'audio', 'layout', 'text', 'background', 'style', 'direct', 'export', 'timeline', 'shortcuts', 'faq']);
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
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/helpContent.test.ts`: module not found).
- [ ] **Step 3: Implement.** `app/src/help/types.ts` (CRLF):
```ts
import type { TabId } from '../state/store';

/** Every tab, in tab order. The Help has one topic per tab. */
export const HELP_TAB_IDS = ['audio', 'layout', 'text', 'background', 'style', 'direct', 'export'] as const satisfies readonly TabId[];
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
```
  `app/src/help/content.ts` (CRLF; the skeleton: real titles and one real sentence per topic, replaced wholesale in Task 4):
```ts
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
```
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, the ASCII scan and the CRLF check on the three new files.** Also prove the compile-time check works: temporarily delete `'export'` from `HELP_TAB_IDS`, run `npx tsc --noEmit` (expect an error on `HELP_TABS_COMPLETE`), restore it.
- [ ] **Step 5: Commit** (`git add app/src/help/types.ts app/src/help/content.ts app/tests/helpContent.test.ts`) with message `feat: typed help content model and integrity checks` and the trailer.

---

### Task 2: Help view state in the store and the `?` key rule

**Files:**
- Modify: `app/src/state/store.ts`, `app/src/ui/shortcuts.ts`
- Test: `app/tests/helpStore.test.ts` (create), `app/tests/shortcuts.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1's `HelpTopicId`; `isTextEntry(el)` and `KeyLike`/`TargetLike` in `ui/shortcuts.ts` (INPUT of any type, TEXTAREA, SELECT and contenteditable count as text entry); `buildProjectFile(state)` in `project/session.ts`; `EMPTY_HISTORY` in `state/history.ts`.
- Produces:
```ts
// state/store.ts (AppState)
helpOpen: boolean;                 // false at start
helpTopic: HelpTopicId;            // 'start' at start
helpSeq: number;                   // bumped by every openHelp
helpReturnFocus: boolean;          // set by closeHelp; true unless the close was a pointer click
openHelp: (topic?: HelpTopicId) => void;                      // opens (at topic when given) and bumps helpSeq
closeHelp: (opts?: { returnFocus?: boolean }) => void;        // no change when already closed
toggleHelp: (opts?: { returnFocus?: boolean }) => void;       // closeHelp(opts) when open, else openHelp()
// ui/shortcuts.ts
export interface HelpKeyState { exporting: boolean; relinkOpen: boolean; helpOpen: boolean }
export function helpKeyAction(e: KeyLike, target: TargetLike | null | undefined, s: HelpKeyState): 'toggle' | 'close' | null;
```
Rules of `helpKeyAction`: null while Relink is open or in text entry; `?` -> `'toggle'` unless Ctrl, Cmd or Alt is down, the key repeats, or an export runs (Shift is allowed: it is how `?` is typed); `Escape` -> `'close'` when the drawer is open (also during an export); everything else null.

- [ ] **Step 1: Write the failing tests.**
  `app/tests/shortcuts.test.ts`: change the first import line to
  `import { helpKeyAction, historyKeyAction, historyShortcut, isTextEntry, markerShortcut } from '../src/ui/shortcuts';`
  and append:
```ts
describe('help key', () => {
  const idle = { exporting: false, relinkOpen: false, helpOpen: false };
  const open = { ...idle, helpOpen: true };
  const body = { tagName: 'BODY' };
  it('? toggles Help outside text entry (Shift is how ? is typed)', () => {
    expect(helpKeyAction(key('?'), body, idle)).toBe('toggle');
    expect(helpKeyAction(key('?', { shiftKey: true }), body, idle)).toBe('toggle');
    expect(helpKeyAction(key('?', { shiftKey: true }), { tagName: 'BUTTON' }, open)).toBe('toggle');
    expect(helpKeyAction(key('?'), null, idle)).toBe('toggle');
  });
  it('ignores ? in text fields, selects, contenteditable and other inputs', () => {
    for (const t of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }, { tagName: 'INPUT', type: 'color' }]) {
      expect(helpKeyAction(key('?', { shiftKey: true }), t, idle)).toBeNull();
    }
  });
  it('ignores ? with Ctrl, Cmd or Alt, when held down, during an export and while Relink is open', () => {
    expect(helpKeyAction(key('?', { ctrlKey: true }), body, idle)).toBeNull();
    expect(helpKeyAction(key('?', { metaKey: true }), body, idle)).toBeNull();
    expect(helpKeyAction(key('?', { altKey: true }), body, idle)).toBeNull();
    expect(helpKeyAction({ ...key('?'), repeat: true }, body, idle)).toBeNull();
    expect(helpKeyAction(key('?'), body, { ...idle, exporting: true })).toBeNull();
    expect(helpKeyAction(key('?'), body, { ...idle, relinkOpen: true })).toBeNull();
  });
  it('Escape closes an open drawer, even during an export, but not from a text field or with Relink open', () => {
    expect(helpKeyAction(key('Escape'), body, open)).toBe('close');
    expect(helpKeyAction(key('Escape'), { tagName: 'BUTTON' }, { ...open, exporting: true })).toBe('close');
    expect(helpKeyAction(key('Escape'), body, idle)).toBeNull();
    expect(helpKeyAction(key('Escape'), { tagName: 'INPUT', type: 'text' }, open)).toBeNull();
    expect(helpKeyAction(key('Escape'), body, { ...open, relinkOpen: true })).toBeNull();
  });
  it('leaves every other key to the existing handlers, and they ignore ?', () => {
    for (const k of ['/', 'h', 'H', ' ', 'm', 'M', '[', ']', 'Delete', 'F1', 'z']) expect(helpKeyAction(key(k), body, open)).toBeNull();
    expect(markerShortcut(key('?', { shiftKey: true }))).toBeNull();
    expect(historyShortcut(key('?', { shiftKey: true }))).toBeNull();
  });
});
```
  `app/tests/helpStore.test.ts` (create, CRLF):
```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';
import { EMPTY_HISTORY } from '../src/state/history';
import { buildProjectFile } from '../src/project/session';

vi.mock('../src/media/sources', async (orig) => ({ ...(await orig<typeof import('../src/media/sources')>()), releaseMedia: vi.fn(), retainMedia: vi.fn() }));

const st = () => useStore.getState();
const NONE: never[] = [];
beforeEach(() => useStore.setState({
  project: defaultProject, cleanProject: defaultProject, projectName: '', cleanName: '', media: NONE, cleanMedia: NONE,
  stems: {}, cleanStemFiles: {}, history: EMPTY_HISTORY, dirty: false, exporting: false, audio: null,
  helpOpen: false, helpTopic: 'start', helpSeq: 0, helpReturnFocus: true,
}));

describe('help view state', () => {
  it('starts closed at Getting started', () => {
    const init = useStore.getInitialState();
    expect(init.helpOpen).toBe(false);
    expect(init.helpTopic).toBe('start');
    expect(init.helpSeq).toBe(0);
    expect(init.helpReturnFocus).toBe(true);
  });
  it('openHelp opens at the last topic, or at the given one, and bumps the sequence every time', () => {
    st().openHelp();
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'start', helpSeq: 1 });
    st().openHelp('direct');
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'direct', helpSeq: 2 });
    st().openHelp('direct'); // the same topic again still asks the drawer to scroll to it
    expect(st().helpSeq).toBe(3);
  });
  it('closeHelp closes, keeps the topic and records how focus should return', () => {
    st().openHelp('export');
    st().closeHelp();
    expect(st()).toMatchObject({ helpOpen: false, helpTopic: 'export', helpReturnFocus: true });
    st().openHelp();
    expect(st().helpTopic).toBe('export');
    st().closeHelp({ returnFocus: false });
    expect(st().helpReturnFocus).toBe(false);
    const before = st();
    st().closeHelp();
    expect(st()).toBe(before); // closing a closed drawer changes nothing
  });
  it('toggleHelp opens and closes', () => {
    st().toggleHelp();
    expect(st().helpOpen).toBe(true);
    st().toggleHelp({ returnFocus: false });
    expect(st()).toMatchObject({ helpOpen: false, helpReturnFocus: false });
  });
  it('is view state only: no project change, no undo step, not dirty, not saved', () => {
    const { project, history } = st();
    st().openHelp('timeline');
    st().toggleHelp();
    st().openHelp('faq');
    expect(st().project).toBe(project);
    expect(st().history).toBe(history);
    expect(st().history.past).toHaveLength(0);
    expect(st().dirty).toBe(false);
    expect(JSON.stringify(buildProjectFile(st()))).not.toMatch(/help/i);
  });
  it('undo and redo leave the drawer alone', () => {
    st().openHelp('style');
    st().updateProject((p) => ({ ...p, accent: '#123456' }));
    st().undo();
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'style' });
    st().redo();
    expect(st().helpOpen).toBe(true);
  });
});
```
- [ ] **Step 2: Run them, expect FAIL** (`npx vitest run tests/shortcuts.test.ts tests/helpStore.test.ts`; missing export and type errors count).
- [ ] **Step 3: Implement.**
  `app/src/ui/shortcuts.ts`: append (after `markerShortcut`):
```ts
export interface HelpKeyState { exporting: boolean; relinkOpen: boolean; helpOpen: boolean }

/**
 * The Help drawer keys: ? toggles it, Escape closes it. Both are ignored in text entry and while the Relink dialog is
 * open; ? also with Ctrl, Cmd or Alt (Shift is how ? is typed), when the key repeats and during an export.
 */
export function helpKeyAction(e: KeyLike, target: TargetLike | null | undefined, s: HelpKeyState): 'toggle' | 'close' | null {
  if (s.relinkOpen || isTextEntry(target)) return null;
  if (e.key === '?') return e.ctrlKey || e.metaKey || e.altKey || e.repeat || s.exporting ? null : 'toggle';
  if (e.key === 'Escape') return s.helpOpen ? 'close' : null;
  return null;
}
```
  `app/src/state/store.ts`:
  - After `import type { ViewState } from '../project/schema';` add `import type { HelpTopicId } from '../help/types';` (type-only both ways, so there is no runtime cycle).
  - In `interface AppState`, after `tab: TabId; setTab: (t: TabId) => void;` add:
```ts
  /** The Help drawer: view state only (never saved, never in the undo history). */
  helpOpen: boolean; helpTopic: HelpTopicId;
  /** Bumped by every openHelp, so asking for the same topic again scrolls to it again. */
  helpSeq: number;
  /** Whether closing gives focus back to the control that opened Help (false after a pointer click). */
  helpReturnFocus: boolean;
  openHelp: (topic?: HelpTopicId) => void;
  closeHelp: (opts?: { returnFocus?: boolean }) => void;
  toggleHelp: (opts?: { returnFocus?: boolean }) => void;
```
  - In the store body, after `tab: 'audio', setTab: (tab) => set({ tab }),` add:
```ts
  helpOpen: false, helpTopic: 'start', helpSeq: 0, helpReturnFocus: true,
  openHelp: (topic) => set((s) => ({ helpOpen: true, helpTopic: topic ?? s.helpTopic, helpSeq: s.helpSeq + 1 })),
  closeHelp: (opts) => set((s) => (s.helpOpen ? { helpOpen: false, helpReturnFocus: opts?.returnFocus ?? true } : s)),
  toggleHelp: (opts) => { if (get().helpOpen) get().closeHelp(opts); else get().openHelp(); },
```
  Nothing else changes: `applyLoaded`, `beginNewTrack`, `serializeProject`, `buildSerializeInput` and the draft watcher read named fields only, so Help never reaches a file, a draft or the dirty check.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks** (CRLF on `tests/helpStore.test.ts`; the two modified files keep CRLF).
- [ ] **Step 5: Commit** (`git add app/src/state/store.ts app/src/ui/shortcuts.ts app/tests/shortcuts.test.ts app/tests/helpStore.test.ts`) with message `feat: help view state and the ? key rule` and the trailer.

---

### Task 3: Help drawer, Help button, tab-row `?` and the key hook

**Files:**
- Create: `app/src/ui/helpFocus.ts`, `app/src/ui/useHelpShortcut.ts`, `app/src/ui/HelpDrawer.tsx`, `app/src/ui/help.css`
- Modify: `app/src/ui/Header.tsx`, `app/src/ui/Shell.tsx`, `app/src/ui/shell.css`, `app/src/App.tsx`
- Test: `app/tests/helpFocus.test.ts` (create)

**Interfaces:**
- Consumes: Task 1's `HELP_TOPICS`, `FAQ`, `helpAnchorId`, `HelpBlock`; Task 2's store fields and actions and `helpKeyAction`; `useProjectFlow` (`relink !== null` means the Relink dialog is open) from `ui/projectActions.ts`; `releasesFocus(detail)` from `ui/preview/transportJump.ts` (true for a pointer click); `TABS` from `ui/tabs.tsx`.
- Produces:
```ts
// ui/helpFocus.ts
export const HELP_BUTTON_ID = 'help-button';
export const HELP_DRAWER_ID = 'help-drawer';
export interface FocusTarget { isConnected: boolean }
export function focusAfterClose<T extends FocusTarget>(returnFocus: boolean, opener: T | null, body: unknown, helpButton: T | null): T | null;
// ui/useHelpShortcut.ts
export function useHelpShortcut(): void;
// ui/HelpDrawer.tsx
export function HelpDrawer(): React.JSX.Element | null;
```
- DOM contract (used by the browser checks and Task 5): the drawer is `#help-drawer.help-drawer[role=dialog][aria-modal=false]` labelled by `#help-title` ("Help"); topic headings are `h3#help-<topicId>[tabindex=-1]`; FAQ questions `h4#help-faq-<id>`; the contents list is `nav[aria-label="Help contents"]` of `.chip` buttons; the scroll box is `.help-body`; the header button is `button#help-button`; the tab-row button is `button.tab-help` named "Help for the <Label> tab".

- [ ] **Step 1: Write the failing test** `app/tests/helpFocus.test.ts` (CRLF):
```ts
import { describe, it, expect } from 'vitest';
import { HELP_BUTTON_ID, HELP_DRAWER_ID, focusAfterClose } from '../src/ui/helpFocus';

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
```
- [ ] **Step 2: Run it, expect FAIL** (module not found).
- [ ] **Step 3: Implement.**
  `app/src/ui/helpFocus.ts` (CRLF):
```ts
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
```
  `app/src/ui/useHelpShortcut.ts` (CRLF):
```ts
import { useEffect } from 'react';
import { useStore } from '../state/store';
import { useProjectFlow } from './projectActions';
import { helpKeyAction } from './shortcuts';

/** ? opens or closes the Help drawer and Escape closes it (rules in helpKeyAction). Escape is not swallowed: the Markers lane still deselects. */
export function useHelpShortcut(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const action = helpKeyAction(e, e.target as HTMLElement | null, { exporting: s.exporting, relinkOpen: useProjectFlow.getState().relink !== null, helpOpen: s.helpOpen });
      if (action === 'toggle') { e.preventDefault(); s.toggleHelp(); }
      else if (action === 'close') s.closeHelp();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
```
  `app/src/ui/HelpDrawer.tsx` (CRLF):
```tsx
import { Fragment, useEffect } from 'react';
import './help.css';
import { FAQ, HELP_TOPICS } from '../help/content';
import { helpAnchorId, type HelpBlock } from '../help/types';
import { useStore } from '../state/store';
import { HELP_BUTTON_ID, HELP_DRAWER_ID, focusAfterClose } from './helpFocus';

function Block({ b }: { b: HelpBlock }) {
  switch (b.kind) {
    case 'p': return <p>{b.text}</p>;
    case 'note': return <p className="help-note"><span className="help-note-label">Note</span>{b.text}</p>;
    case 'steps': return <ol>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ol>;
    case 'bullets': return <ul>{b.items.map((s, i) => <li key={i}>{s}</li>)}</ul>;
    case 'table':
      return (
        <table className="help-table">
          <thead><tr>{b.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      );
  }
}

/** The Help drawer: non-modal, from the right edge, one scrolling page of every topic and the FAQ. */
export function HelpDrawer() {
  const open = useStore((s) => s.helpOpen);
  return open ? <HelpPanel /> : null;
}

function HelpPanel() {
  const topic = useStore((s) => s.helpTopic);
  const seq = useStore((s) => s.helpSeq);
  const openHelp = useStore((s) => s.openHelp);
  const closeHelp = useStore((s) => s.closeHelp);

  // Remember what had focus when Help opened; on close give it back (keyboard closes only, see focusAfterClose).
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      focusAfterClose(useStore.getState().helpReturnFocus, opener, document.body, document.getElementById(HELP_BUTTON_ID))?.focus();
    };
  }, []);

  // Show the asked-for topic: move focus to its heading and scroll it to the top of the drawer.
  useEffect(() => {
    const el = document.getElementById(helpAnchorId(topic));
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'start' });
  }, [topic, seq]);

  return (
    <div id={HELP_DRAWER_ID} className="help-drawer" role="dialog" aria-modal="false" aria-labelledby="help-title">
      <div className="help-head">
        <h2 id="help-title">Help</h2>
        <button className="hbtn" aria-label="Close help" onClick={(e) => closeHelp({ returnFocus: e.detail === 0 })}>Close</button>
      </div>
      <nav className="help-toc" aria-label="Help contents">
        {HELP_TOPICS.map((t) => <button key={t.id} className="chip" onClick={() => openHelp(t.id)}>{t.title}</button>)}
      </nav>
      <div className="help-body">
        {HELP_TOPICS.map((t) => (
          <section key={t.id} className="help-topic" aria-labelledby={helpAnchorId(t.id)}>
            <h3 id={helpAnchorId(t.id)} tabIndex={-1}>{t.title}</h3>
            {t.blocks.map((b, i) => <Block key={i} b={b} />)}
            {t.id === 'faq' && FAQ.map((f) => (
              <Fragment key={f.id}>
                <h4 id={helpAnchorId(`faq-${f.id}`)}>{f.question}</h4>
                {f.answer.map((b, i) => <Block key={i} b={b} />)}
              </Fragment>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
```
  `app/src/ui/help.css` (CRLF, tokens only):
```css
.help-drawer { position: fixed; top: 56px; right: 0; bottom: 0; z-index: 40; width: 380px; max-width: 100%; display: flex; flex-direction: column; background: var(--surface-card); border-left: var(--border-bold); box-shadow: var(--shadow-lg); }
@media (max-width: 699px) { .help-drawer { width: 100%; border-left: 0; } }
.help-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-2) var(--space-4); background: var(--surface-dark-mid); color: var(--color-white); border-bottom: 3px solid var(--color-gold); }
.help-head h2 { margin: 0; font: 700 var(--text-display-md) var(--font-display); text-transform: uppercase; letter-spacing: 0.02em; }
.help-toc { flex: none; display: flex; flex-wrap: wrap; gap: var(--space-2); padding: var(--space-3) var(--space-4); background: var(--surface-sunken); border-bottom: var(--border-default); }
.help-toc .chip { padding: 2px var(--space-2); }
.help-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-4) var(--space-8); font: 400 var(--text-label) var(--font-body); line-height: 1.5; color: var(--color-black); }
.help-topic h3 { margin: var(--space-5) 0 var(--space-2); font: 700 var(--text-heading) var(--font-display); text-transform: uppercase; letter-spacing: 0.02em; scroll-margin-top: var(--space-3); }
.help-topic h3:focus { outline: none; }
.help-topic h3:focus-visible { outline: 2px solid var(--color-blue); outline-offset: 2px; }
.help-topic h4 { margin: var(--space-4) 0 var(--space-1); font: 600 var(--text-label) var(--font-body); }
.help-topic p { margin: var(--space-2) 0; }
.help-topic ol, .help-topic ul { margin: var(--space-2) 0; padding-left: var(--space-5); }
.help-topic li + li { margin-top: var(--space-1); }
.help-note { padding: var(--space-2) var(--space-3); background: var(--surface-sunken); border-left: 3px solid var(--color-gold); }
.help-note-label { margin-right: var(--space-2); font: 400 var(--text-caption) var(--font-mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-grey-400); }
.help-table { width: 100%; border-collapse: collapse; margin: var(--space-2) 0; }
.help-table th { text-align: left; padding: var(--space-1) var(--space-2) var(--space-1) 0; font: 400 var(--text-caption) var(--font-mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-grey-400); border-bottom: var(--border-strong); }
.help-table td { vertical-align: top; padding: var(--space-1) var(--space-2) var(--space-1) 0; border-bottom: var(--border-default); }
.help-table td:first-child { font: 400 var(--text-label) var(--font-mono); white-space: nowrap; }
```
  `app/src/ui/Header.tsx` (replace the whole file; keep CRLF):
```tsx
import { useStore } from '../state/store';
import { formatTime } from '../model/format';
import { ProjectBar } from './ProjectBar';
import { historyButton } from './historyLabels';
import { HELP_BUTTON_ID, HELP_DRAWER_ID } from './helpFocus';
import { releasesFocus } from './preview/transportJump';

export function Header() {
  const audio = useStore((s) => s.audio);
  const history = useStore((s) => s.history);
  const exporting = useStore((s) => s.exporting);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const helpOpen = useStore((s) => s.helpOpen);
  const toggleHelp = useStore((s) => s.toggleHelp);
  const u = historyButton('undo', history), r = historyButton('redo', history);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      <ProjectBar />
      <div className="hist" role="group" aria-label="Undo and redo">
        <button className="hbtn" disabled={u.disabled || exporting} title={u.title} onClick={(e) => { undo(); e.currentTarget.blur(); }}>{u.text}</button>
        <button className="hbtn" disabled={r.disabled || exporting} title={r.title} onClick={(e) => { redo(); e.currentTarget.blur(); }}>{r.text}</button>
      </div>
      {audio && <span className="meta">{audio.fileName}{' \u00b7 '}{formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
      <button
        id={HELP_BUTTON_ID} className="hbtn" title="Help (?)" aria-expanded={helpOpen} aria-controls={helpOpen ? HELP_DRAWER_ID : undefined}
        onClick={(e) => { const pointer = releasesFocus(e.detail); toggleHelp({ returnFocus: !pointer }); if (pointer) e.currentTarget.blur(); }}
      >Help</button>
    </header>
  );
}
```
  `app/src/ui/Shell.tsx` (replace the whole file; keep CRLF):
```tsx
import './shell.css';
import { useStore } from '../state/store';
import { Header } from './Header';
import { HelpDrawer } from './HelpDrawer';
import { NoticeBar } from './NoticeBar';
import { RelinkPanel } from './RelinkPanel';
import { RestorePrompt } from './RestorePrompt';
import { TABS } from './tabs';

export function Shell({ center, timeline }: { center: React.ReactNode; timeline: React.ReactNode }) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const openHelp = useStore((s) => s.openHelp);
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];
  const Active = active.Panel;
  const helpLabel = `Help for the ${active.label} tab`;
  return (
    <div className="shell">
      <Header />
      <div className="bars">
        <RestorePrompt />
        <NoticeBar />
      </div>
      <aside className="side">
        <div className="tabbar">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </div>
          <button className="tab-help" aria-label={helpLabel} title={helpLabel} onClick={() => openHelp(active.id)}>?</button>
        </div>
        <div className="panel"><Active /></div>
      </aside>
      <main className="center">{center}</main>
      <section className="timeline">{timeline}</section>
      <RelinkPanel />
      <HelpDrawer />
    </div>
  );
}
```
  `app/src/ui/shell.css`: append (keep CRLF):
```css
.tabbar { position: relative; flex: none; }
/* The tabs always wrap to two rows in the 340px side column; the help button sits in the free space after EXPORT. */
.tab-help { position: absolute; right: var(--space-2); bottom: var(--space-1); width: 26px; height: 26px; padding: 0; display: grid; place-items: center; font: 700 var(--text-label) var(--font-mono); line-height: 1; color: var(--color-black); background: var(--color-white) !important; border: 1px solid var(--color-grey-200); border-radius: var(--radius-pill); cursor: pointer; }
.tab-help:hover { border-color: var(--color-black); }
.tab-help:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--color-focus-ring); border-color: var(--color-blue); }
.header > .hbtn:last-child { margin-left: var(--space-1); }
```
  `app/src/App.tsx`: add `import { useHelpShortcut } from './ui/useHelpShortcut';` after the `useHistoryShortcuts` import and call `useHelpShortcut();` on the line after `useHistoryShortcuts();`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks on the five new files.**
- [ ] **Step 5: Browser check** (the skeleton content is enough; load the synthetic track; window 1366 x 768 via `resize_window` with width 1366, height 768):
  1. Header: a "Help" button at the far right (`find` "Help"); `document.documentElement.scrollWidth <= innerWidth`. The tab row shows a round `?` after EXPORT on the second row, not overlapping it: `document.querySelector('.tab-help').getBoundingClientRect().left` is greater than the EXPORT tab's `right`. Its accessible name is "Help for the Audio tab"; switch to Direct and it reads "Help for the Direct tab".
  2. Click Help: `#help-drawer` appears with `role="dialog"`, `aria-modal="false"`, labelled "Help" (`read_page`); its rect is `width 380`, `right == innerWidth`, `top 56`; `document.activeElement.id === 'help-start'`; the Help button has `aria-expanded="true"`. Screenshot.
  3. Non-modal and the preview keeps running: click Play (or press Space while focus is on the heading), read `transport.time()` (via `appModule`) twice 1 s apart: it advances while the drawer is open; the preview canvas rect (`canvas[aria-label="Video preview"]`) ends left of the drawer's left edge in 9:16. Click on the MIX waveform: the playhead moves (the drawer does not block the page). Press Left arrow: time drops by 0.5 s. Press `M` with focus on the drawer heading: a marker is added (Undo count goes up), then Ctrl+Z removes it. Press `]` and `[`: the time jumps between markers if any (add two with `M` first). Space pauses.
  4. Escape (focus in the drawer): the drawer closes and focus lands on `#help-button` (keyboard close after a pointer open: the opener was the body, so the fallback applies).
  5. Keyboard open: blur (`document.activeElement.blur()`), press `?` with the `computer` key action (text `?`; if the tool cannot send it, dispatch `new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true })` on `document.body` and say so): the drawer opens. Press `?` again: it closes.
  6. Typing: click the project name field and type `a?b`: the field shows `a?b` and the drawer does not open; press Escape (the name edit is cancelled, the drawer stays as it was). Same in the Text tab's Track title field (undo the change afterwards). With the drawer open, focus the Text tab Artist field and press Escape: the drawer stays open.
  7. Per-tab `?`: for each tab (click the tab, then `.tab-help`): the drawer shows that topic: `document.getElementById('help-<id>').getBoundingClientRect().top - document.querySelector('.help-body').getBoundingClientRect().top` is between 0 and 20 (for Export, the last tab topic, the body may not scroll that far only if the page below is shorter than the drawer; then the heading is visible), and `document.activeElement.id === 'help-<id>'`. Clicking the same tab's `?` twice scrolls back to it after you scroll the drawer away.
  8. Contents chips: click "Keyboard shortcuts": the shortcuts heading scrolls to the top. Click "FAQ": the FAQ heading and the `#help-faq-uploads` question show.
  9. Pointer close: click Close with the mouse: the drawer closes and `document.activeElement === document.body`; Space now plays and pauses (not reopening Help). Keyboard close from the tab `?`: focus `.tab-help`, press Enter (drawer opens at the tab topic), press Escape: focus returns to `.tab-help`.
  10. Export guard: `useStore.setState({ exporting: true })` (via `appModule`): `?` does nothing; the Help button still opens and Escape closes the drawer; set `exporting` back to false.
  11. Width 900 x 768: drawer 380 px at the right edge; the header has no horizontal overflow and the Help button is fully visible; note how much of the preview the drawer covers (report it). Width 680 x 768: the drawer spans the full width. Screenshots at 1366 and 900 with the drawer open. Reset the size with preset `desktop`.
  12. Tab from the drawer's last focusable element moves focus out of the drawer (no trap).
  No debugging hooks left (`git diff` shows only the planned files).
- [ ] **Step 6: Commit** (`git add app/src/ui/helpFocus.ts app/src/ui/useHelpShortcut.ts app/src/ui/HelpDrawer.tsx app/src/ui/help.css app/src/ui/Header.tsx app/src/ui/Shell.tsx app/src/ui/shell.css app/src/App.tsx app/tests/helpFocus.test.ts`) with message `feat: help drawer with header button, tab help button and ? key` and the trailer.

---

### Task 4: The Help and FAQ text

**Files:**
- Modify: `app/src/help/content.ts` (replace the whole file)
- Test: `app/tests/helpAccuracy.test.ts` (create)

**Interfaces:**
- Consumes: the UI's own label constants (all node-safe): `layouts` (`layouts/registry.ts`), `typefaces` (`layouts/typefaces.ts`), `CUT_TRIGGERS`, `ORDERS`, `PLAYBACKS` (`ui/panels/cutsLabels.ts`), `DIALS`, `SOURCES`, `PRESETS`, `CURVES`, `TEXT_SWAP_MODES` (`ui/panels/direct/labels.ts`), `MARKER_TYPES`, `RANGE_LABEL` (`ui/timeline/markerLabels.ts`), `STEM_LABELS` (`model/stems.ts`), `markerShortcut`, `historyShortcut`, `helpKeyAction`, `KeyLike` (`ui/shortcuts.ts`). Labels that live only inside `.tsx` files (waveform styles, panel headings, button texts) are listed literally in the test; they were copied from `LayoutPanel.tsx`, `TextPanel.tsx`, `StylePanel.tsx`, `BackgroundPanel.tsx`, `AudioPanel.tsx`, `TempoPanel.tsx`, `ExportPanel.tsx`, `DirectPanel.tsx`, `DialCard.tsx`, `Timeline.tsx`, `MarkersLane.tsx`, `TransportBar.tsx`, `PreviewBar.tsx`.
- Produces: the final `HELP_TOPICS` and `FAQ` (same exports as Task 1).

Facts the text relies on (from the code, for the reviewer in Task 6): the analysis stages and "Done in N s" (`TempoPanel.tsx`, `tempoView.ts`); BPM 40 to 300 (`tempoMath.ts` `parseBpm`); offset steps 10 ms / Shift 1 ms (`TempoPanel.tsx`); confidence below 60% shows CHECK THE TEMPO (`tempoView.ts`); a drums stem drives tempo and hits when it has a clear beat (`analysis/analyze.ts`); Replace audio clears the history (`beginNewTrack` in `store.ts`) and keeps a typed title (`ingestTrack` in `project/ingest.ts`); picking a layout sets `dials.position` to its default (`LayoutPanel.tsx`); Vinyl always radial, Plain caption has no waveform (`LayoutPanel.tsx`, `layouts/plainCaption.ts`); Text swap and Next line replace the title with an alternate line (`renderer/scene.ts`, `reaction/evaluate.ts`); panels turn light for dark text (`layouts/helpers.ts` `panelFill`); the cut/flip notes (`BackgroundPanel.tsx`); export sizes 1080 x 1920 / 1920 x 1080 (`model/ratio.ts` `canvasSize`), H.264 + AAC (`export/encode.ts`), audio fade of 0.5 s (`ExportPanel.tsx` `fadeOutSec`), file names (`model/format.ts` `buildFileName`), existing files are overwritten (`getFileHandle(name, { create: true })` + `createWritable` in `export/exportProject.ts`), cancel keeps no file (`ExportPanel.tsx`), the wake lock (`export/wakeLock.ts`); the slow-path reasons (`media/fastDecode.ts` `qualifyClip`, `media/exportDecode.ts`); marker behaviour (`model/markers.ts`, `reaction/markerEffects.ts`, `MarkersLane.tsx`); keys (`Timeline.tsx`, `MarkersLane.tsx`, `ui/shortcuts.ts`, `useHistoryShortcuts.ts`, Task 2/3); undo (`state/history.ts` `HISTORY_LIMIT = 100`, `store.ts`: `removeMedia`, `addMedia`, `updateMedia`, `setRatio`, `setGrid`, `setProjectName`, stems and audio are not recorded); drafts about 2 s after a change, 14 days, newest 10 (`ui/sessionDraft.ts`, `project/draft.ts`); project file `.mvproj.json` with names and sizes only (`project/files.ts`, `project/schema.ts`, `FIRST_SAVE_NOTE`); Relink buttons (`ui/RelinkPanel.tsx`).

- [ ] **Step 1: Write the failing test** `app/tests/helpAccuracy.test.ts` (CRLF):
```ts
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
    expect(FAQ.map((f) => f.id)).toEqual(['export-time', 'slow-path', 'files-browsers', 'where-files', 'uploads', 'tempo-off', 'markers-ranges', 'undo', 'restore', 'moved-files']);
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
```
- [ ] **Step 2: Run it, expect FAIL** (the skeleton text is missing most labels and the FAQ ids).
- [ ] **Step 3: Implement.** Replace `app/src/help/content.ts` with exactly this (CRLF, ASCII; apostrophes are escaped as `\'`):
```ts
import type { FaqEntry, HelpTopic } from './types';

// Help and FAQ text: plain ASCII strings, no markup. The Help drawer renders the blocks; FAQ is exported on its own so
// the home page can reuse it. tests/helpContent.test.ts checks the structure and tests/helpAccuracy.test.ts checks that
// every control is named exactly as the UI names it.

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'start', title: 'Getting started',
    blocks: [
      { kind: 'p', text: 'Reel Maker turns a finished track into a short promo video in 9:16 (vertical) or 16:9 (wide). Everything happens in this browser tab: your audio, pictures and videos are never uploaded.' },
      { kind: 'steps', items: [
        'Audio tab: click Choose audio file, or drop your final mix on the box. The app then finds the tempo, the drum hits and the song sections. This takes a few seconds.',
        'Above the preview, pick 9:16 or 16:9 and a clip length: 15s, 30s, 60s or Full. On the timeline, drag the blue CLIP bar to choose which part of the song you use (there is no bar for Full).',
        'Layout tab: pick a layout and a waveform. Text tab: type the title and the artist.',
        'Background tab: add your own images or video clips. Turn on Cut with clips to switch between them on the beat.',
        'Direct tab: pick a reaction (Subtle, Punchy or Heavy) so the picture moves with the music.',
        'Press Play, or Space, to watch it. Then open the Export tab, pick 9:16, 16:9 or both, click Export and choose a folder. The MP4 files are written to that folder.',
      ] },
      { kind: 'note', text: 'Use Chrome or Edge on a computer. Click Save in the header to keep your work as a project file. The project file remembers your files by name and size, so leave them where they are.' },
      { kind: 'p', text: 'Press ? to open or close this Help (not while you are typing in a field). The ? button at the end of the tab row opens the help for the tab you are on.' },
    ],
  },
  {
    id: 'audio', tab: 'audio', title: 'Audio tab',
    blocks: [
      { kind: 'p', text: 'Load your song here. The beat grid, the drum lanes, the sections and the reactions all come from it. The tempo controls appear once a track is loaded.' },
      { kind: 'bullets', items: [
        'Final mix: click Choose audio file or drop a file on the box. WAV, MP3, M4A and FLAC work well. Replace audio swaps the song and keeps your design; the tempo is detected again and the undo history starts over.',
        'Tempo: the big number is the BPM. CONFIDENCE shows how sure the detection is. CHECK THE TEMPO means it is unsure: check that the bar lines on the timeline sit on the kicks. After you change the tempo it reads SET BY YOU.',
        'Half and Double fix a tempo that was found at half or twice the real speed. Set BPM: type a tempo from 40 to 300 and click Apply.',
        'Grid offset: Earlier and Later slide the beat grid in 10 ms steps (hold Shift for 1 ms) until the bar lines sit on the downbeats.',
        'Analysis shows the progress and how long it took. Re-analyze runs the detection again; if you set the tempo yourself it asks before replacing it.',
        'Stems (optional): load the Drums, Bass, Vocals and Other parts of the same mix with Choose. A drums stem with a clear beat is used for the tempo and the drum lanes. Each stem adds a level source on the Direct tab and a Waveform source on the Style tab. Remove takes one out, Clear stems takes them all out.',
      ] },
      { kind: 'note', text: 'The tempo is one steady BPM in 4/4 for the whole song. A song that speeds up or slows down drifts away from the grid.' },
    ],
  },
  {
    id: 'layout', tab: 'layout', title: 'Layout tab',
    blocks: [
      { kind: 'p', text: 'Choose how the text and the waveform sit on the picture.' },
      { kind: 'bullets', items: [
        'Layout: Poster, Headline, Minimal, Vinyl, Editorial, Spec sheet, Caption box, Plain caption, Letterbox or Waveform card. Picking one also sets Position (Style tab) to that layout\'s default.',
        'Waveform: None, Bars, Mirror, Oscilloscope, Dots or Radial. Vinyl always draws its waveform as a ring, and Plain caption has no waveform.',
      ] },
      { kind: 'p', text: 'Every layout works in both shapes. Switch between 9:16 and 16:9 above the preview to check each one.' },
    ],
  },
  {
    id: 'text', tab: 'text', title: 'Text tab',
    blocks: [
      { kind: 'p', text: 'The words on the video. Each layout places them in its own way.' },
      { kind: 'bullets', items: [
        'Small caps line, Track title, Artist, Tempo and Key fill the layout\'s text. The title follows the audio file name until you type your own.',
        'Tempo is filled in from the detected BPM until you type in it. Show tempo and key turns the tempo and key on or off.',
        'Alternate lines: two optional extra titles. Text swap on the Direct tab and Next line markers switch the title to them and back.',
        'Typeface: Grotesk, Condensed, Serif, Mono, Clean or TikTok.',
      ] },
    ],
  },
  {
    id: 'background', tab: 'background', title: 'Background tab',
    blocks: [
      { kind: 'p', text: 'Your own pictures and video clips behind the text. They stay on this computer.' },
      { kind: 'bullets', items: [
        'Backgrounds: click Choose files, or drop files or a whole folder. Images (PNG, JPEG, WebP, GIF, BMP, AVIF) and videos (MP4, MOV, M4V, WebM, MKV) work if this browser can open them. Click a tile to show it.',
        'Drag on the preview to choose which part of the picture stays in view. Each shape keeps its own framing; Reset focus puts it back.',
        'Selected: Tags (comma separated) let you filter the tiles with the tag chips. For a video, In (s) and Out (s) set the part of the clip that is used. Remove from bin takes the file out of the project.',
        'Cuts: turn on Cut with clips to switch between clips. The + in the corner of a tile adds it to the pool (the number shows its place); Add all clips adds every file and Clear pool empties it.',
        'Cut every: Beat, 2 beats, Bar, 2 bars, 4 bars, Kick, Snare or Markers (the Cut markers on the timeline). Minimum gap keeps cuts apart.',
        'Order: Sequence or Shuffle (Re-shuffle deals a new order). Playback: Keep running (clips follow the song clock) or Restart at each cut (each clip starts from its beginning).',
        'Direction (shown once the bin has a video): Flip direction plays the video backwards and forwards, flipping at the moments set by Flip every, with its own Minimum gap. The FLIPS lane on the timeline shows the reversed stretches.',
      ] },
      { kind: 'note', text: 'Cuts and flips on the beat grid need a tempo; on Kick or Snare they need the analysis. Reversed video can look steppy in the preview, but the export is exact.' },
    ],
  },
  {
    id: 'style', tab: 'style', title: 'Style tab',
    blocks: [
      { kind: 'bullets', items: [
        'Accent: the highlight colour of the layout and the played part of the waveform. Pick a swatch or a custom colour.',
        'Text colour: the colour of the text and of the unplayed part of the waveform. Dark colours suit light footage; layouts with a panel behind the text then make the panel light.',
        'Waveform height: Rest sets the height of the quietest bars and Peak the loudest. Reset puts both back.',
        'Waveform source: draw the waveform from the Mix or from one loaded stem.',
        'Adjust: Darken (a dark layer over the background), Text size and Position (top, center or bottom).',
      ] },
      { kind: 'p', text: 'Adjust settings are shared by both shapes. Override for 9:16 (or 16:9) gives the shape on screen its own value, marked OVERRIDE; Reset 9:16 goes back to the shared value.' },
    ],
  },
  {
    id: 'direct', tab: 'direct', title: 'Direct tab',
    blocks: [
      { kind: 'p', text: 'Reactions make the picture move with the music. They need the analysis, so load a track first.' },
      { kind: 'bullets', items: [
        'Reaction: Off, Subtle, Punchy or Heavy. Changing anything below makes it CUSTOM; picking a preset then asks before replacing your edits.',
        'Each card is one dial: Overlay darkness, Flash, Zoom punch, Text scale, Waveform response and Text nudge. The bar next to the name shows how much it moves right now.',
        'Source picks what drives the dial: Kick, Snare, Hat, Low energy, Mid energy, High energy, Beat phase, Bar phase or Marker (a pulse on every point marker in the clip). Drums level, Bass level, Vocals level and Other level appear when that stem is loaded. Off removes the source.',
        'Amount sets how strong it is and Release how long it takes to settle back. Advanced adds Curve (Linear, Ease or Exponential), Attack, Threshold and Invert.',
        '+ Add source stacks another source on the same dial; Remove takes one away.',
        'Text swap: Off, Every bar, Every 2 bars or Each kick switches the title between your alternate lines (set them on the Text tab).',
      ] },
    ],
  },
  {
    id: 'export', tab: 'export', title: 'Export tab',
    blocks: [
      { kind: 'p', text: 'Render the clip to MP4 files on your computer.' },
      { kind: 'bullets', items: [
        'Clip shows what will be rendered. Change it with the clip length above the preview and the CLIP bar on the timeline.',
        'Shapes: 9:16 (1080 x 1920) and 16:9 (1920 x 1080); pick one or both. Each shape is its own file. File name is filled in from the title, the shape and the length, and you can change it.',
        'Quality: 30 fps or 60 fps. Fade out fades the sound out over the last half second.',
        'Export asks for a folder and writes the files there. The bar shows the frame count, the size so far, the time spent and about how long is left. Cancel stops it and keeps no file.',
        'Export waits until the analysis has finished.',
      ] },
      { kind: 'note', text: 'Keep this tab visible and the computer awake during a long render (the app asks the browser to keep the screen on). With video backgrounds a line says Fast video decode: N of M clips; the FAQ explains it.' },
    ],
  },
  {
    id: 'timeline', title: 'Timeline and markers',
    blocks: [
      { kind: 'p', text: 'The timeline under the preview shows the whole song. The blue area is the clip that will be exported; the red line is the playhead.' },
      { kind: 'bullets', items: [
        'MIX: the waveform. Click or drag on it to move the playhead. Ctrl + mouse wheel zooms, the wheel scrolls, and Zoom in, Zoom out and Fit change the view. When zoomed in, the strip at the bottom shows the whole song.',
        'GRID: None, Bars or Beats lines from the tempo. The CLIP bar moves the clip; with a tempo it snaps to whole bars.',
        'SECTIONS: the parts the analysis found (intro, verse, build, drop, chorus, break, outro). CUTS and FLIPS appear when cuts or direction flips are on.',
        'KICK, SNARE and HATS: the detected drum hits. Mute only hides a lane; the video does not change.',
        'Stems: this button in the timeline header shows or hides the waveforms of loaded stems.',
        'Player: Play or Pause, Section start (back to the start of this section; press it again within a second for the one before), Previous marker and Next marker. The time on the right counts from the start of the clip.',
      ] },
      { kind: 'p', text: 'Markers are your own cues on the MARKERS lane. Choose a Type in the bar above the lane, then:' },
      { kind: 'bullets', items: [
        'Click the lane to place a marker. It snaps to the nearest beat when there is a tempo; hold Alt to place it exactly where you click.',
        'Drag on an empty part of the lane to draw a range. Drag a marker to move it, or the ends of a range to resize it.',
        'M drops a marker of the chosen type at the playhead. [ and ] jump to the previous and next marker in the clip.',
        'Click a marker to select it. Below the lane you can change its action, state or label, type its time in seconds, or Delete it (the Delete key works too). Escape deselects.',
        'Use detected sections copies the SECTIONS lane into section markers. It asks before replacing your own.',
      ] },
      { kind: 'table', columns: ['Type', 'What it does'], rows: [
        ['Flash', 'A quick brightening that fades out.'],
        ['Cut', 'A hard cut to the next clip when Cut with clips is on.'],
        ['Punch', 'A quick zoom that eases back.'],
        ['Next line', 'Switches the title to the next alternate line from the Text tab.'],
        ['Blank', 'Hides the text, waveform and layout shapes for a moment, then fades them back.'],
        ['Section', 'Names a part of the song. Section start jumps between them.'],
        ['Range', 'Changes the look for a stretch of time. Pick its State next to Type, or change it later below the lane.'],
      ] },
      { kind: 'table', columns: ['Range state', 'Look'], rows: [
        ['Breakdown', 'Darker, a quieter waveform and slightly smaller text.'],
        ['Drop', 'Brighter, a little zoom and bigger text.'],
        ['Blackout', 'The background goes fully black.'],
        ['Freeze', 'The reactions and the Flash and Punch markers calm down.'],
        ['Spotlight', 'Darker, with a bigger waveform and bigger text.'],
        ['Fade to black', 'Fades to black across the whole range.'],
        ['Fade from black', 'Starts black and fades in across the range.'],
        ['Fade to white', 'Fades to white across the whole range.'],
        ['Fade from white', 'Starts white and fades in across the range.'],
        ['Hold black', 'Fully black for the whole range.'],
        ['Hold white', 'Fully white for the whole range.'],
      ] },
      { kind: 'note', text: 'Markers outside the clip are greyed out and have no effect. Ranges ease in and out over a quarter of a beat; fades and holds have no ramp. Where ranges overlap, the one that starts later wins. Text and waveform stay on top of Blackout, the fades and the holds.' },
    ],
  },
  {
    id: 'shortcuts', title: 'Keyboard shortcuts',
    blocks: [
      { kind: 'table', columns: ['Key', 'What it does'], rows: [
        ['Space', 'Play or pause'],
        ['Left / Right arrow', 'Move the playhead 0.5 s back or forward'],
        ['Shift + Left / Right arrow', 'Move the playhead 5 s'],
        ['M', 'Drop a marker of the chosen type at the playhead'],
        ['[ and ]', 'Jump to the previous or next marker in the clip and select it'],
        ['Delete', 'Delete the selected marker'],
        ['Esc', 'Deselect the marker and close Help'],
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Shift + Z or Ctrl + Y', 'Redo'],
        ['?', 'Open or close Help'],
        ['Alt + click or drag', 'Place or move a marker without snapping to the beat'],
        ['Shift + click', 'On Earlier or Later: move the grid by 1 ms instead of 10 ms'],
        ['Ctrl + mouse wheel', 'Zoom the timeline'],
      ] },
      { kind: 'note', text: 'While you type in a text field the keys type instead, and Ctrl + Z undoes your typing. Space and the arrow keys also wait while a button or slider has focus. During an export only Esc (to close Help) works. On a Mac, use Cmd instead of Ctrl for undo and redo.' },
    ],
  },
  {
    id: 'faq', title: 'FAQ',
    blocks: [{ kind: 'p', text: 'Short answers to common questions.' }],
  },
];

export const FAQ: FaqEntry[] = [
  {
    id: 'export-time', question: 'Why does an export take a while?',
    answer: [
      { kind: 'p', text: 'Every frame is drawn at full size (1080 x 1920 or 1920 x 1080) and encoded in your browser, 30 or 60 times for each second of video. Image backgrounds are quick. Video backgrounds take longer because each frame of the clip has to be read.' },
      { kind: 'p', text: 'With video backgrounds, the line Fast video decode: N of M clips says how many clips were read the fast way. Clips on the slower seek path are listed after Seek path with the reason; they still export correctly. Keep the tab visible: a hidden tab can slow the render down.' },
    ],
  },
  {
    id: 'slow-path', question: 'Why does a video clip use the slow path?',
    answer: [
      { kind: 'p', text: 'The fast path reads H.264 video in MP4 or MOV files. A clip uses the seek path instead when it is another format (such as WebM or MKV), another codec (such as HEVC from a phone set to high efficiency), a rotated phone video, a file with an edit list, a fragmented MP4, or when the browser cannot decode it this way.' },
      { kind: 'note', text: 'For the fastest export, save your clips from your editor or converter as H.264 MP4.' },
    ],
  },
  {
    id: 'files-browsers', question: 'Which files and browsers work?',
    answer: [{ kind: 'bullets', items: [
      'Browser: Chrome or Edge on a computer. Other browsers miss the folder picker or the video encoder the app needs and show an Unsupported browser page.',
      'Audio: WAV, MP3, M4A and FLAC work well. AAC, OGG, Opus, AIFF and WebM audio work when the browser can decode them.',
      'Images: PNG, JPEG, WebP, GIF, BMP and AVIF.',
      'Video: MP4, MOV, M4V, WebM and MKV, when the browser can play them. H.264 MP4 exports fastest.',
      'Exports are MP4 files with H.264 video and AAC sound.',
    ] }],
  },
  {
    id: 'where-files', question: 'Where do my exported files go?',
    answer: [{ kind: 'p', text: 'Into the folder you pick after clicking Export, with the names shown under File name (for example your-track_9x16_30s.mp4). A file with the same name in that folder is replaced. Save writes your project file (.mvproj.json) wherever you choose.' }],
  },
  {
    id: 'uploads', question: 'Is anything uploaded?',
    answer: [{ kind: 'p', text: 'No. The app runs entirely in your browser. Your audio, stems, pictures, videos, projects and exports stay on this computer, and there is no account. The browser\'s own storage keeps a draft of your session and where the files you opened are.' }],
  },
  {
    id: 'tempo-off', question: 'Why is the tempo a little off, and how do I fix it?',
    answer: [
      { kind: 'p', text: 'The detector finds one steady tempo for the whole song. It can land on half or double the real speed, or slightly off (146.8 instead of 148, for example), and a song that changes speed cannot follow one grid. Check that the bar lines sit on the kicks across the song, then on the Audio tab:' },
      { kind: 'steps', items: [
        'Half or Double when the tempo is about half or twice what it should be.',
        'Set BPM: type the real tempo and click Apply.',
        'Grid offset: Earlier or Later until the bar lines sit on the downbeats (hold Shift for 1 ms steps).',
      ] },
      { kind: 'p', text: 'Re-analyze asks before it replaces a tempo you set.' },
    ],
  },
  {
    id: 'markers-ranges', question: 'What do the markers and range states do?',
    answer: [{ kind: 'p', text: 'Point markers fire at one moment: Flash, Cut, Punch, Next line and Blank. Range markers change the look for a stretch: Breakdown, Drop, Blackout, Freeze, Spotlight, the four fades and the two holds. Section markers name parts of the song. Timeline and markers in this Help lists what each one does.' }],
  },
  {
    id: 'undo', question: 'What does undo cover?',
    answer: [
      { kind: 'p', text: 'Undo and Redo (in the header and above the markers, or Ctrl + Z and Ctrl + Shift + Z) step through your last 100 changes to the project: layout, text, colours, Adjust settings, reactions, cuts, the clip, tempo changes you make, markers, the chosen background and its framing.' },
      { kind: 'p', text: 'It does not cover loading audio or stems, adding or removing files in the background bin, tags and In and Out points, the 9:16 or 16:9 view, the grid, the project name or the export settings. Opening a project or loading new audio starts a fresh history, and undo is off during an export.' },
    ],
  },
  {
    id: 'restore', question: 'What is the Restore prompt?',
    answer: [
      { kind: 'p', text: 'While you work, the app keeps a draft of your unsaved session in this browser, a couple of seconds after each change. If the tab closes before you save, the next start shows Restore your last session? with the draft\'s name and time.' },
      { kind: 'bullets', items: [
        'Restore brings the draft back. The browser may ask you to allow access to your files again, or the Relink files window may ask you to find them.',
        'Discard deletes the drafts.',
      ] },
      { kind: 'p', text: 'Drafts are kept for 14 days (the newest 10). Saving a project file is still the safe copy.' },
    ],
  },
  {
    id: 'moved-files', question: 'What happens when I move or rename my files?',
    answer: [
      { kind: 'p', text: 'A project file lists your audio, stems and background files by name and size; it does not contain them. When you open it, the app looks for the files it remembers. If some cannot be found, the Relink files window lists them:' },
      { kind: 'bullets', items: [
        'Locate folder picks a folder and searches it, and the folders inside it, for the missing files.',
        'Allow access lets the browser read the files it remembers again.',
        'Pick file chooses one file by hand; Skip leaves a clip or stem out.',
        'If the track is missing, locate it, or click Use a different track to keep the look and start fresh with a new song.',
        'Open project opens it once the track is found.',
      ] },
    ],
  },
];
```
- [ ] **Step 4: Run both help tests, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks.** If a label check fails, fix the text (not the test) unless the test copied a label wrongly from the code; say which. Browser check: open the drawer, read every topic (`get_page_text` of `.help-body`), check the tables render with equal columns, the FAQ shows ten questions, nothing overflows horizontally at 1366 and 900 px (`.help-body` `scrollWidth <= clientWidth`), and the shortcut table's first column does not wrap. Screenshot the Timeline and markers topic and the FAQ.
- [ ] **Step 5: Commit** (`git add app/src/help/content.ts app/tests/helpAccuracy.test.ts`) with message `docs: in-app help and FAQ text` and the trailer.

---

### Task 5: README and screenshots

**Files:**
- Create: `README.md` (repository root, LF, ASCII), `Docs/images/reel-maker.png`, `Docs/images/help-drawer.png`
- Replace: `app/README.md` (keep CRLF)
- Scratch only (your scratchpad directory, never in the repo): `shot.mjs`, `readme-setup.js`

**Interfaces:**
- Consumes: the running dev server, the DOM contract of Task 3, `openHelp` and `setRatio` from the store, Microsoft Edge at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` (if it is elsewhere, find it with `Get-ChildItem 'C:\Program Files*\Microsoft\Edge\Application\msedge.exe'` and change the `EDGE` constant).
- Produces: two PNGs of about 150 to 260 KB each (1440 x 900), and the README.

Why this method: the Browser pane's screenshots are returned to the agent only and cannot be written to disk; `canvas.toDataURL` of the preview shows only the video frame, not the app. The script below (tested on 2026-10-10 while writing this plan; it produced a correct 147 KB 1440 x 900 PNG with markers, the Poster layout and the generated background) starts a throwaway headless Edge with its own temporary profile, talks to it over `--remote-debugging-pipe` with Node built-ins only, runs the setup in the page and saves `Page.captureScreenshot`.

- [ ] **Step 1: Write the two scratch files** in your scratchpad directory.
  `shot.mjs`:
```js
// Screenshot of the running app in a fresh headless Edge, driven over the DevTools pipe (no packages needed).
// Usage: node shot.mjs <url> <out.png> <width> <height> <setup.js> <mode>
// The setup file is evaluated in the page after the app shell appears; the text __MODE__ in it is replaced by <mode>.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, w, h, setupFile, mode = 'main'] = process.argv.slice(2);
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = mkdtempSync(join(tmpdir(), 'shot-'));
const proc = spawn(EDGE, [
  '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', `--window-size=${w},${h}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const toBrowser = proc.stdio[3], fromBrowser = proc.stdio[4];
let buf = '', seq = 0;
const waiting = new Map();
fromBrowser.on('data', (d) => {
  buf += d.toString('utf8');
  let i;
  while ((i = buf.indexOf('\0')) >= 0) {
    const msg = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    const p = msg.id ? waiting.get(msg.id) : null;
    if (p) { waiting.delete(msg.id); if (msg.error) p.ko(new Error(JSON.stringify(msg.error))); else p.ok(msg.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
  const m = { id: ++seq, method, params, ...(sessionId ? { sessionId } : {}) };
  waiting.set(m.id, { ok, ko });
  toBrowser.write(JSON.stringify(m) + '\0');
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await s('Page.enable');
  await s('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile: false });
  await s('Page.navigate', { url });
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) { await sleep(500); ready = await evaluate("!!document.querySelector('.shell')"); }
  if (!ready) throw new Error('the app shell did not appear (is the dev server running?)');
  console.log('setup:', await evaluate(readFileSync(setupFile, 'utf8').replaceAll('__MODE__', mode)));
  await sleep(1000);
  const shot = await s('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('wrote', out);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  proc.kill();
  await sleep(1500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Edge may still hold a file; the OS temp folder cleans it later */ }
}
```
  `readme-setup.js`:
```js
(async () => {
  const MODE = '__MODE__';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clickTab = (name) => [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.trim().toLowerCase() === name).click();
  const setFile = (input, file) => { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
  // The app's own module instances: import the exact URLs the page loaded (they may carry a ?t= version).
  const appModule = (path) => import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes(path)) ?? path);

  // 1. Synthetic track: 60 s, 120 BPM kick clicks, a louder noisy second half (nothing copyrighted).
  const sr = 22050, secs = 60, bpm = 120, n = sr * secs, d = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (let b = 0; b * 60 / bpm < secs; b++) { const i0 = Math.round(b * 60 / bpm * sr); for (let k = 0; k < 2500 && i0 + k < n; k++) d[i0 + k] += Math.sin(2 * Math.PI * 60 * k / sr) * Math.exp(-k / 500) * 0.8; }
  for (let i = n / 2; i < n; i++) d[i] += rnd() * 0.12;
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  clickTab('audio'); await sleep(200);
  setFile([...document.querySelectorAll('input[type=file]')].find((x) => (x.accept || '').includes('audio')), new File([buf], 'Demo Track.wav', { type: 'audio/wav' }));
  for (let i = 0; i < 60 && !/Done in/.test(document.body.innerText); i++) await sleep(500);

  // 2. A generated square background (gradient and rings), so neither shape shows the tight-crop warning.
  const c = new OffscreenCanvas(1600, 1600), g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 1600, 1600); grad.addColorStop(0, '#1B2A4A'); grad.addColorStop(1, '#E40F00');
  g.fillStyle = grad; g.fillRect(0, 0, 1600, 1600);
  for (let k = 0; k < 16; k++) { g.strokeStyle = `rgba(255,207,64,${0.12 + k * 0.04})`; g.lineWidth = 6; g.beginPath(); g.arc(800, 800, 40 + k * 48, 0, Math.PI * 2); g.stroke(); }
  const png = await c.convertToBlob({ type: 'image/png' });
  clickTab('background'); await sleep(300);
  setFile([...document.querySelectorAll('input[type=file]')].find((x) => (x.accept || '').includes('image')), new File([png], 'rings.png', { type: 'image/png' }));
  await sleep(1500);

  // 3. Layout, text and a few markers through the app's store; park the playhead inside the Drop range.
  const { useStore } = await appModule('/src/state/store.ts');
  const { transport } = await appModule('/src/audio/transport.ts');
  useStore.getState().updateProject((p) => ({ ...p, layoutId: 'poster', text: { ...p.text, title: 'Demo Track', artist: 'Synthetic' }, markers: [
    { id: 'k901', kind: 'section', t: 0, label: 'Intro' }, { id: 'k902', kind: 'point', t: 4, action: 'flash' },
    { id: 'k903', kind: 'range', t: 8, end: 12, state: 'drop' }, { id: 'k904', kind: 'point', t: 16, action: 'punch' },
  ] }));
  transport.seek(9);
  await sleep(500);
  if (MODE === 'help') {
    useStore.getState().setRatio('16:9');
    clickTab('layout');
    const s = useStore.getState();
    if (typeof s.openHelp !== 'function') return 'no Help drawer in this build';
    s.openHelp('timeline');
  } else {
    clickTab('direct');
  }
  await sleep(1000);
  const st = useStore.getState();
  return `${MODE}: ${st.project.markers.length} markers, layout ${st.project.layoutId}, ratio ${st.ratio}, t ${transport.time().toFixed(2)}`;
})()
```
- [ ] **Step 2: Capture.** With the dev server up (Global Constraints), from the repository root:
  `mkdir -p Docs/images` (PowerShell: `New-Item -ItemType Directory -Force Docs\images`), then
  `node <scratchpad>/shot.mjs http://127.0.0.1:5173/ Docs/images/reel-maker.png 1440 900 <scratchpad>/readme-setup.js main`
  `node <scratchpad>/shot.mjs http://127.0.0.1:5173/ Docs/images/help-drawer.png 1440 900 <scratchpad>/readme-setup.js help`
  Expect `setup: main: 4 markers, layout poster, ratio 9:16, t 9.00` and `setup: help: 4 markers, layout poster, ratio 16:9, ...`. Look at both PNGs with the Read tool: the first shows the app with "Demo Track.wav", the Poster layout over the ring background, the Direct tab and the four markers on the MARKERS lane; the second the 16:9 preview with the Help drawer open at "Timeline and markers". No real names, files or personal data may appear. Check the files: `python -c "import sys;[print(p, open(p,'rb').read(8)==b'\x89PNG\r\n\x1a\n', len(open(p,'rb').read())) for p in sys.argv[1:]]" Docs/images/reel-maker.png Docs/images/help-drawer.png` (True and under 400000 bytes each; if larger, capture at 1280 x 800). Confirm no `shot-*` profile folders are left in `%TEMP%` and no headless Edge is running (`Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match 'remote-debugging-pipe' }` is empty). Also open the app in the Browser pane (`mcp__Claude_Browser__navigate` to `http://127.0.0.1:5173/`, then a `computer` screenshot) and compare it with the PNG: same UI.
  If the script ever fails: the fallback is a preview-only image. In the Browser pane run the setup, then in `javascript_tool` `document.querySelector('canvas[aria-label="Video preview"]').toDataURL('image/png').length` to size it, and return it in 30000-character slices (`.slice(i, i + 30000)`), write the slices in order to a scratch text file with the Write tool, and decode with `python -c "import base64,sys;d=open(sys.argv[1]).read().split(',',1)[1];open(sys.argv[2],'wb').write(base64.b64decode(d))" <slices.txt> Docs/images/preview.png`. Say in the report which method was used.
- [ ] **Step 3: Write `README.md`** at the repository root (LF, ASCII) with exactly this content:
````markdown
# Reel Maker

Turn a finished track into a beat-reactive promo video for social media, in 9:16 and 16:9, right in your browser.

![Reel Maker with a synthetic demo track loaded: the Direct tab, the preview and the timeline with markers](Docs/images/reel-maker.png)

Reel Maker reads your mix (tempo, drum hits, song sections), lets you choose a layout, text and your own images and video clips, and makes the picture react to the music. It runs on your computer: nothing is uploaded.

## What it does

- Finds the tempo, the kick, snare and hat hits and the song sections, in the browser.
- Reactions: drive overlay darkness, flash, zoom punch, text scale, waveform response and text nudge from the kick, snare, hats, energy bands, beat and bar phase, markers or stem levels. Presets: Subtle, Punchy, Heavy.
- Cuts between your clips and images on the beat, on drum hits or on markers, and optional reverse-playback flips for video.
- Markers on the timeline: flash, cut, punch, next line and blank points; breakdown, drop, blackout, freeze and spotlight ranges; fades and holds to black or white; named sections.
- Optional stems (drums, bass, vocals, other) for the tempo, the drum lanes and extra reaction sources.
- 10 layouts, 6 waveform styles, 6 typefaces, an accent colour and a text colour.
- Exports 15 s, 30 s, 60 s or the full song as MP4 in 9:16 (1080 x 1920) and 16:9 (1920 x 1080) at 30 or 60 fps, with fast decoding of H.264 MP4 video backgrounds.
- Save and reopen projects, an automatic session draft, and undo and redo for project edits.
- Local only: your audio, video, projects and exports never leave your machine.

## Quick start

1. Open the app (see "Running the app" below) in Chrome or Edge on a computer.
2. Audio tab: click "Choose audio file" and pick your final mix. The analysis takes a few seconds.
3. Above the preview, pick 9:16 or 16:9 and a clip length. Drag the CLIP bar on the timeline to choose the part of the song.
4. Layout and Text tabs: pick a layout and a waveform, type the title and the artist.
5. Background tab: add images or video clips. Turn on "Cut with clips" to cut between them on the beat.
6. Direct tab: choose a reaction preset.
7. Export tab: choose the shapes and the frame rate, click Export and pick a folder. The MP4 files are written to that folder.

In the app, press `?` or click Help in the header for the full guide, the keyboard shortcuts and the FAQ. The Help and FAQ text lives in `app/src/help/content.ts`.

![The Help drawer open at "Timeline and markers", next to the 16:9 preview](Docs/images/help-drawer.png)

### Running the app

You need Node.js 20 and npm.

```
cd app
npm install
npm run dev        # development server on http://localhost:5173
```

Or build the static site:

```
npm run build      # writes app/dist
npm run preview    # serves app/dist on http://localhost:4173
```

`app/dist` can be put on any static web server. Serve it from `localhost` or over HTTPS: opening `index.html` straight from the disk does not work (the browser blocks the app's scripts and the file pickers there).

## Requirements and known limits

- Chrome or Edge on a desktop or laptop; developed and tested on Windows. The app needs the File System Access API (file and folder pickers), WebCodecs (video and audio encoders), OffscreenCanvas and Web Audio. Other browsers get an "Unsupported browser" page.
- Nothing is uploaded and there is no account or server. Session drafts and remembered file locations are kept in the browser's own storage.
- Files: there is no fixed size limit for audio or video, but everything is decoded into memory. A 4-minute mix takes roughly 60 to 90 MB; a mix with four stems about half a gigabyte, more while analysing. Project files are small JSON lists of your files (at most 5 MB).
- A project file stores file names and sizes, not the media. Keep the files, or point the app to them again in the Relink window when they move.
- One steady tempo per track, in 4/4. Songs that change tempo drift from the grid. The detector can land on half or double time; fix it with Half, Double, Set BPM and the grid offset.
- Fast video decode covers H.264 video in MP4 or MOV. Other clips (WebM, HEVC, rotated phone videos, edit lists, fragmented MP4) fall back to a slower seek path automatically, and the export says which clips did and why.
- Long renders run in the open tab: keep it visible and the computer awake.

## For developers

### Scripts

Run these in `app/`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type check (`tsc --noEmit`) and production build to `dist/` |
| `npm run preview` | Serve the build |
| `npm test` | Unit tests (vitest, node environment) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run analyze:samples` | Runs the analysis on local tracks in `Docs/Sample Tracks` (kept out of the repository; needs `ffmpeg` on the PATH) and prints BPM, hits and sections |

### Dev pages

- `/#controls`: the slider and dial gallery.
- `/#layouts`: every layout in both shapes.
- `/spike.html`: the render-time spike.
- `/soak.html`: the long-render and memory soak test.
- `/decodecheck.html`: checks the fast video decode path frame by frame against a clip ("Check my file").

### Code map (`app/src`)

| Folder | What is in it |
| --- | --- |
| `analysis/` | Tempo, drum hits, sections and energy, run in a Web Worker |
| `audio/` | Decoding, waveform peaks and the playback transport |
| `cuts/` | Planning and scheduling cuts between clips |
| `direction/` | The reverse-playback clock for direction flips |
| `engine/` | `frameState`: everything that is on screen at time t |
| `export/` | The export pipeline (WebCodecs and mp4-muxer), progress and wake lock |
| `help/` | The Help and FAQ text as typed data |
| `layouts/` | The ten layouts as pure draw-command builders |
| `media/` | Importing images and video, background sources and the fast video decode path |
| `model/` | Project types, markers, the clip window and presets |
| `project/` | Save, open, session drafts and relinking |
| `reaction/` | Signals, mappings and marker effects |
| `renderer/` | The scene and canvas drawing shared by preview and export |
| `state/` | The zustand store and the undo history |
| `ui/` | The React UI: shell, panels, preview, timeline and Help drawer |
| `dev/`, `spike/`, `soak/` | Dev pages |
| `support/`, `tokens/` | The browser check, design tokens and fonts |

### The core idea

Everything the picture shows is a pure function of the project, the analysis and the time. `engine/frameState.ts` and `renderer/scene.ts` are used by both the live preview and the export, so the exported video matches the preview frame for frame. That path reads no clock and uses no randomness (a shuffle uses a seed saved in the project).

### Tests

Pure modules are unit tested with vitest in a node environment (`app/tests/*.test.ts`), including snapshot tests of every layout in both shapes. Browser-only behaviour (WebCodecs, file pickers, playback) is covered by the manual checklist.

### Docs

- `Docs/PRD`: the product requirements.
- `Docs/Design`: the NASA Punk x Braun style guide, UI kit and data-viz tokens.
- `Docs/superpowers/specs`: one design spec per phase; `Docs/superpowers/plans`: the implementation plans.
- `Docs/backlog.md`: ideas kept for later.
- `Docs/manual-test-checklist.md`: the browser checks, phase by phase.
- `Docs/images`: the screenshots in this README.
````
  (If the fallback preview image was used in Step 2, change the image lines to it and say so.)
- [ ] **Step 4: Replace `app/README.md`** (keep CRLF) with:
```markdown
# Reel Maker app

This folder holds the app. Everything about it (what it does, how to run it, the scripts, the dev pages and the code map) is in the [README at the repository root](../README.md).
```
- [ ] **Step 5: Check.** ASCII scan of both READMEs (`python -c "import sys;[print(p, all(c<128 for c in open(p,'rb').read())) for p in sys.argv[1:]]" README.md app/README.md`); `README.md` is LF; every path the README names exists (`app/src/help/content.ts`, `Docs/images/*.png`, each folder in the code map, `app/spike.html`, `app/soak.html`, `app/decodecheck.html`, `app/scripts/analyze-samples.ts`); run `npm run build` and `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` in the background and open `http://127.0.0.1:4173/` in the Browser pane: the app loads (this backs the README's static-site claim); stop that server. The full suite stays green (`npx vitest run`).
- [ ] **Step 6: Commit** (`git add README.md app/README.md Docs/images/reel-maker.png Docs/images/help-drawer.png`) with message `docs: readme with quick start, limits, developer guide and screenshots` and the trailer.

---

### Task 6: Independent accuracy review, checklist and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-10-readme-and-help-design.md` (LF, ASCII), `Docs/manual-test-checklist.md` (CRLF), and any of `app/src/help/content.ts`, `README.md` the review corrects

- [ ] **Step 1: Accuracy review (a reviewer who did not write the text).** Read every sentence of `README.md`, every Help topic and every FAQ answer, and check each claim against the code, the specs and the app in the Browser pane (synthetic track). List each claim that is wrong, unverifiable or stale with the file and line that shows it; the implementer fixes the text (and the label tests if a label really changed) and the reviewer re-checks. The minimum list to verify:
  - Labels and options: every control name in each tab topic against the panel source (`ui/panels/*.tsx`, `direct/DialCard.tsx`, `direct/labels.ts`, `cutsLabels.ts`), `PreviewBar.tsx`, `TransportBar.tsx`, `Timeline.tsx`, `MarkersLane.tsx`, `markerLabels.ts`, `layouts/registry.ts`, `layouts/typefaces.ts`; the clip lengths offered (`model/clip.ts` `availableLengths`: longer ones are hidden for short tracks).
  - Keys: every row of the shortcut table against `Timeline.tsx` (Space; Left/Right 0.5 s; Shift 5 s; ignored inside input, select, textarea, button, `[role=slider]` and while exporting), `MarkersLane.tsx` with `markerShortcut` (M not with Alt or repeat; `[`/`]` only markers inside the clip, select the marker; Delete; Escape; ignored in text entry, while exporting, with Relink open), `useHistoryShortcuts.ts`/`historyKeyAction` (Ctrl or Cmd; text fields keep their own undo), `useHelpShortcut.ts`/`helpKeyAction`; Alt for free placement and Shift on Earlier/Later (`TempoPanel.tsx`); Ctrl + wheel zoom and wheel pan (`Timeline.tsx`). Press each key in the browser once.
  - Audio and analysis: BPM range and step sizes (`tempoMath.ts`, `TempoPanel.tsx`), the CHECK THE TEMPO threshold (`tempoView.ts`), drums-stem use (`analysis/analyze.ts`), the history reset on Replace audio (`beginNewTrack`), the title rule (`ingestTrack`), the accepted audio types (`project/pickers.ts`, the error text in `ingest.ts`).
  - Background: accepted image and video types (`media/import.ts`, `project/pickers.ts`), framing per shape and Reset focus (`Preview.tsx`, `BackgroundPanel.tsx`), every cut and direction option and note.
  - Style: what the accent and text colour colour (`layouts/helpers.ts` `waveColors`, `panelFill`), overrides per shape (`StylePanel.tsx`).
  - Direct: preset behaviour and CUSTOM (`reaction/edit.ts`, `DirectPanel.tsx`), the Marker source (`reaction/markerEffects.ts` `pulseTimes`), stem sources only when loaded (`direct/labels.ts`), Text swap replaces the title (`renderer/scene.ts`).
  - Export: sizes (`model/ratio.ts`), codecs and the 0.5 s audio fade (`export/encode.ts`, `ExportPanel.tsx`), file names and overwrite (`model/format.ts`, `export/exportProject.ts`), Cancel keeps no file, the wake lock and the "keep visible" note (`export/wakeLock.ts`), the wait for the analysis.
  - Markers: snapping to beats, merge, ranges ramps and overlap rules, what each point and range does (`model/markers.ts`, `reaction/markerEffects.ts`, the 3c-1 spec), "outside the clip has no effect", "text and waveform stay on top" (render order in `renderer/renderFrame.ts`).
  - FAQ: the decode report text (`media/fastDecode.ts` `formatDecodeReport`), every slow-path reason (`qualifyClip`, `exportDecode.ts`), the browser check (`support/browserCheck.ts`, `main.tsx`), "nothing uploaded" (no network calls in `src`: `git grep -n "fetch(\|XMLHttpRequest\|WebSocket\|sendBeacon" app/src` shows only local uses, and fonts come from `@fontsource` packages), the undo coverage (`state/store.ts`: which actions go through `commit`; `HISTORY_LIMIT`), the draft timing and retention (`ui/sessionDraft.ts`, `project/draft.ts`), Restore and Discard (`RestorePrompt.tsx`), Relink buttons (`RelinkPanel.tsx`), the project file content and `.mvproj.json` (`project/files.ts`, `project/schema.ts`).
  - README: scripts and ports (`app/package.json`, Vite defaults 5173 and 4173), dev pages exist (`app/vite.config.ts` inputs, `App.tsx` hashes), the code map against `ls app/src`, the memory figures (phase 4c spec), the 5 MB project limit (`project/load.ts` `MAX_FILE_BYTES`), "Serve it from localhost or over HTTPS", the claim that every layout has a snapshot test (`tests/layouts.snapshot.test.ts`).
  Also note (do not fix unless trivial and asked): `Docs/manual-test-checklist.md` Phase 3c-1 says "With Snap on" but the app has no Snap toggle (snapping is automatic with a tempo; Alt places freely).
- [ ] **Step 2: Add a "Deviations and decisions" section to the spec** (ASCII, keep its LF endings): the per-tab `?` is one button at the end of the tab row (the panels have no heading); the drawer is on the right edge as specified, so at 900 px it covers part of the preview (the spec's "over the panels" does not match the layout, where the panels are on the left); `?` toggles; focus returns to the opener only after a keyboard close (a pointer close releases focus so Space keeps playing); Escape closes Help outside text fields and still deselects a marker; `helpSeq` makes a repeated per-tab `?` scroll again; content checks include a drift guard against UI labels and key handlers; screenshots are made with a scratch headless-Edge script (the Browser pane cannot write files) and the app's modules must be imported by their loaded URL; no licence section (none chosen); anything else the implementers or the reviewer changed (from the Task 3 to 5 reports and Step 1). Follow-ups: the home page reusing `FAQ`, search in Help, a first-run tour, screenshots inside Help topics, a changelog.
- [ ] **Step 3: Add a "Help and README" section to the manual checklist** (CRLF, after the last section), for the user in Chrome or Edge:
  - Click Help in the header: the drawer opens on the right, the preview keeps playing, and Close or Esc closes it.
  - Press `?` (Shift + /) with nothing selected: Help opens; press it again: it closes. Type `?` in the project name and in the Text tab title: it types, Help does not open.
  - On each tab, click the round `?` at the end of the tab row: Help opens at that tab's section.
  - With Help open, Space, the arrow keys, M, [ ], Delete and Ctrl+Z still work as before; after closing Help with the mouse, Space plays (it does not reopen Help).
  - During an export `?` does nothing, and Help can still be opened from the header and closed.
  - Read the Help for each tab you use and the FAQ: anything that does not match what you see, or that is unclear, goes in the feedback.
  - At a narrow window (about 900 px) the drawer still fits and can be closed; note whether covering part of the preview bothers you.
  - Open the repository page (or `README.md` in a Markdown viewer): the screenshots show, the quick start works as written on a real track, and `npm run build` then `npm run preview` serves a working app.
- [ ] **Step 4: Final verification.** `npx tsc --noEmit`, `npx vitest run` (report the real count: 1232 before this plan plus the new tests), `npm run build`, the ASCII scan, CRLF checks on every new source and test file, LF and ASCII on `README.md`, the spec and this plan; `git status` lists nothing under `app/tests/__snapshots__`. In the browser repeat a short smoke test: Help from the header, `?`, one per-tab `?`, Esc, focus return, Space after a pointer close. Commit the docs (`git add Docs/superpowers/specs/2026-10-10-readme-and-help-design.md Docs/manual-test-checklist.md` plus any corrected `app/src/help/content.ts` or `README.md` by path) with message `docs: readme and help review fixes, deviations and manual checklist` and the trailer. `git status` afterwards shows only `?? Docs/Josh-Update-Ideas.md`.

---

## Self-review

**Spec coverage.**
- README layers (title, one sentence, screenshot from a synthetic track, feature list; user quick start with browser, opening, files, Help and FAQ pointer; requirements and limits incl. browser, no upload, file sizes, one tempo, H.264 fast decode with fallback; developer setup, scripts incl. `analyze:samples`, dev pages, the `app/src` map, the core idea, the Docs layout, the test approach; licence only if chosen): Task 5 Step 3 has the full text; `app/README.md` pointer in Step 4; screenshots in `Docs/images/` (2 PNGs) in Step 2, with a tested save-to-disk method.
- Help drawer opening (header button, `?` outside text entry and exports, Esc and close button), view-only store state: Tasks 2 and 3. Layout (right edge, about 380 px, full width under 700 px, contents list, one scrolling page, focus in and back, `role="dialog"` with a label, non-modal): Task 3 (the focus-back rule refined for pointer closes, documented). Topics with the spec's ids matching `TabId`, plus timeline, shortcuts, faq: Task 1 model, Task 4 text. Per-tab `?` that scrolls to the topic: Task 3 (`helpSeq`). Content source `app/src/help/content.ts` with `HELP_TOPICS` and a separately exported `FAQ`, plain strings, five block kinds, no dependency: Tasks 1 and 4. FAQ starter set (all ten subjects): Task 4.
- Accuracy review by an independent reviewer, shortcut table against the real handlers: Task 6 Step 1 plus the automated drift guard in Task 4.
- Testing: content integrity (unique ids, every TabId has a topic, no empty blocks, equal table columns, referenced ids exist via `HELP_TOPIC_IDS`/`HELP_TAB_IDS` and the compile-time check), the `?` rule (text entry, exports, modifiers, Relink), store actions (Tasks 1 and 2); browser checks at 1366 and 900 px with the preview playing (Task 3); manual checklist (Task 6).

**Placeholder scan.** Every code step has complete code; the full Help, FAQ and README text is in Tasks 4 and 5. The Task 1 skeleton text is real text that Task 4 replaces as a whole file. The only conditional steps are the screenshot fallback and the review fixes, both with exact instructions.

**Type consistency.** `HelpTopicId` (Task 1) types `helpTopic` and `openHelp` in the store (Task 2) and the drawer's anchors (Task 3). `helpKeyAction(e, target, { exporting, relinkOpen, helpOpen })` (Task 2) is called by `useHelpShortcut` (Task 3) and by the accuracy test (Task 4). `closeHelp({ returnFocus })`/`toggleHelp({ returnFocus })` set `helpReturnFocus`, which `focusAfterClose` reads in the drawer's cleanup. `HELP_BUTTON_ID` and `HELP_DRAWER_ID` come from `helpFocus.ts` for both `Header.tsx` and `HelpDrawer.tsx`. `HELP_TOPICS` keeps the `HelpTopic[]` type in both versions of `content.ts`, so Task 3's drawer compiles against either.
