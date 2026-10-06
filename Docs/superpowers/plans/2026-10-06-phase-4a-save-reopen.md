# Phase 4a: Save and Reopen Projects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Save a project to a plain JSON file and reopen it (with file handles for one-click reopen, a relink flow, a "use a different track" template path and a session draft), loading untrusted files defensively; this also fixes the loose ends from earlier phases (defaults merge, clamping, mapping id reseeding).

**Architecture:** A new `app/src/project/` module: pure `schema`/`load`/`refs` (fully unit-tested), failure-tolerant storage (`handles`, `draft`) written against an injectable key-value interface so tests need no browser, `files` flows for Open/Save, and UI (`ProjectBar`, `RelinkPanel`). The store gains the original `File` and optional handle for the track and each media item, a `dirty` flag, a project name and one `applyLoaded` action. Spec: `Docs/superpowers/specs/2026-10-06-phase-4a-save-reopen-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2 (test environment is `node`: no DOM, no IndexedDB; use injected fakes).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. Do not add dependencies (no `fake-indexeddb`, no schema libraries): write plain TypeScript.
- Everything stays on the user's machine: no network calls, nothing uploaded.
- A project file is untrusted input: size cap 5 MB, only known keys are read, every field is type-checked and falls back to its default, numbers are clamped and must be finite, strings are length-capped, nothing from a file is evaluated or used as markup, `__proto__`/`constructor`/`prototype` keys are never copied.
- All browser storage access (IndexedDB, `navigator.storage`, `showOpenFilePicker`, `queryPermission`...) is wrapped so failure, absence, quota, private mode or a refused permission never throws to the caller and never blocks the app.
- With nothing saved or opened, the app behaves exactly as before; the existing 501 tests and layout snapshots stay green and unchanged.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- UI reuses `app/src/ui/controls/`, `.chips`/`.chip`, `.btn`, `.kv`, `.field` and existing CSS tokens; no new colours.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/project/schema.ts` (create) | `ProjectFile`/`FileRef` types, `CURRENT_VERSION`, `serializeProject` |
| `app/src/project/enums.ts` (create) | value lists for validation (layout ids, typefaces, waveform styles, ...) |
| `app/src/project/load.ts` (create) | `loadProject`, `sanitizeProject`, `migrate`, limits |
| `app/src/model/reactionPresets.ts` (modify) | `reseedMappingIds` |
| `app/src/project/refs.ts` (create) | `matchFiles`, `applyTemplate` |
| `app/src/project/kv.ts` (create) | `KV` interface, `idbKV`, `memoryKV` |
| `app/src/project/handles.ts` (create) | file-handle store and permission helper |
| `app/src/project/draft.ts` (create) | per-tab session draft, debounce, restore, discard |
| `app/src/state/store.ts` (modify) | `file`/`handle` on audio and media, `dirty`, `projectName`, `applyLoaded` |
| `app/src/project/ingest.ts` (create) | shared track and media ingestion used by panels and by Open |
| `app/src/project/pickers.ts` (create) | `showOpenFilePicker` wrappers with input fallback |
| `app/src/project/files.ts` (create) | Open, Save, Save as, relink orchestration |
| `app/src/ui/ProjectBar.tsx`, `ui/RelinkPanel.tsx`, `ui/RestorePrompt.tsx` (create) | header buttons, relink dialog, restore prompt |

---

### Task 1: Project file schema, loader, migration, id reseeding (pure)

**Files:**
- Create: `app/src/project/schema.ts`, `app/src/project/enums.ts`, `app/src/project/load.ts`
- Modify: `app/src/model/reactionPresets.ts`
- Test: `app/tests/projectLoad.test.ts`

**Interfaces:**
- Produces (`schema.ts`):
```ts
export const CURRENT_VERSION = 1;
export interface FileRef { id: string; role: 'track' | 'media'; name: string; size: number; type: string; lastModified: number; kind?: 'image' | 'video'; tags?: string[]; inPoint?: number; outPoint?: number }
export interface ViewState { ratio: Ratio; grid: GridMode; mutedLanes: Record<LaneName, boolean> }
export interface ProjectFile { app: 'mvt'; version: number; name: string; project: Project; files: FileRef[]; view: ViewState }
export interface SerializeInput {
  name: string; project: Project; view: ViewState;
  track: { name: string; size: number; type: string; lastModified: number } | null;
  media: { id: string; name: string; kind: 'image' | 'video'; tags: string[]; inPoint: number; outPoint: number; file: { size: number; type: string; lastModified: number } }[];
}
export function serializeProject(input: SerializeInput): ProjectFile; // files[0] is the track (id 'track') when present, then one entry per media item using the media id as FileRef.id
```
  (`Ratio` from `model/types`; `GridMode`, `LaneName` from `state/store`.)
- Produces (`load.ts`):
```ts
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export type LoadResult = { ok: true; name: string; project: Project; files: FileRef[]; view: ViewState } | { ok: false; error: string };
export function loadProject(text: string): LoadResult;                       // text = file contents; size and JSON checks inside
export function sanitizeProject(raw: unknown, mediaIds: Set<string>): Project; // merge onto defaultProject, clamp, prune ids against mediaIds, reseed mapping ids
export function migrate(raw: Record<string, unknown>, from: number, to: number, table?: Record<number, (r: Record<string, unknown>) => Record<string, unknown>>): Record<string, unknown>; // applies table[from], table[from+1], ... up to to-1
```
- Produces (`reactionPresets.ts`): `reseedMappingIds(mappings: { id: string }[]): void` - sets the module counter used by `newMappingId` so it is greater than every numeric suffix of ids matching `/^m(\d+)$/` among the given mappings (never lowers it).

