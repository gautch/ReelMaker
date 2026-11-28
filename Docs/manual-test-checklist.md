# Release pass (live site)

Run on the published website before telling anyone about it, in Chrome on the target machine.

- [ ] The site loads over https with no errors in the console.
- [ ] Reel project end to end: load a song, add text and a background, export 9:16 and 16:9, play both files.
- [ ] Lyrics project end to end: import an LRC, retime a line, pick a look and a transition, add an intensity range and a glint, export 9:16 and 16:9, play both files and check they are in sync.
- [ ] Save the project, reload the page, open it, relink if asked. Close without saving and check the Restore prompt.
- [ ] Help opens, and Credits and licences at the bottom opens the notices page.
- [ ] Opera shows the notice that export does not work there. Chrome and Edge show no notice.
- [ ] Full-song Lyrics export on the RX 6600, target at most twice the song length. Song length: ____. 16:9 export time: ____. 9:16 export time: ____.

# Phase 1 manual checklist

Run on the target machine (Windows, Chrome or Edge). Tick each item.

- [x] Load a 3–4 minute mix: waveform fills the timeline, header shows NOMINAL.
- [x] Scrub by clicking and dragging on the waveform, while paused and while playing. Preview updates immediately.
- [x] Drag the clip grip: window snaps to whole seconds and preview timestamps follow.
- [x] Switch 15s / 30s / 60s / Full: only lengths that fit appear; start stays inside the track.
- [x] Ctrl + wheel zooms, minimap appears, wheel pans, Space and Left/Right work.
- [x] Walk through all 10 layouts in 9:16 and 16:9: no overlapping or off-canvas text.
- [x] Change typeface, accent, waveform style, text fields, Darken, Text size, Position.
- [x] Override a dial for 16:9 only: OVERRIDE tag shows, 9:16 unchanged, Reset works.
- [x] Drop an image, a video, and a whole folder into the media bin; tag and filter.
- [x] Video background loops with a crossfade; in/out points trim it.
- [x] Portrait image in 16:9 shows the tight-crop warning; dragging the preview moves the focus.
- [x] Unsupported file shows a notice naming the file.
- [x] Export 15s 9:16: opens in a player, picture and audio in sync, correct length.
- [x] Export 30s both ratios in one run; cancel mid-export leaves no partial file.
- [x] Export a full-length song at 1080p: memory stays flat, file plays to the end.
- [x] 60 fps export works.
- [x] Open in Firefox or Safari: clear unsupported-browser message.
- [x] Offline test: disconnect the network, reload the built app (`npm run preview`): everything works, fonts included.

## Phase 2 (analysis)

Run on the target machine (Chrome or Edge on Windows) with the sample tracks.

- [x] Load "Untitled-441 - Get Weird" (full mix): Tempo shows 140 BPM within 0.5 and a green confidence square; the analysis progress bar runs and the UI stays responsive.
- [x] Load "Untitled-455 - Shut The Whole World Out" (full mix): Tempo shows 148 BPM within 0.5.
- [x] If a tempo is wrong: Half, Double, Set BPM (type a value, Apply) and Grid offset (Earlier / Later, Shift for 1 ms) fix it, and the grid updates instantly.
- [x] With GRID on Bars and then Beats, the kick ticks sit on the grid lines on both tracks; after at most one nudge the bar lines land on the downbeat.
- [x] SECTIONS lane shows bands with guessed labels on both tracks, including the stops in Get Weird (labelled Break).
- [x] KICK / SNARE / HATS lanes show ticks; Mute hides a lane's ticks and un-muting brings them back.
- [x] Re-analyze after editing the tempo asks "Replace your tempo with a fresh detection?"; Keep leaves the tempo, Replace restores the detected one.
- [x] The Text panel's Tempo field follows the BPM until you type in it; after typing it no longer changes.
- [x] The 30s clip chip becomes a whole number of bars (for example 18 bars at 140 BPM); the grip reads "CLIP bar N -> M" and snaps to bar lines while dragging; the clip info above the preview shows the bar count.
- [x] Export the 30s clip: the file starts on a bar line, audio and video are in sync, and the file length matches the bar count (about 30.9 s at 140 BPM).
- [x] Changing BPM or the offset re-snaps the clip start to the nearest bar.
- [x] Load a very short file (under 8 s) or silence: a gold notice says to type a BPM, the grid stays hidden until you set one, clips use whole seconds, and everything else still works.
- [x] Loading a second track while the first is still analysing does not show the first track's results.

## Phase 3a (reactivity)

Run on both reference tracks with the Punchy preset.

- [x] Zoom punch lands on the kick ticks.
- [x] Off removes all motion.
- [x] Subtle is gentle; Heavy is strong but does not strobe.
- [x] Editing a card shows Custom and keeps the edit.
- [x] Text swap with two alternate lines steps every bar.
- [x] The exported MP4 matches the preview (watch a punchy section both ways).
- [x] Record export time for a 60 s clip with Heavy at 30 fps and 60 fps, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .

