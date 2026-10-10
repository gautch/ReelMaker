# README and in-app Help - design

Status: draft for user review. Date: 2026-10-10. Source: the user's ideas list ("Github read me", "Help Docs", "FAQ", "Home page explaining the product"). Decisions made with the user in chat: the readme serves both users and developers in layers (option C); Help lives in the app as a drawer opened from the header, with per-tab "?" links; the FAQ text is shared so the future home page can reuse it; the home page itself is a later phase.

## Goals

- A GitHub readme that a producer can read in two minutes (what the app is, a screenshot, how to open it, a quick start) with the developer material underneath (setup, scripts, architecture map, tests, dev pages).
- An in-app Help drawer that explains the app: getting started, one section per tab, the timeline and markers, keyboard shortcuts, a FAQ.
- One typed source for all Help and FAQ text, so the drawer, the readme's FAQ pointer and the home page cannot drift apart.
- Accuracy: every statement in the readme and Help is checked against the code or the spec (a review step, not just writing).

## Non-goals

The home page (the next phase), localisation, search inside Help, video tutorials, a changelog, publishing the repository.

## 1. README

New root `README.md` (the git root has none; `app/README.md` is a stale "Reel Maker (Phase 1)" stub and becomes a two-line pointer to the root file). Layers, top to bottom:

1. Title, one-sentence description, a screenshot of the app with a track loaded (generated with a synthetic track, nothing copyrighted), a short feature list (beat/tempo/drum/section analysis in the browser; reactions mapped to effects; cuts between video clips; markers with fades, holds, flash, punch, blank; stems; 9:16 and 16:9 export to MP4 with fast video decode; local-only, nothing uploaded; save and reopen projects; undo/redo).
2. Quick start for users: open the app (a static site, `npm run build` then any static server, or the dev server), use Chrome or Edge on Windows (File System Access, WebCodecs), load a track, pick a layout, add background clips, export. Where files go (the folder the user picks). A pointer to the in-app Help and the FAQ.
3. Requirements and known limits (browser, no upload, file sizes, one tempo per track, H.264 MP4 for fast decode with automatic fallback).
4. For developers: setup, scripts (`dev`, `build`, `test`, `typecheck`, `analyze:samples`), dev pages (`/#controls`, `/#layouts`, `/spike.html`, `/soak.html`, `/decodecheck.html`), a map of `app/src` (analysis, audio, cuts, direction, engine, export, layouts, media, model, project, reaction, renderer, state, ui, soak), the core idea (everything the picture shows is a pure function of project, analysis and time, so preview and export are identical), how the Docs folder is organised (PRD, specs, plans, backlog, manual checklist), the test approach.
5. Licence and credits placeholder only if the user has chosen one (otherwise omitted, noted in the report).

Screenshots live in `Docs/images/` (small PNGs, 1-3 files).

## 2. Help drawer

- **Opening:** a "Help" button in the header; the `?` key when no text field, select or input has focus and no export is running; Esc or the close button closes it. State (`helpOpen`, `helpTopic`) lives in the store as view state, not in the project, so it is never saved or undone.
- **Layout:** a drawer from the right edge, below the header (the panels are on the left, so it sits over the right part of the centre column and the timeline), fixed width (about 380 px, full width under 700 px), a contents list at the top, one scrollable page whose last topic is at least one drawer tall so every topic can scroll to the top, `role="dialog"` with an accessible label, no focus trap that blocks the app (it is non-modal: playback and the shortcuts keep working). Focus moves to the topic heading on open. After a keyboard close (Esc, `?`, Enter or Space on Help or Close) focus returns to the element that had focus when Help opened, else the header Help button; after a mouse close focus is released, so the next Space plays instead of reopening Help.
- **Coverage (as built):** at 1366 px in 9:16 the preview stays visible. At windows narrower than about 1100 px the drawer covers the preview and the right part of the timeline (at 900 x 768 the preview is already only about 34 px wide before Help opens, a pre-existing layout limit); close it with Esc or `?` to see them. While Help is open at 1366 px it also covers the right end of the bars row, including the Restore prompt's buttons; Tab still reaches them, and closing Help shows them.
- **Topics** (ids): `start`, `audio`, `layout`, `text`, `background`, `style`, `direct`, `export` (one per tab, matching `TabId`), `timeline` (lanes, placing and editing markers, marker types, fades and holds, player buttons), `shortcuts` (one table), `faq`.
- **Per-tab "?":** one small round button at the end of the tab row (the panels have no heading to hold one), named "Help for the <Label> tab", opens the drawer at the active tab's topic; it scrolls the topic into view every time it is pressed.
- **Content source:** `app/src/help/content.ts` exports typed data: `HELP_TOPICS: HelpTopic[]` (`{ id, title, tab?, blocks }` where a block is a paragraph, a numbered steps list, a bullet list, a note, or a table of rows) and `FAQ: FaqEntry[]` (`{ id, question, answer }` using the same inline block types). Plain strings, no markup language, no new dependency; the drawer renders the blocks. The FAQ is exported separately so the home page can use it.
- **FAQ starter set** (answers checked against the code and the backlog): why exports take a while and what "Fast video decode: N of M clips" means; why a clip falls back to the slow path (non-MP4, non-H.264, rotated, edit lists, decoder unavailable); which files and browsers work; where exported files go; whether anything is uploaded (no); why the tempo can be a little off and how to correct it (halve, double, edit); what the markers and range states do; how undo works and what it does not cover (audio, stems, media files); what the Restore prompt is; what happens to a project when files move (relink).

## 3. Accuracy review

An independent reviewer reads the readme and every Help and FAQ text against the code, the specs and the app in the browser and lists each claim that is wrong, unverifiable or stale. Keyboard shortcuts in the Help table are checked against the actual key handlers (`MarkersLane`, `Timeline`, `useHistoryShortcuts`, transport buttons).

## Testing

Unit: content integrity (unique topic and FAQ ids, every `TabId` has a topic, no empty blocks, table rows have equal column counts, all ids referenced by per-tab "?" exist), the `?` key rule (ignored in text entry, while exporting, with modifier keys), the store open/close/topic actions. Browser: open from the header and the key, per-tab "?" opens at the right topic, Esc closes, focus returns, the drawer at 1366 px and 900 px wide, the preview still visible and playing while the drawer is open. Manual checklist section for the user.

## Follow-ups

The home page (hero, feature tour, the shared FAQ, download or open link), a changelog, search in Help, a first-run tour, screenshots inside Help topics.