Rules for `sanitizeProject` (every field falls back to the `defaultProject` value when missing or of the wrong type; unknown keys are ignored; never read `__proto__`, `constructor`, `prototype`):
- text: `smallCaps`, `title`, `artist`, `tempo`, `key` strings truncated to 200 chars; `showTempo`, `tempoAuto` booleans.
- `layoutId`, `typefaceId`, `waveformStyle`, `position` (in dials/overrides): must be one of the values in `enums.ts` (lists derived from the existing registries/unions; write them as `as const` arrays checked with `satisfies readonly TheUnion[]`).
- `accent`: must match `/^#[0-9a-fA-F]{6}$/`.
- `dials`: `darken` 0..1, `textScale` 0.5..2, `position` enum. `overrides[ratio]` (`'9:16'` and `'16:9'` only): optional `darken`, `textScale`, `position`, `focus {x,y}` each validated the same way, focus x and y 0..1.
- `clip`: `start` finite >= 0; `length` one of 15, 30, 60, `'full'`.
- `background`: `mediaId` string present in `mediaIds` or `null`; `focus {x,y}` 0..1.
- `tempo`: `null` or `{ bpm, offset }` with bpm finite in 40..300 and offset finite; offset normalised with `normalizeOffset(offset, bpm)` from `analysis/tempoMath`; otherwise `null`.
- `reaction`: `preset` in off/subtle/punchy/heavy/custom; `textSwap` in off/bar/2bars/kick; `mappings` array (at most 64) of objects with `id` (string, 1-64 chars, unique - duplicates get a fresh id), `dial` and `source` and `curve` enums, `amount` 0..1, `attack` 0..1, `release` 0..1, `threshold` 0..0.95, `invert` boolean (an element that is not an object or has an invalid `dial`/`source` is dropped). Missing `reaction` -> `presetReaction('subtle')` (fresh ids). After sanitising call `reseedMappingIds`.
- `textAlternates`: exactly 2 strings (each truncated to 200 chars; missing entries are `''`).
- `waveRange`: `rest` 0..0.9, `peak` 0.2..1, and `peak >= rest + 0.1` (raise `peak` to `rest + 0.1` when violated; if that exceeds 1, set `rest = 0.9 - ...` i.e. clamp `rest` to `peak - 0.1`).
- `cuts`: `enabled` boolean; `pool` array (max 256) of strings that are in `mediaIds`, unique, order kept; `every` in the 7 values; `minGap` 0.2..4; `order` sequence/shuffle; `seed` finite integer clamped to 0..1e9 (default 1); `playback` running/restart.
- `direction`: `enabled` boolean; `every` in the 7 values; `minGap` 0.2..4.

`loadProject(text)`: `text.length > MAX_FILE_BYTES` -> `{ ok:false, error: 'This file is too large to be a project.' }`; invalid JSON -> `'This file is not valid JSON.'`; not an object or `app !== 'mvt'` -> `'This is not a Reel Maker project file.'`; `version` not a positive integer -> same message; `version > CURRENT_VERSION` -> `'This project was saved by a newer version of the app.'`; otherwise `migrate` up to `CURRENT_VERSION`, build `files` (at most 300 `FileRef`s; each validated: `id` string 1-64 chars unique, `role` 'track'|'media', `name` string up to 260 chars, `size` finite >= 0, `type` string up to 100 chars, `lastModified` finite >= 0, `kind` image|video for media, `tags` up to 50 strings each up to 40 chars, `inPoint`/`outPoint` finite >= 0 with `outPoint > inPoint` or both dropped), `mediaIds` = ids of valid media `FileRef`s, `view` (ratio '9:16'|'16:9' default '9:16'; grid none/bars/beats default 'bars'; mutedLanes booleans for kick/snare/hat default false), `name` string up to 100 chars (default 'Untitled'), `project = sanitizeProject(raw.project, mediaIds)`.

