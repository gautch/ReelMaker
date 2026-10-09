# Polish batch 1 - design

Status: approved by the user in chat. Date: 2026-10-09. Source: items 1-4 of the user's ideas list (`Docs/Josh-Update-Ideas.md`, the Bugs section). Small, independent fixes; each is reproduced first, the cause is found, then fixed with a test where logic is testable and a browser check where it is not.

## 1. "Restore your last session" Discard needs two clicks

Reproduce: leave an unsaved draft, reload. Clicking Discard once does not remove the prompt; the second click does. Find the cause (likely the prompt re-rendering or a busy/confirm state swallowing the first click, or the discard flow re-offering the draft). One click on Discard must discard the draft and dismiss the prompt. The "Restore anyway" confirmation path keeps working.

## 2. Notification Dismiss sometimes does nothing

Reproduce by triggering every notice the app can raise (success, warning and error kinds, the export notices, the project open/save notices, the restore/relink notices and the history notice for dangling media) and clicking Dismiss. Find why Dismiss fails for some (for example a notice that is re-raised by an effect right after `setNotice(null)`, a notice rendered by a different component than NoticeBar, or one that is covered by another element). Dismiss must always clear the notice. A test where the cause is logic.

## 3. Tabs are hard to click

The hit area is the underline, not the text plus padding. Make the whole tab (text and padding) the click target. Look at the `.tab` rules in `app/src/ui/shell.css` and the markup in `app/src/ui/tabs.tsx` (the `!important` background, the inset box-shadow underline, any pseudo-element or wrapper capturing the click). Keyboard access and the selected look stay the same.

## 4. Timeline tall enough for every lane

Read as: all lanes fit in the timeline without vertical scrolling (the original note says "so all layers are accounted for and vertical scroll is needed"; the intent is that no lane is hidden). Lanes today: wave, kick, snare, hat, sections, cuts, the new Markers lane, and the optional stem lanes. Make the timeline area taller, or let its height follow its content, so every lane shows at once for the common case (without stems or with the stem lanes hidden), and keep a vertical scroll only as the fallback when stem lanes make it taller than the available space. The preview must not become unusably small on a typical laptop window (about 1366x768); pick a sensible split and report it.

## Constraints

CRLF and ASCII only in source and test files; never `tsc -b`; full suite and build stay green (980 tests now); no new dependencies; layout snapshots unchanged; use the existing tokens and classes.
