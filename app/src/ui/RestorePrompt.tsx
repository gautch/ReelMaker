import { useEffect, useState } from 'react';
import type { DraftPayload } from '../project/draft';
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

  useEffect(() => {
    let live = true;
    draftStore.latest().then(
      (d) => { if (live && d && typeof d === 'object' && d.file !== undefined) setDraft(d); },
      () => undefined,
    );
    return () => { live = false; };
  }, []);

  const restore = () => {
    const d = draft;
    if (!d) return;
    setDraft(null);
    // The click is the user gesture: restoreDraft reaches resolveFiles with no await before it.
    void restoreDraft(d);
  };
  const discard = () => {
    setDraft(null);
    void draftStore.discardAll();
  };

  return (
    <>
      {draft && (
        <div className="notice restore" role="region" aria-label="Restore session">
          <span className="label">Draft</span>
          <span>Restore your last session?</span>
          <span className="restore-meta">{draft.name ? `${draft.name} \u00b7 ` : ''}{when(draft.savedAt)}</span>
          <span className="restore-actions">
            <button className="hbtn primary" disabled={busy} onClick={restore}>Restore</button>
            <button className="hbtn" disabled={busy} onClick={discard}>Discard</button>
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