- [ ] **Step 1: Write the failing test** `app/tests/projectLoad.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { presetReaction, newMappingId, reseedMappingIds } from '../src/model/reactionPresets';
import { CURRENT_VERSION, serializeProject } from '../src/project/schema';
import { loadProject, migrate, sanitizeProject, MAX_FILE_BYTES } from '../src/project/load';

const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
const media = (id: string, kind: 'image' | 'video' = 'image') => ({ id, name: `${id}.png`, kind, tags: ['a'], inPoint: 0, outPoint: kind === 'video' ? 4 : 0, file: { size: 10, type: 'image/png', lastModified: 1 } });
const roundTrip = (project = defaultProject, m = [media('x1'), media('x2')]) => {
  const file = serializeProject({ name: 'My', project, view, track: { name: 't.wav', size: 100, type: 'audio/wav', lastModified: 5 }, media: m });
  return loadProject(JSON.stringify(file));
};

describe('serialize / load round trip', () => {
  it('a default project loads back equal (mapping ids aside)', () => {
    const r = roundTrip();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project).toEqual(defaultProject);
    expect(r.name).toBe('My');
    expect(r.files.map((f) => f.id)).toEqual(['track', 'x1', 'x2']);
    expect(r.files[1]).toMatchObject({ role: 'media', kind: 'image', name: 'x1.png', tags: ['a'] });
    expect(r.view).toEqual(view);
  });
  it('keeps settings and drops pool ids that point at no file', () => {
    const p = { ...defaultProject, cuts: { ...defaultProject.cuts, enabled: true, pool: ['x1', 'gone', 'x2', 'x1'] }, background: { ...defaultProject.background, mediaId: 'x2' } };
    const r = roundTrip(p);
    if (!r.ok) throw new Error('should load');
    expect(r.project.cuts.pool).toEqual(['x1', 'x2']);
    expect(r.project.background.mediaId).toBe('x2');
    const q = roundTrip({ ...p, background: { ...p.background, mediaId: 'gone' } });
    if (!q.ok) throw new Error('should load');
    expect(q.project.background.mediaId).toBeNull();
  });
  it('current version is 1', () => expect(CURRENT_VERSION).toBe(1));
});

describe('loadProject errors', () => {
  it('rejects bad input without throwing', () => {
    expect(loadProject('not json').ok).toBe(false);
    expect(loadProject('[]').ok).toBe(false);
    expect(loadProject(JSON.stringify({ app: 'other', version: 1 })).ok).toBe(false);
    expect(loadProject(JSON.stringify({ app: 'mvt', version: 'x' })).ok).toBe(false);
    expect(loadProject('x'.repeat(MAX_FILE_BYTES + 1)).ok).toBe(false);
    const newer = loadProject(JSON.stringify({ app: 'mvt', version: CURRENT_VERSION + 1 }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toMatch(/newer version/);
  });
  it('a minimal valid file loads with defaults', () => {
    const r = loadProject(JSON.stringify({ app: 'mvt', version: 1 }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.project).toEqual(defaultProject); expect(r.files).toEqual([]); expect(r.name).toBe('Untitled'); }
  });
});

describe('sanitizeProject', () => {
  const none = new Set<string>();
  it('falls back to defaults for wrong types and unknown keys', () => {
    const p = sanitizeProject({ layoutId: 7, accent: 'red', dials: 'x', clip: [], evil: 1 }, none);
    expect(p.layoutId).toBe(defaultProject.layoutId);
    expect(p.accent).toBe(defaultProject.accent);
    expect(p.dials).toEqual(defaultProject.dials);
    expect(p.clip).toEqual(defaultProject.clip);
    expect('evil' in p).toBe(false);
  });
  it('clamps numbers and rejects non-finite values', () => {
    const p = sanitizeProject({ dials: { darken: 5, textScale: -3, position: 'center' }, clip: { start: -4, length: 99 }, tempo: { bpm: 5, offset: 0 }, cuts: { minGap: 99, seed: 1e12, enabled: true }, direction: { minGap: 0 }, waveRange: { rest: 0.95, peak: 0.1 } }, none);
    expect(p.dials).toEqual({ darken: 1, textScale: 0.5, position: 'center' });
    expect(p.clip).toEqual({ start: 0, length: defaultProject.clip.length });
    expect(p.tempo).toBeNull();
    expect(p.cuts.minGap).toBe(4);
    expect(p.cuts.seed).toBe(1e9);
    expect(p.direction.minGap).toBe(0.2);
    expect(p.waveRange.rest).toBeLessThanOrEqual(0.9);
    expect(p.waveRange.peak - p.waveRange.rest).toBeGreaterThanOrEqual(0.1 - 1e-9);
    const q = sanitizeProject({ dials: { darken: Number.NaN, textScale: Infinity } }, none);
    expect(q.dials.darken).toBe(defaultProject.dials.darken);
    expect(q.dials.textScale).toBe(defaultProject.dials.textScale);
  });
  it('normalises a tempo offset into the bar', () => {
    const p = sanitizeProject({ tempo: { bpm: 120, offset: 5 } }, none);
    expect(p.tempo!.bpm).toBe(120);
    expect(p.tempo!.offset).toBeGreaterThanOrEqual(0);
    expect(p.tempo!.offset).toBeLessThan(2);
  });
  it('truncates long strings and keeps exactly two alternates', () => {
    const p = sanitizeProject({ text: { title: 'x'.repeat(5000) }, textAlternates: ['a'] }, none);
    expect(p.text.title.length).toBe(200);
    expect(p.textAlternates).toEqual(['a', '']);
  });
  it('validates mappings, drops bad ones and de-duplicates ids', () => {
    const good = { id: 'm5', dial: 'zoom', source: 'kick', amount: 2, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'bar', mappings: [good, { ...good }, { ...good, id: 'm6', dial: 'nope' }, 42] } }, none);
    expect(p.reaction.mappings).toHaveLength(2);
    expect(p.reaction.mappings[0].amount).toBe(1);
    expect(new Set(p.reaction.mappings.map((m) => m.id)).size).toBe(2);
    expect(p.reaction.textSwap).toBe('bar');
  });
  it('a missing reaction becomes the subtle preset', () => {
    expect(sanitizeProject({}, none).reaction.preset).toBe('subtle');
  });
  it('is safe against prototype pollution', () => {
    const text = '{"app":"mvt","version":1,"project":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}},"dials":{"__proto__":{"polluted":3}}}}';
    const r = loadProject(text);
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('survives deeply nested and huge junk', () => {
    let nested: unknown = 1;
    for (let i = 0; i < 2000; i++) nested = { a: nested };
    expect(() => sanitizeProject({ text: nested, reaction: nested, cuts: nested }, none)).not.toThrow();
    const many = { reaction: { mappings: Array.from({ length: 5000 }, () => ({ id: 'a', dial: 'zoom', source: 'kick' })) } };
    expect(sanitizeProject(many, none).reaction.mappings.length).toBeLessThanOrEqual(64);
  });
});

describe('migrate', () => {
  it('applies each step from `from` up to `to`', () => {
    const table = { 1: (r: Record<string, unknown>) => ({ ...r, a: 1 }), 2: (r: Record<string, unknown>) => ({ ...r, b: 2 }) };
    expect(migrate({}, 1, 3, table)).toEqual({ a: 1, b: 2 });
    expect(migrate({ x: 1 }, 2, 3, table)).toEqual({ x: 1, b: 2 });
    expect(migrate({ x: 1 }, 3, 3, table)).toEqual({ x: 1 });
  });
});

describe('mapping id reseeding', () => {
  it('new ids never collide with loaded ones', () => {
    reseedMappingIds([{ id: 'm40' }, { id: 'm7' }, { id: 'custom' }]);
    const id = newMappingId();
    expect(Number(id.slice(1))).toBeGreaterThan(40);
    const ids = presetReaction('punchy').mappings.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    reseedMappingIds([{ id: 'm2' }]);
    expect(Number(newMappingId().slice(1))).toBeGreaterThan(40); // never lowers the counter
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/projectLoad.test.ts`).
- [ ] **Step 3: Implement** the four files per the rules above. Keep each helper small (`num(v, lo, hi, fallback)`, `str(v, max, fallback)`, `oneOf(v, list, fallback)`, `isObj(v)`); read object fields with `Object.prototype.hasOwnProperty.call` or via a null-prototype copy so `__proto__` keys are never followed. Cap recursion: the sanitiser only reads known keys at known depths, so nested junk is ignored by construction (the test checks it does not throw). `serializeProject` builds `files` as the optional track (`id: 'track'`, `role: 'track'`) followed by media entries in the given order.
- [ ] **Step 4: Run the test, `npx tsc --noEmit` and the full suite** (all existing tests unchanged).
- [ ] **Step 5: Commit** `feat: project file schema, defensive loader, migration and id reseeding`.

