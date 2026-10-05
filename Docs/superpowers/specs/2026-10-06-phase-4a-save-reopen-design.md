# Phase 4a: Save and reopen projects - design

Status: draft for user review. Date: 2026-10-06.

Phase 4 (Stems and scale) is split into three sub-phases, each with its own spec, plan and merge: **4a Save and reopen (this spec)**, 4b Full-song render at scale, 4c Stems. Order chosen by the user: 4a, 4b, 4c. The save format is designed before stems exist; 4c extends it with more file references. 4a also fixes the loose ends carried from earlier phases (loader defaults, value clamping, mapping id clashes).

## Goals

- Save a project to a plain JSON file and reopen it later, so a good setup becomes a reusable template for the next track.
- Files are referenced, not embedded (PRD): the project file holds names, sizes and settings, never audio or video data.
- One-click reopen on the same machine where the browser allows it, with a relink flow when a file moved.
- A session draft in browser storage as a safety net against refreshes and crashes.
- Safe to publish as a static site used by many people at once: no server, untrusted project files handled defensively, graceful fallbacks in browsers without the File System Access API.

## Non-goals (4a)

Saving analysis edits (3d), stems (4c adds their references), cloud sync, a recent-projects list, merging two projects.

## Decisions made with the user

- File references via browser file handles plus name-and-size matching (handles for one-click reopen, folder relink as the fallback).
- Explicit Open / Save / Save as, plus an automatic session draft that is only a safety net.
- Analysis is not saved; it is re-run on open (about 1.5 s per track). The file stores the user's own choices, including tempo.

## The project file

Plain JSON, extension `.mvproj.json`. Top level:

```
{ "app": "mvt", "version": 1, "name": string,
  "project": <Project>, "files": FileRef[], "view": { ratio, grid, mutedLanes },
  "background": { "mediaId": string | null, "pool": string[] }  // ids refer to files[]
}
```

- `project`: the whole `Project` (text, layoutId, typefaceId, waveformStyle, accent, dials, overrides, clip, background focus, tempo, reaction, textAlternates, waveRange, cuts, direction). Ids inside `cuts.pool` and `background.mediaId` refer to `files[].id`.
- `FileRef`: `{ id, role: 'track' | 'media', name, size, type, lastModified, kind?: 'image' | 'video', tags?: string[], inPoint?: number, outPoint?: number }`.
- `view`: ratio (9:16 or 16:9), timeline grid mode, muted lanes.
- Not stored: analysis results, energy curves, peaks, decoded audio, thumbnails, export state, notices.
- A `version` number gates compatibility. `version` greater than the app knows: open nothing and say so. Lower versions pass through `migrate(from)` steps (one function per bump) before loading.

## Loading (`loadProject`, pure)

1. Parse and check shape: reject non-JSON, non-project files and files over a size cap (5 MB) with a clear notice; change nothing.
2. Migrate old versions up to the current one.
3. Build a `Project` by merging the file's `project` onto `defaultProject` field by field: only known keys are read (unknown keys are ignored), each field is type-checked and falls back to its default when wrong.
4. Clamp numbers to their ranges (darken 0..1, textScale 0.5..2, clip start >= 0, minGap 0.2..4, mapping amount/attack/release/threshold ranges, waveRange rest/peak and their 0.1 spacing, tempo bpm 40..300, and so on).
5. Drop ids that point at no file (pool, selected background); keep pool order and uniqueness.
6. Reseed the mapping id counter from the loaded mappings so newly created mappings never collide (`reseedMappingIds(mappings)`).
7. Strings are plain data: nothing from a file is evaluated or rendered as markup; text reaches the canvas and React text nodes only.

## Open, relink, template

- **Open** (header): File System Access picker where available, else a file input. After `loadProject`, resolve each file reference:
  1. Try a stored handle (IndexedDB): ask the browser for read permission once and load the file silently if it still matches name and size.
  2. For anything unresolved show the **Relink panel**: a list of missing files (name, size, role) with **Locate...** (pick a folder; every file whose name and size match is relinked at once) and per-file pick.
  3. Missing background clips can be skipped: they drop out of the bin, the pool and the selection. A missing track cannot be skipped except through the template path.
