import { useRef, useState } from 'react';
import { useStore } from '../state/store';
import { openFromPicker, saveProject, useProjectFlow } from './projectActions';

const MAX_NAME = 100;

export function ProjectBar() {
  const name = useStore((s) => s.projectName);
  const setName = useStore((s) => s.setProjectName);
  const dirty = useStore((s) => s.dirty);
  const exporting = useStore((s) => s.exporting);
  const hasAudio = useStore((s) => s.audio !== null);
  const busy = useProjectFlow((s) => s.busy);
  const relinking = useProjectFlow((s) => s.relink !== null);
  const [draft, setDraft] = useState<string | null>(null);

  const locked = exporting || busy || relinking;
  const canSave = !locked && (hasAudio || dirty);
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
      <i className={`projbar-dot ${dirty ? 'on' : ''}`} role="img" aria-label={dirty ? 'Unsaved changes' : 'No unsaved changes'} title={dirty ? 'Unsaved changes' : 'Saved'} />
      <button className="hbtn" disabled={locked} onClick={() => { void openFromPicker(); }}>Open</button>
      <button className="hbtn" disabled={!canSave} onClick={() => { void saveProject(false); }}>Save</button>
      <button className="hbtn" disabled={!canSave} onClick={() => { void saveProject(true); }}>Save as</button>
    </div>
  );
}