---

### Task 2: File matching and the template reset (pure)

**Files:**
- Create: `app/src/project/refs.ts`
- Test: `app/tests/projectRefs.test.ts`

**Interfaces:**
- Consumes: `FileRef` (Task 1), `Project`, `defaultProject`.
- Produces:
```ts
export interface MatchResult { matched: Map<string, File>; sizeMismatch: Map<string, File>; missing: FileRef[] } // keys are FileRef ids
export function matchFiles(refs: FileRef[], candidates: File[]): MatchResult;
export function applyTemplate(project: Project, newTitle: string): Project;
export function titleFromFileName(name: string): string; // strips the extension
```
Rules: for each ref in order, take the first unused candidate whose name equals the ref name (case-insensitive) AND whose size equals `ref.size` -> `matched`; otherwise the first unused candidate with the same name but a different size -> `sizeMismatch`; otherwise the ref goes to `missing`. A candidate is used at most once. `applyTemplate` returns the project with `tempo: null`, `clip.start: 0`, `text.title = newTitle`, `text.tempo = defaultProject.text.tempo`, `text.tempoAuto: true`, everything else unchanged.

- [ ] **Step 1: Write the failing test** `app/tests/projectRefs.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { applyTemplate, matchFiles, titleFromFileName } from '../src/project/refs';
import type { FileRef } from '../src/project/schema';

const ref = (id: string, name: string, size: number): FileRef => ({ id, role: 'media', name, size, type: 'image/png', lastModified: 1 });
const file = (name: string, size: number) => ({ name, size }) as unknown as File;

describe('matchFiles', () => {
  it('matches by name and size, case-insensitively', () => {
    const f = file('A.PNG', 10);
    const r = matchFiles([ref('1', 'a.png', 10)], [f]);
    expect(r.matched.get('1')).toBe(f);
    expect(r.missing).toEqual([]);
  });
  it('uses each candidate once, first come first served', () => {
    const a = file('a.png', 10), b = file('a.png', 10);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'a.png', 10), ref('3', 'a.png', 10)], [a, b]);
    expect(r.matched.get('1')).toBe(a);
    expect(r.matched.get('2')).toBe(b);
    expect(r.missing.map((m) => m.id)).toEqual(['3']);
  });
  it('reports a same-name different-size file as a mismatch, and unknown names as missing', () => {
    const f = file('a.png', 99);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'zzz.png', 5)], [f]);
    expect(r.matched.size).toBe(0);
    expect(r.sizeMismatch.get('1')).toBe(f);
    expect(r.missing.map((m) => m.id)).toEqual(['2']);
  });
  it('an exact match is preferred over an earlier mismatch', () => {
    const wrong = file('a.png', 99), right = file('a.png', 10);
    const r = matchFiles([ref('1', 'a.png', 10)], [wrong, right]);
    expect(r.matched.get('1')).toBe(right);
    expect(r.sizeMismatch.size).toBe(0);
  });
});

describe('applyTemplate / titleFromFileName', () => {
  it('resets only the track-specific parts', () => {
    const p = { ...defaultProject, tempo: { bpm: 140, offset: 0.3 }, clip: { start: 12, length: 30 as const }, accent: '#112233', text: { ...defaultProject.text, title: 'Old', tempo: '140 BPM', tempoAuto: false } };
    const t = applyTemplate(p, 'New Song');
    expect(t.tempo).toBeNull();
    expect(t.clip).toEqual({ start: 0, length: 30 });
    expect(t.text.title).toBe('New Song');
    expect(t.text.tempo).toBe(defaultProject.text.tempo);
    expect(t.text.tempoAuto).toBe(true);
    expect(t.accent).toBe('#112233');
    expect(t.reaction).toBe(p.reaction);
  });
  it('strips the extension', () => {
    expect(titleFromFileName('My Track.final.wav')).toBe('My Track.final');
    expect(titleFromFileName('noext')).toBe('noext');
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `refs.ts` per the rules. `matchFiles` is two-pass per ref (exact first, then mismatch) so an exact match later in the list beats an earlier mismatch.
- [ ] **Step 4: Run the test and `npx tsc --noEmit`.**
- [ ] **Step 5: Commit** `feat: file matching and template reset`.

---

### Task 3: Failure-tolerant storage: key-value layer, handle store, session draft

**Files:**
- Create: `app/src/project/kv.ts`, `app/src/project/handles.ts`, `app/src/project/draft.ts`
- Test: `app/tests/projectStorage.test.ts`

**Interfaces:**
- Produces (`kv.ts`):
```ts
export interface KV { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void>; delete(key: string): Promise<void>; keys(): Promise<string[]> }
export function memoryKV(): KV;            // for tests; also failing variant via a wrapper in tests
export function idbKV(dbName?: string): KV; // IndexedDB database 'mvt' (default), object store 'kv'; every method rejects on any failure (callers wrap)
```
- Produces (`handles.ts`):
```ts
export function handleKey(name: string, size: number): string;                  // `h:${name.toLowerCase()}|${size}`
export function createHandleStore(kv: KV): {
  put(name: string, size: number, handle: unknown): Promise<void>;               // never throws
  get(name: string, size: number): Promise<unknown | null>;                     // never throws; null when absent or on error
};
export function readWithPermission(handle: unknown): Promise<File | null>;      // queryPermission({mode:'read'}) then requestPermission when 'prompt'; getFile(); null on denial or any error
```
- Produces (`draft.ts`):
```ts
export interface DraftPayload { savedAt: number; name: string; file: unknown }  // file = a ProjectFile (schema.ts) as plain JSON
export function createDraftStore(kv: KV, tabId: string, opts?: { delayMs?: number; now?: () => number }): {
  schedule(build: () => DraftPayload): void;    // debounced (default 2000 ms): each call restarts the timer; after the delay writes `draft:${tabId}`
  flush(): Promise<void>;                        // write the pending draft now (if any)
  latest(): Promise<DraftPayload | null>;        // most recent by savedAt across every 'draft:*' key; null on none or error
  clearMine(): Promise<void>;                    // delete this tab's draft and cancel the pending write
  discardAll(): Promise<void>;                   // delete every 'draft:*' key
};
```
All store/draft methods catch every error and resolve (never reject).

- [ ] **Step 1: Write the failing test** `app/tests/projectStorage.test.ts`:
```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { memoryKV, type KV } from '../src/project/kv';
import { createHandleStore, handleKey, readWithPermission } from '../src/project/handles';
import { createDraftStore } from '../src/project/draft';

