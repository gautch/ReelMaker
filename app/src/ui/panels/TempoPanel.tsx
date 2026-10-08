import { useEffect, useState } from 'react';
import './panels.css';
import { runAnalysis } from '../../analysis/controller';
import { doubleTempo, formatBpm, formatSignedSeconds, halveTempo, nudgeOffset, parseBpm, setBpm, signedOffsetDelta } from '../../analysis/tempoMath';
import { useStore } from '../../state/store';
import { SegBar } from '../controls/SegBar';
import { confidenceState, overallProgress, showTempoSource, stageLabel } from './tempoView';

export function TempoPanel() {
  const audio = useStore((s) => s.audio);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const status = useStore((s) => s.analysisStatus);
  const userEdited = useStore((s) => s.tempoUserEdited);
  const withStems = useStore((s) => Boolean(s.stems.drums));
  const stemCount = useStore((s) => Object.keys(s.stems).length);
  const setTempo = useStore((s) => s.setTempo);
  const [bpmText, setBpmText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // A new track must not inherit an open confirmation or a half-typed BPM.
  useEffect(() => { setConfirming(false); setBpmText(''); setInvalid(false); }, [audio]);
  if (!audio) return null;

  const conf = analysis?.detected.confidence ?? null;
  const cs = confidenceState(conf, userEdited);
  const half = tempo ? halveTempo(tempo) : null;
  const dbl = tempo ? doubleTempo(tempo) : null;
  const delta = tempo && analysis ? signedOffsetDelta(tempo.offset, analysis.detected.offset, tempo.bpm) : 0;
  const running = status.state === 'running';

  const nudge = (e: React.MouseEvent, dir: 1 | -1) => {
    if (tempo) setTempo(nudgeOffset(tempo, dir * (e.shiftKey ? 0.001 : 0.01)), true);
  };
  const apply = () => {
    const v = parseBpm(bpmText);
    if (v === null) { setInvalid(true); return; }
    setInvalid(false);
    setTempo(setBpm(tempo, v), true);
    setBpmText('');
  };
  const reanalyze = () => {
    if (userEdited && !confirming) { setConfirming(true); return; }
    setConfirming(false);
    runAnalysis(audio, { replaceTempo: true });
  };

  return (
    <div>
      <div className="group">
        <h4>Tempo</h4>
        <div><span className="tempo-big">{tempo ? formatBpm(tempo.bpm) : '\u2014'}</span><span className="tempo-unit">BPM</span></div>
        <p className="kv">
          <i className={`tstatus ${cs}`} />
          {cs === 'user' ? 'SET BY YOU' : cs === 'none' ? (running ? 'ANALYZING' : 'NO DETECTION') : `CONFIDENCE ${Math.round((conf ?? 0) * 100)}%`}
          {cs === 'low' && ' \u00b7 CHECK THE TEMPO'}
        </p>
        {analysis && showTempoSource(userEdited, stemCount) && <p className="kv">{analysis.tempoSource === 'drums' ? 'from drums stem' : 'from the mix'}</p>}
        {conf !== null && <SegBar value={conf} label="Detection confidence" />}
        <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
          <button className="btn ghost" disabled={!half} onClick={() => half && setTempo(half, true)}>{half ? `Half (${formatBpm(half.bpm)})` : 'Half'}</button>
          <button className="btn ghost" disabled={!dbl} onClick={() => dbl && setTempo(dbl, true)}>{dbl ? `Double (${formatBpm(dbl.bpm)})` : 'Double'}</button>
        </div>
      </div>
      <div className="group">
        <h4>Set BPM</h4>
        <div className="chips">
          <input
            type="text" inputMode="decimal" className={invalid ? 'invalid' : ''} aria-invalid={invalid} aria-label="BPM"
            style={{ width: 96 }} value={bpmText} placeholder={tempo ? formatBpm(tempo.bpm) : '120'}
            onChange={(e) => { setBpmText(e.target.value); setInvalid(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
          />
          <button className="btn" onClick={apply}>Apply</button>
        </div>
        <p className="kv">{invalid ? 'Enter a number from 40 to 300.' : 'Overrides detection. The grid updates instantly.'}</p>
      </div>
      <div className="group">
        <h4>Grid offset</h4>
        <div className="chips" style={{ alignItems: 'center' }}>
          <button className="btn ghost" disabled={!tempo} onClick={(e) => nudge(e, -1)}>Earlier</button>
          <span className="readout" style={{ minWidth: 96, textAlign: 'center' }}>{formatSignedSeconds(delta)}</span>
          <button className="btn ghost" disabled={!tempo} onClick={(e) => nudge(e, 1)}>Later</button>
        </div>
        <p className="kv">Steps of 10 ms. Hold Shift for 1 ms.</p>
      </div>
      <div className="group">
        <h4>Analysis</h4>
        {status.state === 'running' && (
          <>
            <p className="kv" style={{ margin: '0 0 var(--space-2)' }}>{stageLabel(status.stage)} {Math.round(overallProgress(status.stage, status.fraction, withStems) * 100)}%</p>
            <SegBar value={overallProgress(status.stage, status.fraction, withStems)} label="Analysis progress" />
          </>
        )}
        {status.state === 'failed' && <p className="kv">Detection failed: {status.message}</p>}
        {status.state === 'done' && analysis && <p className="kv">Done in {(analysis.analysisMs / 1000).toFixed(1)} s.</p>}
        {confirming ? (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <span className="kv" style={{ margin: 0 }}>Replace your tempo with a fresh detection?</span>
            <button className="btn" disabled={running} onClick={reanalyze}>Replace</button>
            <button className="btn ghost" onClick={() => setConfirming(false)}>Keep</button>
          </div>
        ) : (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="btn ghost" disabled={running} onClick={reanalyze}>Re-analyze</button>
          </div>
        )}
      </div>
    </div>
  );
}
