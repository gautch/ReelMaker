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

## Deviations and follow-ups

Recorded after the build. Where this section differs from the text above, this section is what was built.

### File format as built

- Top level is `{ app: 'mvt', version: 1, name, project, files, view }`. `view` holds `ratio`, `grid` and `mutedLanes`.
- The top-level `background` block from the sketch was dropped. The cut pool ids (`cuts.pool`) and the selected background id (`background.mediaId`) live inside `project`, and refer to `files[].id`. The track is the `files` entry with id `track` and role `track`.

### Limits and clamps in `sanitizeProject` / `loadProject`

- File size cap 5 MB (checked on the text length); invalid JSON, wrong `app`, or a version below 1 or non-integer gives "not a project"; a newer version gives the newer-version notice.
- Own-property reads only; `__proto__`, `constructor` and `prototype` keys are never followed.
- Strings: text fields 200 characters, project name 100, text alternates 200 each. Numbers are clamped to their dial ranges; non-finite numbers fall back to the default. Accent must be `#rrggbb`. Tempo outside 40..300 BPM or non-finite becomes null; the offset is normalised.
- Mappings: at most 64 kept, and only the first 1024 array entries are scanned. Ids are 1..64 characters.
- Cut pool: at most 256 ids, unique, and each must name a media file in `files`.
- `files` (FileRef list): at most 300 entries; id 1..64 characters and unique; name up to 260, type up to 100; size and lastModified finite and non-negative; role `track` or `media`; media needs a valid kind; tags at most 50, 40 characters each; in/out points kept only when both are finite and out is greater than in.
- A missing `reaction` clones `defaultProject.reaction` (not `presetReaction`); an invalid `reaction.preset` becomes `'custom'`.
- Mapping id reseeding (`reseedMappingIds`) ignores numeric suffixes above 1e9. Duplicate or invalid mapping ids inside a file are repaired with a local counter in `mappings()`, not the global one.
- Enum lists (`enums.ts`) are guarded by compile-time exhaustiveness plus a test that matches them to the registries.

### Matching, storage and drafts

- `matchFiles` is a global two-pass: exact name and size matches first, then name matches with a different size. Names are compared NFC-normalised and lowercased. A size mismatch is never used until the user confirms it in the Relink panel.
- Storage goes through a small `KV` interface (`kv.ts`): `memoryKV` for tests and `idbKV` (lazy open, rejects on failure). The handle store, the draft store and the relink model are tested against fakes; `idbKV` itself is verified by hand only.
- Handles are stored per (lowercased name, size).
- Drafts use per-tab keys `draft:<tabId>`; debounce 2 s; a draft write is skipped when the session is clean or an export is running; the tab's draft is cleared when the session becomes clean. The restore offer picks the newest draft across all tabs.
- Dirty means the project, the project name or the media list differs (by identity) from the clean baseline taken at open or save.
- A project saved without a tempo is marked clean after the post-open analysis if the user has not edited anything (a tempo-only change from analysis is not an edit).
- Dropped background files get no handles, so they go to the Relink panel on reopen.
- Opening a template (Use a different track) forgets the file handle, so Save asks where to save.
- `Transport.unload()` was added so opening a project with no track stops and clears the old audio.
- Open and Restore show an inline "unsaved work" confirm when the session is dirty.

### Reopen after a browser restart (permissions)

`requestPermission` needs a user gesture. After a native file picker the activation is most likely spent, so the normal reopen-after-restart path is: Open, then the Relink panel appears, then the user presses "Allow access" to grant the stored handles (one click per session), or "Locate folder". Same-session reopen with permission still granted is one click. Browsers without the API fall back to inputs and a file pick.

### Known minors and follow-ups (not fixed in 4a unless marked)

- After Restore, the restored session is installed as the clean baseline and its draft is deleted, so closing the tab straight afterwards loses that work. Scheduled for the final fix wave.
- `RestorePrompt` Cancel does not return focus; its store subscription is never removed on unmount; the Relink focus trap ignores inputs.
- No test covers `completeOpen` success detection or the restore-forget flow.
- Object URLs of dropped media are never revoked (pre-existing).
- `draft.latest()` hardening (one bad read aborts the scan; a NaN `savedAt` passes the number check) and `idbKV` `onversionchange` / `onclose` handling. Scheduled for the final fix wave.
- Analysis edits (manual tempo and so on) when 3d lands; stems as more `FileRef` roles (4c); a recent-projects list; unit tests for `idbKV` if a test double is added.