const failing = (): KV => ({
  get: () => Promise.reject(new Error('x')), set: () => Promise.reject(new Error('x')),
  delete: () => Promise.reject(new Error('x')), keys: () => Promise.reject(new Error('x')),
});
afterEach(() => { vi.useRealTimers(); });

describe('memoryKV', () => {
  it('stores, lists and deletes', async () => {
    const kv = memoryKV();
    await kv.set('a', 1); await kv.set('b', 2);
    expect(await kv.get('a')).toBe(1);
    expect((await kv.keys()).sort()).toEqual(['a', 'b']);
    await kv.delete('a');
    expect(await kv.get('a')).toBeUndefined();
  });
});

describe('handle store', () => {
  it('keys by lower-cased name and size', () => expect(handleKey('A.WAV', 5)).toBe('h:a.wav|5'));
  it('round trips and reports absence as null', async () => {
    const s = createHandleStore(memoryKV());
    const h = { kind: 'file' };
    await s.put('Song.wav', 10, h);
    expect(await s.get('song.WAV', 10)).toBe(h);
    expect(await s.get('song.wav', 11)).toBeNull();
  });
  it('never throws when storage fails', async () => {
    const s = createHandleStore(failing());
    await expect(s.put('a', 1, {})).resolves.toBeUndefined();
    await expect(s.get('a', 1)).resolves.toBeNull();
  });
});

describe('readWithPermission', () => {
  const fileObj = { name: 'a' } as unknown as File;
  it('reads when permission is granted', async () => {
    const h = { queryPermission: async () => 'granted', getFile: async () => fileObj };
    expect(await readWithPermission(h)).toBe(fileObj);
  });
  it('asks once when the state is prompt, and returns null when denied', async () => {
    let asked = 0;
    const denied = { queryPermission: async () => 'prompt', requestPermission: async () => { asked++; return 'denied'; }, getFile: async () => fileObj };
    expect(await readWithPermission(denied)).toBeNull();
    expect(asked).toBe(1);
    const allowed = { queryPermission: async () => 'prompt', requestPermission: async () => 'granted', getFile: async () => fileObj };
    expect(await readWithPermission(allowed)).toBe(fileObj);
  });
  it('returns null for garbage and for a handle whose file is gone', async () => {
    expect(await readWithPermission(null)).toBeNull();
    expect(await readWithPermission({})).toBeNull();
    const gone = { queryPermission: async () => 'granted', getFile: async () => { throw new Error('NotFound'); } };
    expect(await readWithPermission(gone)).toBeNull();
  });
});

