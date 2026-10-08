import { useEffect, useRef, useState } from 'react';
import { STEM_LABELS } from '../model/stems';
import { resolveFiles } from '../project/files';
import { pickAudio, pickFolderFiles, pickMedia } from '../project/pickers';
import type { FileRef } from '../project/schema';
import { closeRelink, completeOpen, handleStore, useProjectFlow } from './projectActions';
import {
  canOpen, confirmMismatch, formatSize, initRelink, mergeResolution, pickForRef, rejectMismatch, remainingRefs, rowStatus, skipRef, toResolution,
  type RelinkState, type Resolved,
} from './relinkModel';

type Target = { kind: 'ref'; id: string } | { kind: 'template' };

const roleLabel = (r: FileRef): string => (
  r.role === 'track' ? 'Track' : r.role === 'stem' ? `${r.stem ? STEM_LABELS[r.stem] : 'Audio'} stem` : r.kind === 'video' ? 'Video' : 'Image'
);
const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;
const noRead = async (): Promise<File | null> => null;

/** The Relink panel: shown when an opened project (or a restored draft) has files that could not be found. */
export function RelinkPanel() {
  const relink = useProjectFlow((s) => s.relink);
  if (!relink) return null;
  return <RelinkDialog key={relink.id} />;
}

function RelinkDialog() {
  const relink = useProjectFlow((s) => s.relink)!;
  const { loaded, resolution, fileHandle, draft } = relink;
  const [state, setState] = useState<RelinkState>(() => initRelink(loaded.files, resolution));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const target = useRef<Target | null>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    return () => {
      // The opener (Open or Restore) is usually disabled or gone by now: fall back to the header's Open button.
      setTimeout(() => {
        try {
          if (document.querySelector('.relink')?.contains(document.activeElement)) return;
          const back = prev && prev.isConnected && prev !== document.body && !(prev as HTMLButtonElement).disabled ? prev : document.querySelector<HTMLElement>('.projbar .hbtn');
          back?.focus();
        } catch { /* nothing to focus */ }
      }, 0);
    };
  }, []);

  // Files with a stored handle whose permission could not be asked (the picker may have used up the click):
  // a fresh click on Allow access asks again.
  const [withHandle, setWithHandle] = useState(0);
  useEffect(() => {
    let live = true;
    const refs = remainingRefs(initRelink(loaded.files, resolution));
    Promise.all(refs.map((r) => handleStore.get(r.name, r.size))).then(
      (hs) => { if (live) setWithHandle(hs.filter(Boolean).length); },
      () => undefined,
    );
    return () => { live = false; };
  }, [loaded, resolution]);

  const rows = state.refs.filter((r) => state.listed.includes(r.id));
  const left = remainingRefs(state);
  // What will be left out: clips and stems with no file yet, plus the skipped ones.
  const leftOut = (role: FileRef['role']) => state.refs.filter((r) => r.role === role && (state.skipped.has(r.id) || left.includes(r))).length;
  const leftClips = leftOut('media');
  const leftStems = leftOut('stem');
  const leftText = [leftClips ? plural(leftClips, 'clip') : '', leftStems ? plural(leftStems, 'stem') : ''].filter(Boolean).join(' and ');
  const ready = canOpen(state);

  const run = async (fn: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    setError(null);
    try { await fn(); } catch { setError('Something went wrong. Try again.'); } finally { setWorking(false); }
  };

  const applyFolder = async (files: File[]) => {
    const refs = remainingRefs(state);
    if (!refs.length) return;
    // Handles were already tried when the project opened; only match the picked files by name and size here.
    const res = await resolveFiles(refs, { handles: handleStore, read: noRead, candidates: files });
    setState((s) => mergeResolution(s, res));
    if (res.unresolved.length === refs.length && res.sizeMismatch.size === 0) setError('No matching files in that folder.');
  };

  const openAsTemplate = async (picked: Resolved) => {
    const ok = await completeOpen(loaded, { ...toResolution(state), audio: picked }, { template: true }, fileHandle, draft);
    if (ok) closeRelink(); else setError(`Couldn't open with "${picked.file.name}". Pick another track.`);
  };

  const pickedFor = async (t: Target, picked: Resolved) => {
    if (t.kind === 'template') await openAsTemplate(picked);
    else setState((s) => pickForRef(s, t.id, picked));
  };

  // Called straight from the click: resolveFiles (which may call requestPermission) is the first thing awaited.
  const allowAccess = () => run(async () => {
    const refs = remainingRefs(state);
    if (!refs.length) return;
    const res = await resolveFiles(refs, { handles: handleStore });
    setState((s) => mergeResolution(s, res));
    // Keep the button while some of the still-unresolved files have a stored handle.
    const still = res.unresolved;
    const hs = await Promise.all(still.map((r) => handleStore.get(r.name, r.size).catch(() => null)));
    setWithHandle(hs.filter(Boolean).length);
    if (res.unresolved.length === refs.length) setError('The browser did not allow access. Locate the files instead.');
  });

  const locate = () => run(async () => {
    const files = await pickFolderFiles();
    if (files === undefined) { folderInput.current?.click(); return; }
    if (files) await applyFolder(files);
  });

  const pickOne = (t: Target, role: FileRef['role']) => run(async () => {
    if (role === 'track' || role === 'stem') {
      const picked = await pickAudio();
      if (picked === undefined) { target.current = t; audioInput.current?.click(); return; }
      if (picked) await pickedFor(t, picked);
    } else {
      const picked = await pickMedia();
      if (picked === undefined) { target.current = t; mediaInput.current?.click(); return; }
      if (!picked) return;
      const file = picked.files[0];
      if (!file) { setError('No file was chosen.'); return; }
      await pickedFor(t, { file, handle: picked.handles[0] });
    }
  });

  const fromInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const t = target.current;
    target.current = null;
    if (file && t) void run(() => pickedFor(t, { file }));
  };

  const open = () => run(async () => {
    const ok = await completeOpen(loaded, toResolution(state), { template: false }, fileHandle, draft);
    if (ok) closeRelink(); else setError("Couldn't open the project with these files.");
  });

  // Escape and the Tab trap listen on the document, so they keep working when the focused button unmounts
  // or becomes disabled (focus then sits on body, outside the dialog).
  const workingRef = useRef(working);
  workingRef.current = working;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = dialog.current;
      if (!box) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!workingRef.current) closeRelink();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(box.querySelectorAll<HTMLElement>('button:not(:disabled)'));
      const active = document.activeElement;
      if (!items.length) { e.preventDefault(); box.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!box.contains(active) || active === box) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  // After any render that left focus outside the dialog (a Skip or Pick button that unmounted, a button that
  // became disabled while working), bring it back: the first enabled button, else the dialog itself.
  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    const active = document.activeElement;
    if (active && active !== box && box.contains(active)) return;
    const first = box.querySelector<HTMLElement>('button:not(:disabled)');
    if (first) first.focus();
    else if (active !== box) box.focus();
  });

  return (
    <div className="relink-scrim">
      <div className="relink" role="dialog" aria-modal="true" aria-labelledby="relink-title" aria-describedby="relink-desc" ref={dialog} tabIndex={-1}>
        <div className="relink-head">
          <h2 id="relink-title">Relink files</h2>
          <span className="relink-count">{left.length ? `${left.length} missing` : 'All found'}</span>
        </div>
        <p id="relink-desc" className="relink-desc">
          {`"${loaded.name}" refers to files that could not be found. Locate the folder that holds them, or pick each file.`}
        </p>
        <div className="relink-tools">
          <button className="btn" disabled={working || left.length === 0} onClick={() => { void locate(); }}>{'Locate folder\u2026'}</button>
          {withHandle > 0 && left.length > 0 && (
            <button className="btn ghost" disabled={working} onClick={() => { void allowAccess(); }}>Allow access</button>
          )}
        </div>
        <ul className="relink-list">
          {rows.map((r) => {
            const st = rowStatus(state, r.id);
            const mm = state.mismatch.get(r.id);
            return (
              <li key={r.id} className="relink-row">
                <div className="relink-file">
                  <span className="relink-name" title={r.name}>{r.name}</span>
                  <span className="relink-meta">{roleLabel(r)}{' \u00b7 '}{formatSize(r.size)}</span>
                </div>
                <span className="relink-status"><i className={`tstatus ${st === 'found' ? 'ok' : st === 'mismatch' ? 'low' : st === 'missing' ? 'miss' : ''}`} />
                  {st === 'found' ? 'Found' : st === 'mismatch' ? 'Size differs' : st === 'skipped' ? 'Skipped' : 'Missing'}
                </span>
                <div className="relink-actions">
                  <button className="btn ghost" disabled={working} aria-label={`Pick file for ${r.name}`} onClick={() => { void pickOne({ kind: 'ref', id: r.id }, r.role); }}>{'Pick file\u2026'}</button>
                  {r.role !== 'track' && st !== 'skipped' && st !== 'found' && (
                    <button className="btn ghost" disabled={working} aria-label={`Skip ${r.name}`} onClick={() => setState((s) => skipRef(s, r.id))}>Skip</button>
                  )}
                  {r.role === 'track' && (
                    <button className="btn ghost" disabled={working} onClick={() => { void pickOne({ kind: 'template' }, 'track'); }}>Use a different track</button>
                  )}
                </div>
                {mm && (
                  <div className="relink-confirm">
                    <span>{`Found "${mm.file.name}" but the size differs (${mm.file.size.toLocaleString()} bytes, not ${r.size.toLocaleString()}): use it?`}</span>
                    <button className="btn" disabled={working} onClick={() => setState((s) => confirmMismatch(s, r.id))}>Use it</button>
                    <button className="btn ghost" disabled={working} onClick={() => setState((s) => rejectMismatch(s, r.id))}>No</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p className="relink-error" role="alert">{error}</p>}
        <p className="relink-hint">
          {ready
            ? (leftText ? `${leftText} will be left out.` : 'Everything is linked.')
            : 'The track is missing: locate it, or use a different track to keep the look and start fresh on a new song.'}
        </p>
        <div className="relink-foot">
          <button className="btn ghost" disabled={working} onClick={closeRelink}>Cancel</button>
          <button className="btn" disabled={working || !ready} onClick={() => { void open(); }}>Open project</button>
        </div>
        <input ref={audioInput} type="file" accept="audio/*" hidden onChange={fromInput} />
        <input ref={mediaInput} type="file" accept="image/*,video/*" hidden onChange={fromInput} />
        <input
          ref={(el) => { folderInput.current = el; if (el) el.setAttribute('webkitdirectory', ''); }}
          type="file" multiple hidden
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) void run(() => applyFolder(files)); }}
        />
      </div>
    </div>
  );
}
