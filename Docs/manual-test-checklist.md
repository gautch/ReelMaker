# Phase 1 manual checklist

Run on the target machine (Windows, Chrome or Edge). Tick each item.

- [ ] Load a 3–4 minute mix: waveform fills the timeline, header shows NOMINAL.
- [ ] Scrub by clicking and dragging on the waveform, while paused and while playing. Preview updates immediately.
- [ ] Drag the clip grip: window snaps to whole seconds and preview timestamps follow.
- [ ] Switch 15s / 30s / 60s / Full: only lengths that fit appear; start stays inside the track.
- [ ] Ctrl + wheel zooms, minimap appears, wheel pans, Space and Left/Right work.
- [ ] Walk through all 10 layouts in 9:16 and 16:9: no overlapping or off-canvas text.
- [ ] Change typeface, accent, waveform style, text fields, Darken, Text size, Position.
- [ ] Override a dial for 16:9 only: OVERRIDE tag shows, 9:16 unchanged, Reset works.
- [ ] Drop an image, a video, and a whole folder into the media bin; tag and filter.
- [ ] Video background loops with a crossfade; in/out points trim it.
- [ ] Portrait image in 16:9 shows the tight-crop warning; dragging the preview moves the focus.
- [ ] Unsupported file shows a notice naming the file.
- [ ] Export 15s 9:16: opens in a player, picture and audio in sync, correct length.
- [ ] Export 30s both ratios in one run; cancel mid-export leaves no partial file.
- [ ] Export a full-length song at 1080p: memory stays flat, file plays to the end.
- [ ] 60 fps export works.
- [ ] Open in Firefox or Safari: clear unsupported-browser message.
- [ ] Offline test: disconnect the network, reload the built app (`npm run preview`): everything works, fonts included.

## Phase 2 (analysis)

Run on the target machine (Chrome or Edge on Windows) with the sample tracks.

- [ ] Load "Untitled-441 - Get Weird" (full mix): Tempo shows 140 BPM within 0.5 and a green confidence square; the analysis progress bar runs and the UI stays responsive.
- [ ] Load "Untitled-455 - Shut The Whole World Out" (full mix): Tempo shows 148 BPM within 0.5.
- [ ] If a tempo is wrong: Half, Double, Set BPM (type a value, Apply) and Grid offset (Earlier / Later, Shift for 1 ms) fix it, and the grid updates instantly.
- [ ] With GRID on Bars and then Beats, the kick ticks sit on the grid lines on both tracks; after at most one nudge the bar lines land on the downbeat.
- [ ] SECTIONS lane shows bands with guessed labels on both tracks, including the stops in Get Weird (labelled Break).
- [ ] KICK / SNARE / HATS lanes show ticks; Mute hides a lane's ticks and un-muting brings them back.
- [ ] Re-analyze after editing the tempo asks "Replace your tempo with a fresh detection?"; Keep leaves the tempo, Replace restores the detected one.
- [ ] The Text panel's Tempo field follows the BPM until you type in it; after typing it no longer changes.
- [ ] The 30s clip chip becomes a whole number of bars (for example 18 bars at 140 BPM); the grip reads "CLIP bar N -> M" and snaps to bar lines while dragging; the clip info above the preview shows the bar count.
- [ ] Export the 30s clip: the file starts on a bar line, audio and video are in sync, and the file length matches the bar count (about 30.9 s at 140 BPM).
- [ ] Changing BPM or the offset re-snaps the clip start to the nearest bar.
- [ ] Load a very short file (under 8 s) or silence: a gold notice says to type a BPM, the grid stays hidden until you set one, clips use whole seconds, and everything else still works.
- [ ] Loading a second track while the first is still analysing does not show the first track's results.

## Phase 3a (reactivity)

Run on both reference tracks with the Punchy preset.

- [ ] Zoom punch lands on the kick ticks.
- [ ] Off removes all motion.
- [ ] Subtle is gentle; Heavy is strong but does not strobe.
- [ ] Editing a card shows Custom and keeps the edit.
- [ ] Text swap with two alternate lines steps every bar.
- [ ] The exported MP4 matches the preview (watch a punchy section both ways).
- [ ] Record export time for a 60 s clip with Heavy at 30 fps and 60 fps, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .

## Phase 3b (cuts)

Run on "Untitled-441 - Get Weird" with 3 or more clips in the cut pool.

- [ ] Cuts land on the beat grid: with Cut every set to Bar, a cut falls on every bar line at 140 BPM.
- [ ] Kick and Snare triggers follow the KICK / SNARE lane ticks.
- [ ] The minimum gap stops strobing on a fast kick.
- [ ] Sequence follows the pool order numbers; Shuffle gives a different order with no back-to-back repeat.
- [ ] Re-shuffle changes the order.
- [ ] Keep running and Restart at each cut both look right.
- [ ] The hitch at a cut in the preview is small.
- [ ] Export matches the preview at a cut (watch a cut both ways).
- [ ] Removing a pooled clip from the bin removes it from the pool and the order numbers stay contiguous.
- [ ] Record export time for a 60 s clip with an 8-clip pool and Heavy reactions, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .

## Playback direction

Run on "Untitled-441 - Get Weird" with a real video in the bin and Direction on.

- [ ] Flips land on the beat grid: with Flip every set to Bar, a flip falls on every bar line at 140 BPM, and each flip lines up with a FLIPS lane tick.
- [ ] Reverse looks right in the preview and in an export.
- [ ] No black frames at the loop ends in either direction.
- [ ] Keep running and Restart both look right: with Restart, a clip appearing during a reversed stretch plays backwards from its start.
- [ ] Preview steppiness is acceptable on real 1080p video (video length ____ , size ____ ).
- [ ] The exported MP4 matches the preview at a flip (watch a flip both ways).
- [ ] Record export time for a 60 s clip with Direction and Cuts on, against the earlier 0.21x / 0.45x numbers: 30 fps ____ , 60 fps ____ .