describe('draft store', () => {
  const payload = (savedAt: number, name = 'p') => ({ savedAt, name, file: { app: 'mvt' } });
  it('debounces: only the last scheduled draft is written, after the delay', async () => {
    vi.useFakeTimers();
    const kv = memoryKV();
    const d = createDraftStore(kv, 'tabA', { delayMs: 2000, now: () => 1000 });
    const build = vi.fn(() => payload(1000, 'first'));
    d.schedule(build);
    await vi.advanceTimersByTimeAsync(1500);
    d.schedule(() => payload(1000, 'second'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(await kv.get('draft:tabA')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(600);
    expect((await kv.get('draft:tabA') as { name: string }).name).toBe('second');
    expect(build).not.toHaveBeenCalled();
  });
  it('latest picks the most recent draft across tabs; discardAll removes all', async () => {
    const kv = memoryKV();
    await kv.set('draft:old', payload(1, 'old'));
    await kv.set('draft:new', payload(9, 'new'));
    await kv.set('other', 5);
    const d = createDraftStore(kv, 'me');
    expect((await d.latest())!.name).toBe('new');
    await d.discardAll();
    expect(await d.latest()).toBeNull();
    expect(await kv.get('other')).toBe(5);
  });
  it('clearMine deletes this tab only and cancels a pending write', async () => {
    vi.useFakeTimers();
    const kv = memoryKV();
    await kv.set('draft:other', payload(5, 'other'));
    const d = createDraftStore(kv, 'me', { delayMs: 100 });
    d.schedule(() => payload(7, 'mine'));
    await d.clearMine();
    await vi.advanceTimersByTimeAsync(500);
    expect(await kv.get('draft:me')).toBeUndefined();
    expect(await kv.get('draft:other')).toBeDefined();
  });
  it('flush writes immediately', async () => {
    const kv = memoryKV();
    const d = createDraftStore(kv, 'me', { delayMs: 60000 });
    d.schedule(() => payload(3, 'now'));
    await d.flush();
    expect((await kv.get('draft:me') as { name: string }).name).toBe('now');
  });
  it('never throws when storage fails', async () => {
    const d = createDraftStore(failing(), 'me', { delayMs: 1 });
    d.schedule(() => payload(1));
    await expect(d.flush()).resolves.toBeUndefined();
    await expect(d.latest()).resolves.toBeNull();
    await expect(d.clearMine()).resolves.toBeUndefined();
    await expect(d.discardAll()).resolves.toBeUndefined();
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `idbKV` opens (lazily, once) `indexedDB.open(dbName, 1)` with an object store `kv`; it must not run at import time (the test environment has no IndexedDB). Wrap draft/handle logic in try/catch so any rejection resolves. `readWithPermission`: `handle.queryPermission?.({ mode: 'read' })`; when it returns `'prompt'`, call `requestPermission({ mode: 'read' })` once; only `'granted'` proceeds to `await handle.getFile()`.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite.**
- [ ] **Step 5: Commit** `feat: failure-tolerant handle store and session draft`.

---

### Task 4: Store changes and shared ingestion (keep the original File and handle)

**Files:**
- Modify: `app/src/state/store.ts`, `app/src/ui/panels/AudioPanel.tsx`, `app/src/ui/panels/BackgroundPanel.tsx`, `app/src/media/import.ts`, `app/src/media/mediaTypes.ts`
- Create: `app/src/project/ingest.ts`, `app/src/project/pickers.ts`
- Test: extend `app/tests/store.test.ts` (dirty flag, `applyLoaded`) and add `app/tests/projectIngest.test.ts` for pure parts

**Interfaces:**
- `AudioState` gains `file: File; handle?: FileSystemFileHandle`; `MediaItem` gains `handle?: FileSystemFileHandle` (it already has `file`). `importFiles(files: File[], opts?: { ids?: string[]; handles?: (FileSystemFileHandle | undefined)[] })` uses the given ids and attaches handles when provided (fresh `crypto.randomUUID()` otherwise); existing callers and tests unchanged.
- Store gains: `dirty: boolean`, `projectName: string`, `setProjectName(n)`, `markClean()`, `cleanProject: Project | null` (the project object at the last save/open; `dirty` is true whenever `project !== cleanProject`, maintained by a store `subscribe`), and
```ts
applyLoaded(args: { project: Project; name: string; view: ViewState; audio: AudioState | null; media: MediaItem[] }): void
```
  which, in one `set`, replaces `project`, `projectName`, `ratio`, `grid`, `mutedLanes`, `audio`, `media` (releasing the previous media via `releaseMedia` for ids no longer present), resets `analysis`, `analysisStatus` (idle), `tempoUserEdited` (true when `project.tempo` is non-null), `notice`, sets `cleanProject = project`, `dirty = false`.
- `ingest.ts`: `ingestTrack(file: File, handle?: FileSystemFileHandle, opts?: { keepProject?: boolean }): Promise<AudioState>` extracted from `AudioPanel.load` - decode, `transport.load`, `cancelAnalysis`, build `AudioState` (with `file`, `handle`), and when `keepProject` is false (the normal Replace-audio path) do exactly what `AudioPanel.load` does today (`beginNewTrack`, `setAudio`, title and clip updates, `runAnalysis`, notice handling). With `keepProject: true` (used by Open) it only decodes, loads the transport and returns the state; the caller passes it to `applyLoaded`, then calls `runAnalysis`. `ingestMedia(files, opts)` wraps `importFiles` + `preloadImage`.
- `pickers.ts`: `pickAudio(): Promise<{ file: File; handle?: FileSystemFileHandle } | null>` and `pickMedia(): Promise<{ files: File[]; handles: (FileSystemFileHandle | undefined)[] } | null>` using `window.showOpenFilePicker` (audio accept: `audio/*` plus common extensions; media: images and video, `multiple: true`) when available, resolving `null` when the user cancels (`AbortError`); when the API is absent they return `undefined` (not `null`) so callers fall back to the existing hidden `<input type=file>`. `pickFolderFiles(): Promise<File[] | null | undefined>` using `showDirectoryPicker` (recursive) for the relink flow, same convention. `fileFromDrop(item: DataTransferItem)` using `getAsFileSystemHandle()` when present.

Behaviour changes in panels (keep every existing behaviour): the **Choose audio file** / **Replace audio** button and the **Choose files** label first try `pickAudio()` / `pickMedia()`; on `undefined` they click the hidden input as today. Drag and drop of audio uses `fileFromDrop` to also get a handle (falling back to `dataTransfer.files[0]`). `dirty` must become true when the project changes through any existing action (the `subscribe` handles it), and must NOT become true because of `applyLoaded` itself.

- [ ] **Step 1: Read** `store.ts`, `AudioPanel.tsx`, `BackgroundPanel.tsx`, `media/import.ts`, `analysis/controller.ts` (how `runAnalysis` sets the tempo and the `replaceTempo` option) and the existing `tests/store.test.ts`.
- [ ] **Step 2: Write failing tests.** In `tests/store.test.ts` add: `dirty` false after `applyLoaded`; true after `updateProject(p => ({...p, accent: '#000000'}))`; false again after `markClean()`; `applyLoaded` replaces project/name/media/audio in one step and resets analysis; `applyLoaded` releases removed media (mock `releaseMedia` as the file's existing tests do or assert via the state). In `tests/projectIngest.test.ts` test the pure helper(s) you extract (for example `importFiles` using supplied ids and handles with the same `File`/canvas stubs that `mediaImport.test.ts` uses; if those stubs cannot run in the node environment, test the id/handle assignment through a small pure function you factor out).
- [ ] **Step 3: Run them, expect FAIL.**
- [ ] **Step 4: Implement** the store additions, `ingest.ts`, `pickers.ts` and the panel changes. After `applyLoaded` for a project with a non-null tempo, running analysis must not overwrite the loaded tempo (check how `runAnalysis` decides; pass the option that keeps it).
- [ ] **Step 5: Run** `npx tsc --noEmit`, `npx vitest run` (existing tests green), `npm run build`. Browser check (dev server at `http://127.0.0.1:5173/`; if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background): Replace audio and Choose files still work through the picker and the fallback; load a synthetic WAV and PNGs as before; the project dirty flag flips on an edit (read it through the dev module URL trick: find the store URL with `performance.getEntriesByType('resource')`, `await import(url)`).
- [ ] **Step 6: Commit** `feat: keep original files and handles, dirty flag and applyLoaded`.

---

### Task 5: Open, Save and relink orchestration

**Files:**
- Create: `app/src/project/files.ts`, `app/src/project/session.ts`
- Test: `app/tests/projectFiles.test.ts` (pure orchestration with injected fakes)

**Interfaces:**
- Consumes: Tasks 1-4.
- Produces (`session.ts`): `buildSerializeInput(state)` - maps store state to `SerializeInput` (name from `projectName`, the track from `audio.file`, media from `media[i].file`), and `buildDraftPayload(state)` for the draft.
- Produces (`files.ts`):
```ts
export interface Resolution { audio: { file: File; handle?: FileSystemFileHandle } | null; media: Map<string, { file: File; handle?: FileSystemFileHandle }>; unresolved: FileRef[]; sizeMismatch: Map<string, File> }
export async function resolveFiles(refs: FileRef[], deps: { handles: ReturnType<typeof createHandleStore>; read?: typeof readWithPermission; candidates?: File[] }): Promise<Resolution>;
export async function openProjectFile(deps?): Promise<{ text: string; handle?: FileSystemFileHandle; name: string } | null>; // picker (showOpenFilePicker .mvproj.json) or null on cancel; undefined fallback -> a hidden file input
export async function saveProjectFile(file: ProjectFile, opts: { handle?: FileSystemFileHandle; saveAs: boolean }): Promise<{ handle?: FileSystemFileHandle; name: string } | null>; // showSaveFilePicker or a Blob download fallback
export async function finishOpen(loaded: Extract<LoadResult, { ok: true }>, resolution: Resolution, opts: { template: boolean }): Promise<void>; // builds AudioState/MediaItems from resolved files (ingestTrack keepProject, importFiles with ids/handles), prunes unresolved media from project (cuts.pool, background.mediaId), applies applyTemplate when opts.template, calls store.applyLoaded, starts analysis, stores handles
```
`resolveFiles` order per ref: (1) a stored handle for `(name, size)` read with permission and accepted only if the file's name and size match; (2) the supplied `candidates` through `matchFiles`; otherwise `unresolved`. Exact-match candidates win; mismatches are returned separately in `sizeMismatch` and are NOT used until the UI confirms.

- [ ] **Step 1: Write the failing test** `app/tests/projectFiles.test.ts` for `resolveFiles` and `buildSerializeInput` using fakes: handles resolved via a fake handle store and a fake `read`; a handle whose file has a different size is rejected and falls through to candidates; candidates matched by name and size; a missing file ends in `unresolved`; mismatches reported; the track and media resolved independently; `buildSerializeInput` produces `files` in the order track then media with the sizes from each `File`. (Write the test code yourself following the same style as the earlier tests; assert behaviours listed here.)
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `finishOpen` must: for `template: true` call `applyTemplate(project, titleFromFileName(newTrackName))` and never use the old track's tempo; run `loadAnalysis` via the existing `runAnalysis(audio)` after `applyLoaded` (with the option that keeps a loaded tempo for non-template opens); store handles with `handles.put` for every resolved file that has one; keep every failure non-fatal (a media file that fails to decode is reported in the notice and dropped, as `ingest` does today).
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `feat: open, save and relink orchestration`.

---

### Task 6: Header buttons, Relink panel, restore prompt, draft wiring

**Files:**
- Create: `app/src/ui/ProjectBar.tsx`, `app/src/ui/RelinkPanel.tsx`, `app/src/ui/RestorePrompt.tsx`
- Modify: `app/src/ui/Header.tsx`, `app/src/App.tsx` (or `Shell.tsx`), `app/src/ui/shell.css` (or `panels.css`)
- Test: pure helpers only; verify in the browser.

**Behaviour** (spec "Open, relink, template", "Save", "Session draft"):
1. **Header:** project name (editable inline, default "Untitled", written with `setProjectName`), a small dirty dot, and buttons **Open**, **Save**, **Save as** (uppercase mono small buttons like the other header controls). Disabled while `exporting`. Save disabled when there is no audio and no change.
2. **Open:** `openProjectFile()` -> `loadProject(text)`; on `ok: false` show the error through the existing notice bar and change nothing. Otherwise `resolveFiles` (handles first). If everything resolved, `finishOpen(..., { template: false })` straight away. Otherwise show the **Relink panel** listing unresolved files (name, size, role) with **Locate folder...** (`pickFolderFiles()` then `resolveFiles` again with the picked files), per-file **Pick file...**, a size-mismatch confirm ("Found `x.png` but the size differs: use it?"), **Skip** for media (they drop out), and on the track row **Use a different track** (pick an audio file, then `finishOpen(..., { template: true })`). **Cancel** closes without changes.
3. **Save / Save as:** `saveProjectFile(serializeProject(buildSerializeInput(state)), ...)`; on first save show the one-line note "This file lists your file names and sizes, not the audio."; afterwards `markClean()`; also `handles.put` for the track and every media handle. Keep the file handle of the saved file for the next Save. A failed or cancelled save leaves `dirty` as it was.
4. **Session draft:** a single effect in `App` subscribes to the store; on every project, media or name change it calls `draftStore.schedule(() => buildDraftPayload(state))` (the draft store built with `idbKV()` and a per-page `tabId = crypto.randomUUID()`); on Open or Save call `clearMine()`. Ask for persistent storage once (`navigator.storage?.persist?.()`, ignoring the result and errors). Note the draft stores the project JSON only; the audio and media files are re-found through handles when restored (restoring goes through the same resolve/relink path as Open).
5. **Restore prompt:** on startup, if `draftStore.latest()` returns a payload, show a small prompt "Restore your last session?" with **Restore** (runs the Open path with that payload's `file`, then `clearMine`) and **Discard** (`discardAll()`). Nothing is shown when there is no draft or storage fails.
6. Notes: when `showOpenFilePicker` is unavailable show a one-line note "Reopening will ask you to locate your files." (this app already requires a Chromium browser, so this is a safety net only).

- [ ] **Step 1: Read** `ui/Header.tsx`, `ui/NoticeBar.tsx`, `ui/Shell.tsx`, `ui/shell.css`, `ui/panels/TempoPanel.tsx` (inline confirm pattern) and the files from Tasks 3-5.
- [ ] **Step 2: Implement** the components and wiring. Keep the Relink panel an in-page dialog (a fixed overlay or a section above the panels), keyboard accessible, with labelled buttons.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan.
- [ ] **Step 4: Browser verification** with a synthetic 60 s WAV and 3 PNGs (generated in page JS; `showOpenFilePicker` cannot be driven by the tools, so use the plain-input fallback paths and the store via the dev module URL trick for the parts that need a picker). Check: header shows name and dirty dot; edit then Save (use the download fallback if the picker cannot be driven, and inspect the JSON text it produces via a Blob URL or the function's return in the console); the JSON has the expected shape and no audio data; reload the page and the **Restore your last session?** prompt appears; Restore reapplies the settings; the Relink panel shows unresolved files and the template path resets tempo and title; **Discard** removes the draft; an invalid file shows a notice. Report what could and could not be driven.
- [ ] **Step 5: Commit** `feat: project bar, relink panel and session restore`.

---

### Task 7: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-06-phase-4a-save-reopen-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and follow-ups" section to the spec** (ASCII only, keep its line-ending style) recording what was actually built, including: the file format as built (ids for the cut pool and selected background live inside `project`, the top-level `background` block in the spec sketch was dropped); the exact limits and clamps in `sanitizeProject`; the `KV` abstraction and that handle and draft code is tested against fakes while IndexedDB itself is verified by hand; per-tab draft keys; dirty detection by project identity; anything else the implementers changed. Follow-ups: analysis edits when 3d lands; stems as more `FileRef` roles (4c); a recent-projects list; unit-testing the IndexedDB wrapper if a test double is added later.
- [ ] **Step 2: Add a Phase 4a section to the manual checklist:** Save, refresh, Restore your last session; Open a saved project (one click via handles); move the audio file and relink via Locate folder; Use a different track (look kept, tempo and title reset, fresh analysis); skip a missing clip (drops out of bin, pool, selection); two tabs (each keeps its own draft; the restore offer picks the newest); a hand-edited file with a bad value opens with defaults and no crash; a file from a newer version shows the notice; storage cleared still works; Save note shown on the first save; round trip a project with cuts and direction on.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: phase 4a deviations and manual checklist`.