## Phase 3b (cuts)

Run on "Untitled-441 - Get Weird" with 3 or more clips in the cut pool.

- [x] Cuts land on the beat grid: with Cut every set to Bar, a cut falls on every bar line at 140 BPM.
- [x] Kick and Snare triggers follow the KICK / SNARE lane ticks.
- [x] The minimum gap stops strobing on a fast kick.
- [x] Sequence follows the pool order numbers; Shuffle gives a different order with no back-to-back repeat.
- [x] Re-shuffle changes the order.
- [x] Keep running and Restart at each cut both look right.
- [x] The hitch at a cut in the preview is small.
- [x] Export matches the preview at a cut (watch a cut both ways).
- [x] Removing a pooled clip from the bin removes it from the pool and the order numbers stay contiguous.
- [x] Record export time for a 60 s clip with an 8-clip pool and Heavy reactions, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .

## Playback direction

Run on "Untitled-441 - Get Weird" with a real video in the bin and Direction on.

- [x] Flips land on the beat grid: with Flip every set to Bar, a flip falls on every bar line at 140 BPM, and each flip lines up with a FLIPS lane tick.
- [x] Reverse looks right in the preview and in an export.
- [x] No black frames at the loop ends in either direction.
- [x] Keep running and Restart both look right: with Restart, a clip appearing during a reversed stretch plays backwards from its start.
- [x] Preview steppiness is acceptable on real 1080p video (video length ____ , size ____ ).
- [x] The exported MP4 matches the preview at a flip (watch a flip both ways).
- [x] Record export time for a 60 s clip with Direction and Cuts on, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .

## Phase 4a (save and reopen)

Use Chrome or Edge unless a step says otherwise. Use a project with a track, 3 or more background clips, a cut pool, and Direction on.

- [x] Save, refresh, Restore your last session: make edits, wait a few seconds, refresh. The restore offer appears and brings back the edits, track and clips.
- [x] Open a saved project: Save, refresh, decline the restore offer, then Open the file. The project opens in one or two clicks with the same look, tempo, cuts and clips.
- [x] Move the audio file to another folder, Open the project, and use Locate folder on the Relink panel. The track is found and the project loads.
- [x] Allow access path after a browser restart: close the browser fully, reopen, Open the project. The Relink panel shows Allow access; pressing it loads the files with no folder pick.
- [x] Use a different track: look settings, cuts and backgrounds are kept; tempo, clip start and title reset; a fresh analysis runs. Save then asks where to save.
- [x] Skip a missing clip: the clip drops out of the bin, the cut pool and the selection, and the rest loads.
- [x] Two tabs: edit differently in each; each keeps its own draft; after closing both, the restore offer picks the newest.
- [x] A hand-edited file with a bad value (a wrong type or out-of-range number) opens with defaults for that value and does not crash.
- [x] A file with a higher version number shows the newer-version notice and changes nothing.
- [x] Storage cleared (site data deleted): Save and Open still work; the Relink panel asks for the files.
- [x] The Save note is shown on the first save.
- [x] Round trip a project with cuts and Direction on: Save, refresh, Open; cuts, pool order, shuffle seed and flips match, and the preview looks the same.
- [x] Unsaved-work confirm: with unsaved edits, Open shows the inline confirm; Cancel keeps the work, confirming opens. The same on Restore.
- [x] Renaming the project marks it unsaved (dot on); Save clears the dot.
- [x] Firefox or Safari: the note "Reopening will ask you to locate your files." shows, Save downloads a file and Open uses a file pick.

## Phase 4b (long renders)

Use Chrome or Edge. Start the dev server and open `http://127.0.0.1:5173/soak.html`.

- [x] Soak page, foreground: run 240 s at 1080x1920 / 60 fps with cuts, Direction and Heavy reactions, keeping the tab in front. Note export time ("Export only"), trend ratio, peak memory and output size: time ____ , ratio ____ , peak ____ MB, size ____ MB.
- [x] Soak page, window in front: repeat the same run but keep another window in front of the browser for the whole run. Compare the time and the trend with the foreground run, and check the hidden counts at the bottom of the log: foreground ____ , other window in front ____ . If the hidden run is much slower, set WARN_WHEN_HIDDEN to true in src/export/wakeLock.ts.
- [x] Real full-song export with cuts, Direction and Heavy reactions and image backgrounds: the progress text shows frames, size, elapsed and remaining, and "shape 1 of 2" style text when both shapes are selected.
- [x] During that export Task Manager memory for the browser stays flat (no steady climb).
- [x] The exported file plays in sync with the music to the very end.
- [x] Cancel part way: the export stops and no partial file is left in the folder.
- [x] The screen stays awake for the whole export (no sleep or screen saver).
- [x] The keep-awake warning appears only when expected: for renders over 90 s when the browser has no wake lock or it was refused or dropped, and not otherwise.
- [x] Full-song export with a VIDEO background (same cuts, Direction and reactions): note the time and compare with the image-only run, because each video frame needs a seek. Image-only ____ , video ____ .
- [x] If you can, re-export the video background clip with a short keyframe interval (about 1 s) and repeat the video run: the time should drop. Time with short keyframes ____ .
- [x] Real full-song export with a VIDEO background while another window is in front for the whole render: it completes, note the time, and the background visibly moves (no frozen or stale frames) to the end. Repeat once on battery with Energy Saver on. Time ____ , time on battery ____ .

