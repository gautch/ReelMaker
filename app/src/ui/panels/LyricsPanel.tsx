import { useRef, useState } from 'react';
import './panels.css';
import { transport } from '../../audio/transport';
import { parseLrc, writeLrc } from '../../lyrics/lrc';
import { retimeLine, type LyricLine, type TitlePlacement } from '../../model/lyrics';
import { openLrcFile, saveLrcFile } from '../../project/files';
import { useStore } from '../../state/store';
import {
  addLyricLine, deleteLyricLine, editLyricText, formatClock, importLines, mergeLyricLine, runLyricsEdit, setPlacement, splitIndexFor, splitLyricLine, startTimeCommit, toggleGlint,
} from './lyricsActions';

const PLACEMENTS: { id: TitlePlacement; label: string }[] = [
  { id: 'bottom-left', label: 'Bottom left' }, { id: 'bottom-centre', label: 'Bottom centre' }, { id: 'top', label: 'Top' }, { id: 'none', label: 'None' },
];

/** Enter commits, Escape drops the draft; both blur the field. The ref is set before the blur because blur commits synchronously. */
const endKeys = (cancelled: { current: boolean }) => (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
  else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); }
};

function Row({ id }: { id: string }) {
  const line = useStore((s) => s.project.lyrics.lines.find((l) => l.id === id));
  const isLast = useStore((s) => s.project.lyrics.lines[s.project.lyrics.lines.length - 1]?.id === id);
  const [text, setText] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  if (!line) return null;
  const commitText = () => {
    const dropped = cancelled.current;
    cancelled.current = false;
    if (!dropped && text !== null && text !== line.text) runLyricsEdit((p) => editLyricText(p, id, text), 'Edited lyric');
    setText(null);
  };
  const commitTime = () => {
    const dropped = cancelled.current;
    cancelled.current = false;
    const t = dropped || time === null ? null : startTimeCommit(time, line.start);
    if (t !== null) runLyricsEdit((p) => ({ ...p, lyrics: { ...p.lyrics, lines: retimeLine(p.lyrics.lines, id, { start: t }, 'edge') } }), 'Retimed lyric');
    setTime(null);
  };
  const doSplit = () => {
    const current = useStore.getState().project.lyrics.lines.find((l) => l.id === id);
    const at = current ? splitIndexFor(current.text, field.current?.selectionStart ?? null) : null;
    if (at === null) { useStore.getState().setNotice('This line has nothing to split: click in the text where it should break.', 'warning'); return; }
    runLyricsEdit((p) => splitLyricLine(p, id, at), 'Split lyric');
  };
  return (
    <div className="lyric-row" style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
      <input type="text" aria-label="Start time" value={time ?? formatClock(line.start)} onFocus={() => setTime(formatClock(line.start))}
        onChange={(e) => setTime(e.target.value)} onBlur={commitTime} onKeyDown={endKeys(cancelled)} />
      <input ref={field} type="text" aria-label="Lyric text" value={text ?? line.text} onFocus={() => setText(line.text)}
        onChange={(e) => setText(e.target.value)} onBlur={commitText} onKeyDown={endKeys(cancelled)} />
      <span />
      <span className="chips">
        <button className="chip" onClick={doSplit}>Split</button>
        <button className="chip" disabled={isLast} onClick={() => runLyricsEdit((p) => mergeLyricLine(p, id), 'Merged lyrics')}>Merge</button>
        <button className="chip" onClick={() => runLyricsEdit((p) => deleteLyricLine(p, id), 'Deleted lyric')}>Delete</button>
        <button className="chip" aria-pressed={!!line.glint} onClick={() => runLyricsEdit((p) => toggleGlint(p, id), 'Changed glint')}>{'\u2726 Glint'}</button>
      </span>
    </div>
  );
}

export function LyricsPanel() {
  const lines = useStore((s) => s.project.lyrics.lines);
  const placement = useStore((s) => s.project.lyrics.titlePlacement);
  const setNotice = useStore((s) => s.setNotice);
  const stem = useStore((s) => s.projectName || s.project.text.title || 'lyrics');
  const [confirming, setConfirming] = useState<LyricLine[] | null>(null);

  const apply = (l: LyricLine[]) => { runLyricsEdit((p) => importLines(p, l), 'Imported lyrics'); setConfirming(null); };
  const doImport = async () => {
    const f = await openLrcFile();
    if (!f) return;
    const r = parseLrc(f.text);
    if (r.warnings.length) setNotice(`${r.warnings.length} line${r.warnings.length === 1 ? '' : 's'} in the LRC could not be read and were skipped.`, 'warning');
    if (!r.lines.length) { setNotice('No lyric lines were found in that file.', 'warning'); return; }
    if (lines.length) setConfirming(r.lines); else apply(r.lines);
  };

  return (
    <div>
      <div className="group">
        <h4>Lyrics file</h4>
        {confirming ? (
          <div role="group" aria-label="Replace the lyrics">
            <p className="kv">Replace the {lines.length} lines you have with {confirming.length} from the file?</p>
            <div className="chips">
              <button className="chip" onClick={() => apply(confirming)}>Replace</button>
              <button className="chip" onClick={() => setConfirming(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <div className="chips">
            <button className="chip" onClick={() => { void doImport(); }}>Import LRC</button>
            <button className="chip" disabled={!lines.length} onClick={() => { void saveLrcFile(stem, writeLrc(lines)); }}>Export LRC</button>
          </div>
        )}
      </div>
      <div className="group">
        <h4>Title and artist</h4>
        <div className="chips">
          {PLACEMENTS.map((o) => <button key={o.id} className="chip" aria-pressed={placement === o.id} onClick={() => runLyricsEdit((p) => setPlacement(p, o.id), 'Moved title and artist')}>{o.label}</button>)}
        </div>
      </div>
      <div className="group">
        <h4>Lines ({lines.length})</h4>
        {lines.length === 0 && <p className="kv">No lines yet. Import an LRC file, or add a line at the playhead.</p>}
        {lines.map((l) => <Row key={l.id} id={l.id} />)}
        <div className="chips">
          <button className="chip" onClick={() => runLyricsEdit((p) => addLyricLine(p, transport.time()), 'Added lyric')}>Add line at playhead</button>
        </div>
      </div>
    </div>
  );
}
