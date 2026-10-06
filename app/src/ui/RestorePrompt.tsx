import { useEffect, useRef, useState } from 'react';
import type { DraftPayload } from '../project/draft';
import { useStore } from '../state/store';
import { draftStore, hasOpenPicker, restoreDraft, useProjectFlow } from './projectActions';

function when(ms: number): string {
  try {
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
  } catch {
    return '';
  }
}

/** Startup prompt for the most recent session draft, plus the no-picker note. Renders nothing when there is no draft. */
export function RestorePrompt() {
  const [draft, setDraft] = useState<DraftPayload | null>(null);
  const [noPickerNote, setNoPickerNote] = useState(() => !hasOpenPicker());
  const busy = useProjectFlow((s) => s.busy || s.relink !== null);
  const dirty = useStore((s) => s.dirty);
  const [confirming, setConfirming] = useState(false);
  const mounted = useRef(true);
  const restoreBtn = useRef<HTMLButtonElement>(null);
  const unsubs = useRef(new Set<() => void>());
  useEffect(() => () => {
    mounted.current = false;
    for (const u of unsubs.current) u();
    unsubs.current.clear();
  }, []);
  useEffect(() => { if (!dirty) setConfirming(false); }, [dirty]);

  useEffect(() => {
    let live = true;
    draftStore.latest().then(
      (d) => { if (live && d && typeof d === 'object' && d.file !== undefined) setDraft(d); },
      () => undefined,
    );
    return () => { live = false; };
  }, []);

  /** After an attempt (and after the Relink panel closes, if it opened): if that draft is still stored, offer it again. */
  const offerAgainIfKept = async (d: DraftPayload) => {
    try {
      if (useProjectFlow.getState().relink) {
        await new Promise<void>((done) => {
          const unsub = useProjectFlow.subscribe((s) => { if (!s.relink) { unsub(); unsubs.current.delete(unsub); done(); } });
          unsubs.current.add(unsub);
        });
      }
      if (mounted.current && await draftStore.has(d)) setDraft(d);
    } catch { /* the prompt just stays hidden */ }
  };

  const restore = () => {
    const d = draft;
    if (!d) return;
    // Inline confirm before replacing unsaved work; the second click restores straight away (gesture kept).
    if (dirty && !confirming) { setConfirming(true); return; }
    setConfirming(false);
    setDraft(null);
    // The click is the user gesture: restoreDraft reaches resolveFiles with no await before it.
    void restoreDraft(d).then(() => offerAgainIfKept(d), () => offerAgainIfKept(d));
  };
  const cancelConfirm = () => {
    setConfirming(false);
    setTimeout(() => restoreBtn.current?.focus(), 0);
  };
  const discard = () => {
    setConfirming(false);
    setDraft(null);
    void draftStore.discardAll();
  };

  return (
    <>
      {draft && (
        <div className="notice restore" role="region" aria-label="Restore session">
          <span className="label">Draft</span>
          <span>{confirming ? 'Unsaved changes. Restore anyway?' : 'Restore your last session?'}</span>
          <span className="restore-meta">{draft.name ? `${draft.name} \u00b7 ` : ''}{when(draft.savedAt)}</span>
          <span className="restore-actions">
            {confirming ? (
              <>
                <button className="hbtn primary" autoFocus disabled={busy} onClick={restore}>Restore anyway</button>
                <button className="hbtn" disabled={busy} onClick={cancelConfirm}>Cancel</button>
              </>
            ) : (
              <>
                <button ref={restoreBtn} className="hbtn primary" disabled={busy} onClick={restore}>Restore</button>
                <button className="hbtn" disabled={busy} onClick={discard}>Discard</button>
              </>
            )}
          </span>
        </div>
      )}
      {noPickerNote && (
        <div className="notice warning" role="status">
          <span className="label">Notice</span>
          <span>Reopening will ask you to locate your files.</span>
          <button className="btn ghost" onClick={() => setNoPickerNote(false)}>Dismiss</button>
        </div>
      )}
    </>
  );
}