## Phase 4c (stems)

Use the real stems in `Docs/Sample Tracks` (Get Weird and Shut The Whole World Out). Load the mix first, then the stems in the Audio tab.

- [x] Audio tab, Stems group: load Drums, Bass, Vocals and Other for Get Weird. Each row shows its file name, length and "matches the mix". Note the total analysis time with all four stems (compare with the mix alone).
- [x] The Tempo panel says "from drums stem" with the drums stem loaded and "from the mix" after you Remove it.
- [x] Get Weird: compare the beat grid and the kick and snare ticks with and without the drums stem (Remove it, then load it again). With the stem they should line up at least as well, and the confidence should be higher.
- [x] Shut The Whole World Out (about 148 BPM): the tempo reads about 146.8 with or without the drums stem (known drift limit). Note how the grid drifts over the song.
- [x] Direct tab: map Bass level to Zoom and to Overlay darkness. The picture reacts to the bass line and not to the drums.
- [x] Direct tab: map Vocals level to a dial. It reacts when the vocal is present and relaxes in the gaps.
- [x] Timeline: a STEMS group with DRUMS, BASS, VOCALS and OTHER lanes under HATS. Zoom in and play: the stem lanes line up with the MIX lane (same peaks in the same columns) and the playhead crosses them. The Stems chip hides and shows the lanes.
- [x] Style tab: Waveform source switches the video waveform between Mix and each loaded stem, in the preview and in an export.
- [x] Load a stem of the wrong length (for example a stem from another song): the row shows a gold warning like "Bass is 3:12 but the mix is 3:14." and a notice appears. The stem still loads.
- [x] Remove one stem: the row goes back to "not loaded" and analysis runs again. Clear stems removes all of them with one analysis. A Direct row on a removed stem's level shows "no stem loaded".
- [x] Save the project, reload the page and Open it: with the stem files still in place they come back without the Relink panel (lanes, tempo "from drums stem", session clean).
- [x] Rename or move one stem file and Open again: the Relink panel lists it as a stem. Pick file or Locate folder finds it; Skip opens without it ("Opened with 1 missing").
- [x] Use a different track (Relink panel or Open): the new project has no stems and no stem lanes.
- [x] Replace the mix in the Audio tab: the stems stay loaded and analysis runs again.
- [x] Export a short clip with stems loaded: the audio is the mix (not a stem), and the video is otherwise unchanged except for the chosen waveform source.
- [x] Memory with four stems loaded: note the browser's memory use (each decoded stem is about 60-90 MB).

## Loose ends batch 1

Use Chrome or Edge with a track that has a clear kick (Get Weird works).

- [x] Direct tab: map Low energy to Zoom punch. The punch lands with the kick, not before it (compare with the kick ticks on the timeline).
- [x] Map Bass level (with a bass stem loaded) to Zoom or Overlay darkness: it lines up with the kicks and the drum lane, not ahead of them.
- [x] Clip that starts mid-song (set the clip start away from the first bar) with Text swap on bars: it begins on the title and swaps on the following bar lines. Repeat with swap on kicks: the title shows until the first counted kick.
- [x] Waveform response: map Kick to it. The bars (also the line and the dots in those styles) get thicker as well as taller on the hit, and settle back. With no mapping nothing changes.
- [x] Text nudge: map Kick to Text nudge. The text lifts a few percent of the frame height on the kick and eases back. Check these layouts at 9:16 and 16:9:
  - Spec sheet: the text stays inside its bracket frame, also with Position top; the brackets and waveform stay fixed.
  - Caption box, Waveform card and Vinyl 9:16: the whole box, card or stack lifts, waveform included.
  - Letterbox: only the title in the top bar lifts, and it stays inside the bar.
  - Other layouts: text lifts, waveform stays.
- [x] Existing presets and saved projects open unchanged (the Text nudge dial starts with no mappings).
- [x] Soak page, visible tab, with a clean 30 fps MP4 background: the Media line reads "source 30 fps". With an NTSC (29.97) or phone (variable rate) clip, or a WebM, it reads "unknown fps" (always seeks, as before).
- [x] Export a 60 fps clip over 30 fps footage with a video background and compare the render time with before (previously about 2x slower than image backgrounds for sparse keyframes). Expect a saving only if the footage has a start offset; with zero offset 60 over 30 still seeks every frame. Try 120 fps over 30 fps too (about half the seeks). Check the soak or export log in a visible tab. Before ____ , after ____ .
- [x] The video background still moves smoothly, with no repeated or stale frames, in the exports above.