- **Use a different track** (on the track row of the Relink panel): opens the project with all look settings kept (layout, typeface, accent, waveform style and range, dials, reactions, cuts, direction, backgrounds) and resets the track-specific parts: tempo, clip start, the title (re-derived from the new file name) and analysis. The new track is analysed fresh.
- Name-and-size matching handles duplicates deterministically: the first unmatched file with the same name and size wins; a size mismatch is reported as "found, but different size" and needs confirmation.

## Save

- **Save** writes to the file last opened or saved; **Save as** always asks where. Writing uses `showSaveFilePicker` where available; otherwise a download of the JSON.
- On first Save, a one-line note: "This file lists your file names and sizes, not the audio."
- Saving also stores handles for the track and clips so the next open needs one click. Blocked while exporting.
- Header shows the project name and a small dot when there are unsaved changes (the store's `dirty` flag, cleared on Open and Save).

## Session draft

- About two seconds after the last change, write the same project JSON (plus references) to IndexedDB under a per-tab key `draft:<tabId>` with a timestamp.
- On start, if any draft exists, offer **Restore your last session?** for the most recent one; **Discard** deletes all drafts. Opening or saving a file clears this tab's draft.
- Drafts are a convenience only. Everything must work when storage is unavailable, full, cleared, or in a private window (wrap every access; no crash, no blocking).
- Ask the browser for persistent storage (`navigator.storage.persist()`) once, ignoring a refusal.

## Choosing files (so handles exist)

Plain `<input type=file>` gives no handle. Where the API exists, the **Load audio** and **Choose files** buttons use `showOpenFilePicker`, and drag and drop uses `getAsFileSystemHandle()`; the old inputs remain the fallback. Browsers without the API (Firefox, Safari) show a one-line note: "Reopening will ask you to locate your files." Save becomes a download and Open a file pick there.

## Code (`app/src/project/`)

| File | Responsibility |
| --- | --- |
| `schema.ts` | `ProjectFile` type, `CURRENT_VERSION`, `serializeProject(state)` |
| `load.ts` | `loadProject(json)`, `migrate`, defaults merge, clamping, id pruning, `reseedMappingIds` |
| `refs.ts` | `FileRef` building, `matchFiles(refs, candidates)`, `applyTemplate(project)` |
| `handles.ts` | IndexedDB handle store: `putHandle`, `getHandle`, `requestAccess` (all failure-tolerant) |
| `files.ts` | Open, Save, Save as flows (File System Access API with fallbacks) |
| `draft.ts` | debounced draft write, restore, discard, per-tab key |
| `ui/ProjectBar.tsx`, `ui/RelinkPanel.tsx` | header buttons, dirty dot, relink dialog |

Store: `AudioState` and `MediaItem` keep the original `File` and optional handle; new `dirty`, `projectName`; an `applyLoaded(project, media, audio)` action replaces session state in one step and starts analysis. `newMappingId` gains `reseedMappingIds`.

## Errors and edge cases

- Invalid JSON, wrong `app`, oversize file, or newer version: notice, nothing changes.
- Permission refused for a handle: that file goes to the Relink panel.
- Relinked file differs in size: confirm before using.
- A file path (from a user-edited file) is never read; only names and sizes are used.
- Opening while exporting is blocked.

## Testing

- Unit: round trip (a saved default project loads equal to the default), partial and old files get defaults, unknown keys ignored, wrong types fall back, ranges clamped, unknown pool and selection ids dropped, mapping id reseeding (create-after-load never collides), version gate and `migrate` chain, file matching by name and size (duplicates, size mismatch, nothing found), template reset, draft debounce and per-tab key, all storage wrappers tolerate failures.
- Hostile input tests: very large file, deeply nested JSON, `__proto__` keys, huge strings in text fields (clamped to a sane length), non-finite numbers.
- Existing 501 tests unchanged.
- Manual checklist: save, refresh, restore; open a saved project (one click); move a file and relink via folder; Use a different track (look kept, tempo and title reset); skip a missing clip; two tabs; a non-Chrome browser note and fallback flow; storage cleared.
