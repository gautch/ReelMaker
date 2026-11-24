import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { runLyricsEdit, setKind } from './panels/lyricsActions';
import { openFromPicker, saveProject, useProjectFlow } from './projectActions';

const MAX_NAME = 100;

export function ProjectBar() {
  const name = useStore((s) => s.projectName);
  const setName = useStore((s) => s.setProjectName);
  const dirty = useStore((s) => s.dirty);
  const exporting = useStore((s) => s.exporting);
  const kind = useStore((s) => s.project.kind);
  const hasAudio = useStore((s) => s.audio !== null);
  const busy = useProjectFlow((s) => s.busy);
  const relinking = useProjectFlow((s) => s.relink !== null);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const openBtn = useRef<HTMLButtonElement>(null);

  const locked = exporting || busy || relinking;
  const canSave = !locked && (hasAudio || dirty);
  // Inline confirm before replacing unsaved work. The second click goes straight to the picker, so the
  // click's user activation is still there for it (never a confirm after the picker returns).
  const showConfirm = confirming && dirty && !locked;
  useEffect(() => { if (!dirty || locked) setConfirming(false); }, [dirty, locked]);
  const open = () => {
    if (dirty && !showConfirm) { setConfirming(true); return; }
    setConfirming(false);
    void openFromPicker();
  };
  const cancelConfirm = () => {
    setConfirming(false);
    setTimeout(() => openBtn.current?.focus(), 0);
  };
  const cancelled = useRef(false);
  const commit = () => {
    const text = draft;
    setDraft(null);
    if (cancelled.current) { cancelled.current = false; return; }
    if (text !== null) setName(text.trim().slice(0, MAX_NAME));
  };

  return (
    <div className="projbar">
      <label className="projbar-name">
        <input
          type="text" aria-label="Project name" spellCheck={false} maxLength={MAX_NAME} placeholder="Untitled"
          value={draft ?? name} title={name || undefined} disabled={exporting}
          onFocus={() => setDraft(name)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
          }}
        />
      </label>
      <span className="chips" role="group" aria-label="Project type">
        {(['reel', 'lyrics'] as const).map((k) => (
          <button key={k} className="chip" aria-pressed={kind === k} disabled={exporting} onClick={() => runLyricsEdit((p) => setKind(p, k), 'Changed project type')}>{k === 'reel' ? 'Reel' : 'Lyrics'}</button>
        ))}
      </span>
      <i className={`projbar-dot ${dirty ? 'on' : ''}`} role="img" aria-label={dirty ? 'Unsaved changes' : 'No unsaved changes'} title={dirty ? 'Unsaved changes' : 'Saved'} />
      {showConfirm ? (
        <span className="projbar-confirm" role="group" aria-label="Open another project">
          <span>Unsaved changes. Open anyway?</span>
          <button className="hbtn primary" autoFocus onClick={open}>Open anyway</button>
          <button className="hbtn" onClick={cancelConfirm}>Cancel</button>
        </span>
      ) : (
        <>
          <button ref={openBtn} className="hbtn" disabled={locked} onClick={open}>Open</button>
          <button className="hbtn" disabled={!canSave} onClick={() => { void saveProject(false); }}>Save</button>
          <button className="hbtn" disabled={!canSave} onClick={() => { void saveProject(true); }}>Save as</button>
        </>
      )}
    </div>
  );
}