## Phase 3c-1 markers and undo

Use Chrome or Edge with a real track (Get Weird works). Compare preview and an exported 15 s clip at the same frames.

- [x] Place each point type on the Markers lane and see its effect in preview and in an exported 15 s clip, at the same frames:
  - Flash: a brief brightening that fades out.
  - Punch: a quick zoom that eases back.
  - Blank: the text, waveform and layout boxes and lines vanish, then fade back.
  - Next line: with alternate lines set in the Text tab, the text moves to the next line from the marker on.
  - Cut: with Cuts on and two clips, a hard cut to the other clip. Try Cut every Markers, and also Cut every Bar plus a Cut marker (the marker adds a cut and nearby bar cuts move aside).
- [x] Draw each range state and judge the ramps (no pops at the start or end): Breakdown (darker, quieter waveform, smaller text), Drop (brighter, a little zoom, bigger text), Blackout (full black, with a Flash marker inside still showing), Freeze (put it over Heavy reactions: the reactions and the Flash and Punch envelopes calm down, then return), Spotlight.
- [x] Fade ranges (added after user testing): draw Fade to black, Fade from black, Fade to white and Fade from white over two bars each. Each fades smoothly across the whole range with no ramp at the edges: to black ends fully black, from black starts fully black, to white ends pure white, from white starts pure white. Text and waveform stay drawn on top. Outside the range nothing changes. Preview and an exported clip match. A fade inside a Drop keeps the Drop text size and zoom. Fades use absolute song time: a fade that starts before the clip window enters mid-fade, and one that ends after the clip is cut off mid-fade.
- [x] Hold ranges (added after user testing): Hold black and Hold white snap fully black or white for the whole range with no ramp, and nothing outside it. Put Fade to white, Hold white and Fade from white back to back: no jump at either join. Hold white inside a Drop keeps the Drop text size and zoom.
- [x] Two overlapping ranges: the later start wins where it is fully in and blends in over its ramp, with no pop.
- [x] Snapping: with Snap on, new and moved markers land on beats and bars. With Alt held they land where you click. Check with a tempo and with no tempo set (no tempo: no grid snapping).
- [x] Markers outside the clip window are greyed and have no effect. Move the clip over them and the effect appears.
- [x] Sections: "Use detected sections" copies the detected sections (a second click asks before replacing). Rename a section (the label stays under 40 characters). Section bands show on the lane.
- [x] Keys: M drops a marker at the playhead, [ and ] step between markers, Delete removes the selected one, Escape deselects. None of these act while typing in a text field.
- [x] Direct tab: map the Marker source to Zoom punch. The punch fires on every point marker in the clip (a short pulse).
- [x] Undo and Redo: the header and the Markers toolbar show the same counts and tooltips ("Undo: Added Flash"). Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work from every tab (not inside a text field, where the browser's own undo runs instead).
- [x] Two quick one-off marker edits (for example two Deletes) are two undo steps. Dragging a marker, the clip grip or the focus pan is one step.
- [x] Undo back to the saved state clears the unsaved dot, and redo sets it again.
- [x] Add a background image, remove it, then undo past it: a notice appears and the background is empty, not broken.
- [x] Open a project, then replace the audio: the Undo and Redo counts are back to 0 (history cleared).
- [x] Save, then reopen: all markers are kept. Open an old project: no markers, and nothing else changed.

## Fast video decode (export)

Use Chrome or Edge. Exports now decode MP4 (H.264) video backgrounds directly instead of seeking a video element for every frame. It should be much faster on clips with sparse keyframes and shows the true source frame. The line under the export progress and in the finished notice says how many clips used it ("Fast video decode: N of M clips.").

- [x] Real FullTrack project (about 2:17, about 25 minutes before): open it and export 16:9 full length with the app at its normal address. Write down the "rendered in" time from the finished notice and the "Fast video decode: N of M clips" line.
- [x] Export the same project again with `?decode=seek` added to the app address (the line then says "Fast video decode: off (seek path selected)."). Write down its "rendered in" time and compare the two. Also compare the pictures: motion goes forwards, reversed stretches go backwards, no freezes or jumps. Frames can differ by one source frame between the two exports (the fast path shows the true frame, the seek path sometimes the previous one); that is expected.
- [x] Run `decodecheck.html` on the dev server (next to the app). Choose each Kling clip with "Check my file" and run it, then the long Editor file the same way. Expect "OVERALL: PASS". "OVERALL: INCONCLUSIVE (... not checked ...)" means the clip fell back to the seek path and nothing was verified; "OVERALL: FAIL" means the fast path showed a wrong frame.
- [x] If a clip falls back, the "Seek path:" list names it with the reason (for example "codec hevc", "rotated video", "edit list", "fragmented MP4", "decoder failed (...)"). The export still completes. Send back: the reason text, where the clip came from (phone, camera, Kling, editor export) and, if you can, the "Check my file" output.
- [x] If "Check my file" shows "FAST WRONG" lines or "OVERALL: FAIL", send back the whole page output and say which clip it was.
- [x] Export a 15 s clip with an MP4 phone or camera clip as the background: the line and the finished notice say "Fast video decode: 1 of 1 clip." and the video looks right (motion forwards, no jumps or freezes).
- [x] Put a WebM, an HEVC (for example an iPhone "High Efficiency" clip) and a rotated portrait phone clip in the cut pool: each is named on the "Seek path:" list with its reason, and the export still completes and looks right.
- [x] Direction flips on and Cuts on with two MP4 clips: reversed stretches play smoothly backwards in the export and the loop crossfade looks right.
- [x] Cancel a long export halfway: "Export cancelled", no file kept, and a new export right after works.
- [x] Keep the tab in the background (or minimise the window) during part of a long export: it keeps going and finishes correctly. Note roughly how much slower it was (about 1.4x slower was measured with another tab in front; a truly hidden tab has not been measured).
- [x] During a full-length export, watch the Chrome tab memory in Task Manager: it should stay roughly flat, not climb for the whole export. Report it if it does.

## Player controls and text colour

Use Chrome or Edge with a real track (a few minutes long). Section start, Previous marker and Next marker sit in the transport bar next to Play. Times in the tooltips and readout are relative to the clip.

- [x] With section markers: put three section markers and press Section start while paused in the middle of the second one: it goes to that section's start. Press it again after a second or more: it goes to the previous section's start, and then the clip start. Do it again while playing: the jump happens and playback keeps going.
- [x] Press Section start twice quickly (within 1 s) just after a section start: the second press goes to the previous section.
- [x] With no section markers but a detected structure: Section start goes to the same points as the bands on the SECTIONS lane. With no sections at all it goes to the clip start. At the clip start it stays there.
- [x] Previous and Next marker with point markers, ranges and sections: each press lands on the next marker's start (a range at its start). The time readout updates at once, audio keeps playing, and the selected marker in the inspector does not change.
- [x] Use a 15 s clip with markers outside it: markers outside the clip are skipped. With no marker inside the clip, Previous and Next are disabled (greyed).
- [x] Disabled states: all three buttons are disabled with no audio loaded and during an export. Section start stays enabled with audio and no markers.
- [x] Keys: [ and ] still jump to the previous and next marker and select it, but now only to markers inside the clip.
- [x] Text colour: in the Style tab, pick cream, ink, navy and red and a custom colour on all 10 layouts, in 9:16 and 16:9. Text and the waveform's unplayed part follow the colour. Shapes, rules, brackets and decoration keep their colours.
- [x] Dark text on Caption box, Waveform card and Letterbox (and the Vinyl record): the panel behind the text turns light cream, so the text stays readable. The Caption box outline follows the text colour. White, cream and gold keep the dark panel. (Vinyl grooves vanish on cream; that is expected.)
- [x] Waveform on those panels: with a dark text colour the played part stays visible against the unplayed part. If the accent is too faint on the panel, the played part uses the text colour and the unplayed part is dimmer.
- [x] Undo and redo of a colour change: the header says "Undo: Changed text colour", one step per change (a picker drag is one step).
- [x] Save, then reopen: the text colour is kept. Open an old project: white text, nothing else changed.
- [x] Export a real 15 s clip with a non-white colour (once on a layout with a light panel): the exported frame has the same text colour and panel as the preview.

## Help and README

Use Chrome or Edge with a real track and the dev server (npm run dev). Help is the drawer on the right; the Help button is at the right end of the header.

- [x] Open Help from the header button, close it with Close, open it again with the ? key, close it with Esc. Each time it opens on Getting started (or on the topic you asked for).
- [x] Focus in a text field (project name, Track title, Artist): typing ? types the character and does not open Help. Esc in a field with Help open leaves Help open.
- [x] The small ? at the end of the tab row opens Help on the current tab's topic, for all seven tabs (Audio to Direct). Clicking it again after scrolling the drawer jumps back to that topic.
- [x] The contents chips at the top jump to their topics. The last one (FAQ) scrolls its heading to the top of the drawer.
- [x] With Help open: Space plays and pauses, [ and ] jump between markers, M drops a marker, and playback is not stopped by opening or closing the drawer.
- [x] Select a marker, open Help, press Esc: Help closes and the marker is still selected. A second Esc deselects it.
- [x] Narrow the window below about 1100 px: Help covers the preview and the right part of the timeline; closing it brings them back. At 1366 px wide with a Restore prompt showing, Help covers the prompt's buttons; close Help first, then use them.
- [x] Read each Help topic once (Getting started, the seven tabs, Timeline and markers, Keyboard shortcuts, FAQ). Note anything wrong, missing or confusing; you are the final judge of the wording.
- [x] Read the FAQ answers (export time, slow path, files and browsers, where files go, uploads, tempo, markers and ranges, undo, Restore, moved files) and check each against what the app does.
- [x] README: render README.md locally in VS Code preview (it should look the same on GitHub). Both screenshots show, the links work, and the text reads well.
- [x] README quick start from a fresh clone: git clone, then in app run npm install and npm run dev; the app opens in Chrome or Edge.
- [x] The player readout counts from the clip start, while marker times count from the song start. Help explains this. Check that a marker at 5.000 s can read 00:04 in the player when the clip starts on the first bar line, and that the Help wording makes that understandable.
- [x] Export both shapes and cancel during the second: the notice names the shape that finished and says its file stays in the folder; the cancelled shape leaves no partial file.

## Lyrics M2 (lyrics data, LRC, lyric lane)
- [x] Project bar: Reel | Lyrics switch. Switching to Lyrics shows a Lyrics tab, a Lyrics lane on the timeline, and only the Plain and Accent rule layouts. Switching back hides them and restores the Reel layouts (layout resets to Spec sheet).
- [x] Lyrics tab > Import LRC with a real .lrc file: lines appear in the list and as blocks on the lane. A file with unreadable lines shows a notice with the count.
- [x] Import again with lines present: a Replace / Cancel prompt appears; Replace is one undo step.
- [x] The preview shows the current line as plain text in the middle, and the title and artist block where Title and artist says (Bottom left, Bottom centre, Top, None).
- [x] Edit a line's text, change its start time (mm:ss.xx), Split at the cursor, Merge with next, Delete, Add line at playhead. Each is one Ctrl+Z.
- [x] Drag a block on the lane to move it, drag its left and right edges to retime; it never crosses a neighbour. One drag is one Ctrl+Z. Click a block: the playhead jumps to it.
- [x] Save, reopen: the lines, placement and project type are the same.
- [x] Export LRC, then Import it again: start and end times match (to 0.01 s).
- [x] A Reel project is unchanged: no Lyrics tab or lane, the same ten layouts, the same export.

## Lyrics M3 (style engine)
- [ ] Open the app with `#lyrics-looks` on the address (http://127.0.0.1:5173/#lyrics-looks). Compare every look, Simple on the left and Extreme on the right, with the prototype (`Docs/lyrics-prototype/template.html`, same word, same intensity): Gold Award (AWARD), Candy (Unicorn), Fire (FIRE), Chrome (FURIOUS). Sparkle, streaks and the Fire flame are not expected yet. Look closely for stray triangles across letter notches, and for sharp corner tips on the back layers at Extreme.
- [ ] A Lyrics project with an imported LRC shows the 3D line in the preview while playing, and it changes with the lyrics. The title and artist block stays in the margin. No line active shows nothing.
- [ ] Text style tab (Lyrics projects only): switch Gold Award, Candy, Fire and Chrome; the preview follows each time. Switch quickly ten times and check the browser console for WebGL context warnings.
- [ ] Move Intensity between 0% and 100% for each look; the change is smooth and matches the gallery.
- [ ] Change Font; change Face, Rim and Body colours (each recolours every layer of that part); Reset look returns to the shipped colours. The Reset button is disabled when nothing has been changed.
- [ ] Show advanced: Depth, Bevel, Glow, Light and Gloss each change the look, and none of them makes the letters break up at 50% or 150%.
- [ ] A long lyric line wraps onto two or three rows on 9:16 and stays readable; on 16:9 it uses fewer rows. A line with one very long word still fits.
- [ ] Export 9:16 and 16:9 and play both: the 3D text is there, matches the preview, and is in sync with the audio. Note the export time of a full song against its length.
- [ ] Undo and redo each of: look, intensity (one drag is one step), font, colour (one picker drag is one step), tweak, Reset look.
- [ ] Save and reopen: look, intensity, font, colours and tweaks are the same.
- [ ] A Reel project is unchanged and has no Lyrics or Text style tab.

## Lyrics extras (sparkles, streak, Fire flame)
- [ ] Open the app with `#lyrics-looks` on the address. Compare all four looks at Simple and Extreme with the prototype (`Docs/lyrics-prototype/template.html`), extras included: Gold (twinkling points and a gold streak), Candy (floating points), Fire (rising embers and the flame across the letters), Chrome (a blue streak and points sweeping across).
- [ ] The sparkles and the streak are visible on all three backgrounds (dark, grey, bright). Note how they look on bright: pale or washed out is a known limit (M6), but invisible is not. If sparkles are invisible or very dim even on dark or grey, tell me: the plan has a blending fallback that was not applied because I could not look in a browser.
- [ ] Drag the Time slider and press Play: the sparkles move (twinkle, float, rise, sweep) and the Fire flame animates; nothing flickers or jumps.
- [ ] The extras grow from Simple to Extreme in each look (more points, a stronger streak, a stronger flame).
- [ ] Play a Lyrics project: the extras show only while a line is on screen, stay in place when a line changes, and fade with a Blank marker.
- [ ] Export 9:16 and 16:9: pause the preview at a time, then compare that frame with the same time in the export file: the sparkles are in the same places.
- [ ] Text style tab: the Glow swatch recolours the sparkles and the streak; the Glow slider (Advanced) changes the streak and the bloom but not the sparkles; Reset look restores them.
- [ ] A Reel project is unchanged.

## Lyrics M4 (intensity lane)
- [ ] In a Lyrics project there is an INTENSITY lane under the LYRICS lane, with a row under it (Drive from drops and the hint). The lane is not clipped and the whole timeline still fits.
- [ ] Drag on the empty lane to draw a range over a chorus: its edges snap to the lyric lines (hold Alt to place freely). The lines inside it are drawn more intense in the preview (shape, colour, sparkles, streak, flame), and each affected lyric block shows a taller bar along its bottom.
- [ ] Select the range and change Level, Fade in, Fade out and Curve: the result changes as described in Help. A fade across a verse builds up line by line. Hard edge jumps straight to the level.
- [ ] A range lower than the Base intensity (the dashed line on the lane, set on the Text style tab) does nothing, and the lane shows why.
- [ ] Move a range by its body, resize it by an edge, delete it with Delete or the button: each is one undo step (Ctrl+Z, Ctrl+Y), and one drag is one step.
- [ ] Split a line (Lyrics tab) and put a range over only one half: only that half is more intense.
- [ ] Tick Drive from drops with a drop marker range on the timeline: the lines under it jump to the strongest look; with the box unticked they do not (it is off by default).
- [ ] Play a song with several ranges: the preview plays through the line changes without a freeze; edit a range while a line is on screen and the line changes at once.
- [ ] Export 9:16 and 16:9 and compare a frame with the preview at the same time: same intensity, same sparkles.
- [ ] Save and reopen: ranges, their fades and curves and the Drive from drops box are the same. A Reel project has no Intensity lane and is unchanged.

## Lyrics intensity easing inside a line
- [ ] Draw a range over a long line with a Fade in of 2 s and an Ease in curve: while that line shows, the look eases up (the shape gets deeper and bolder, the colours, glow, sparkles and flame build) instead of being full strength from the first moment.
- [ ] Try each curve (Linear, Ease in, Ease out, S-curve, Hard edge) on the same fade: each looks different; Hard edge jumps.
- [ ] A Fade out eases the look back down at the end of a range, also inside a line.
- [ ] A fade of 10 s across several lines builds up smoothly across them.
- [ ] Play it through: the preview may stutter briefly when the 3D shape moves to the next of its ten levels, mostly where the intensity is changing. Note how often and how long. Playing through the same part a second time should be smoother.
- [ ] Edit a range while the preview plays: the look changes at once (a short hitch is expected).
- [ ] Export 9:16 and 16:9: the eased frames match the preview at the same time.

## Lyrics M5a (line motion and transitions)
- [ ] Open the app with `#lyrics-motion` on the address. For each of the four looks, in both ratios, scrub the Time slider across the crossover at 3 s and try each Transition: Instant, Dissolve, Move in, Slide in, Push, Zoom through, Rise, Pop, Flip. The leaving line goes out and the entering line comes in as the Help describes; nothing flickers or pops, and the sparkles and streak stay still while the lines move.
- [ ] Move in, Slide in and Push look clearly different: Move in flies the new line in after the old one has gone, Slide in is a short drift with a fade, Push moves both lines together.
- [ ] The sparkles and streak sit behind the words.
- [ ] On the Lyrics lane, hold Alt and drag the edge of a line that touches its neighbour: the neighbour stays and a gap opens. Without Alt the shared edge moves both. Set Transition to Instant to see the gap exactly.
- [ ] Direction changes the side for Move in, Slide in and Push (and does nothing for the others). Duration changes how long it takes. Instant has no motion at all.
- [ ] In a Lyrics project, open the Motion tab: the default is Dissolve; choosing a Transition changes both Enter and Exit; Show advanced lets you pick them separately and the Transition reads Custom for a mixed pair; Reset restores the defaults; each change is one undo step.
- [ ] Easing: Linear, Ease in, Ease out and Ease in and out each feel different. Overlap makes the exit start earlier (the leaving line goes before the next one starts), Lead-in makes a line come in before its time.
- [ ] Sway: 100% looks like the wobble the text always had, 0% holds the text still, in between is gentler. Check it with the preview playing.
- [ ] The crossover of two lines at different Intensity lane levels: each line keeps its own level while they overlap (set a range over one line only).
- [ ] A very short line (a second or less) with a long Duration does not pop or flicker.
- [ ] A Blank marker fades both lines of a crossover.
- [ ] Seek the playhead into the middle of a transition in the real preview: the picture is right at once. Export 9:16 and 16:9 and compare a frame at the same time as the preview.
- [ ] Choosing Instant with Lead-in and Overlap at 0 shows the lines exactly when they used to appear and disappear. A Reel project is unchanged and has no Motion tab.

## Lyrics glint

- [ ] Open the app with `#lyrics-motion`, tick Glint and Play. On each of the four looks, in both ratios, one diagonal band of light crosses each line once, just after it arrives. The words stay still and readable, and the band starts and ends fully off the letters (try a long line in 9:16, which wraps to several rows).
- [ ] Is the band wide and bright enough? Too much? Say so: width, slant and brightness are single numbers.
- [ ] In a project, the Glint button on a row puts a star on that block in the Lyrics lane, and only that line glints. Undo turns it off again.
- [ ] A higher Intensity lane range over a glint line makes the glint brighter. At zero intensity it still shows.
- [ ] Export with a glint line: the sweep matches the preview.


## Lyrics looks: Dash, Violet, Active

- [ ] Open the app with `#lyrics-looks`. Compare Dash, Violet and Active with their references at Simple and Extreme. Tick Play: the joined letters in Active do not flicker or show seams.
- [ ] In a 9:16 project, a long line wraps and each row has its own reflection line at the same height.
- [ ] Change the Face colour on each of the three looks: the line follows. Reset look brings the shipped colours back.
- [ ] Pick Lobster and both Montserrat faces on other looks. Gold and Candy do not offer the Montserrat faces.
- [ ] Export 15 s with one of the three looks: it matches the preview.

## Camera and Base extrusion

- [ ] Drag the camera cube: the lyrics turn with it. The cube follows the pointer; drag up shows more of the underside. One Undo reverses the whole drag.
- [ ] Type -20 into X and press Enter; clear the field and click away (the angle stays). Type 99: it becomes 30. Arrow keys on the cube move 1 degree.
- [ ] The round arrow centres the camera. Change look and Reset look keep the camera.
- [ ] Base extrusion at 50%, 100% and 250% on Dash, Active and Gold, at Simple and Extreme. At 250% nothing tears or flickers.
- [ ] Export 15 s with a turned camera: it matches the preview.
- [ ] A new project starts at X -15, Y 0. X -30 and +30 show the same depth, below and above, on every look; X 0 shows none up or down. No white slivers at either end with Base extrusion 250%.

## Lyric position

- [ ] Each of the nine spots moves the lyrics there; the front of the letters stays inside the margin and wrapped rows line up on the chosen side.
- [ ] Size and both nudges move the preview while dragging, and one Undo reverses each drag. Reset position returns to middle centre at 100%.
- [ ] Change look and Reset look keep the position. Save and reopen the project keeps it.
- [ ] With a slide transition at a corner spot, nothing is cut off at a hard edge inside the frame.
- [ ] 9:16 and 16:9 both keep the text on screen. Export 15 s at a corner spot: it matches the preview.
- [ ] At each corner spot with the camera at X and Y 30 and -30, no front letter is cut off. With Base extrusion 250% the back layers may run past the edge; nudge to bring them in.

## 2D lyric style

- [ ] Choose 2D: white text with a thin black outline. Camera, Base extrusion and Advanced are hidden; choosing the 3D look you came from brings it back as you left it.
- [ ] Each font draws; small captions at the bottom of a 9:16 video are easy to read in preview and export.
- [ ] Box on: one box per row, aligned as Position says. It fades together with the text.
- [ ] Glow, Light, Gloss and Outline width change the preview while dragging; one Undo reverses each drag.
- [ ] Raise the Intensity lane: the letters thicken and slant smoothly, with no filled-in notches or counters.
- [ ] A glint line sweeps in the Glow colour. Transitions and sway work.
- [ ] Switch between 2D and 3D several times during playback: no blank or frozen preview. Save and reopen keeps the 2D settings.
- [ ] Export 15 s in 2D with a box and glow: it matches the preview.

## Stamp

- [ ] Choose Stamp: black stencil ink, worn and sprayed, over your video or still. Change the Text colour: ink and overspray follow.
- [ ] Play: the pattern jumps like stop-motion without the brightness flashing. Switch Flicker off: it holds still and differs from line to line.
- [ ] Wear and Overspray at 0 and 100, on Stamp and on plain 2D. Raise the Intensity lane: more wear and spray.
- [ ] Both stencil fonts keep their breaks open at Extreme. Playback stays smooth through a whole verse.
- [ ] 2D and Stamp switch back and forth; Reset look returns each to its own start. Save and reopen keeps Stamp.
- [ ] Export 15 s with Stamp: the pattern matches the preview.
