import type { StemId } from '../../../model/stems';
import type { Curve, DialId, Mapping, SignalSource } from '../../../model/types';
import { RailSlider } from '../../controls/RailSlider';
import { CURVES, sourceOptions, unloadedStemSource } from './labels';

type Patch = Partial<Omit<Mapping, 'id'>>;

interface Props {
  dial: DialId;
  label: string;
  base?: string;
  rows: Mapping[];
  stems: Partial<Record<StemId, unknown>>; // loaded stems: level sources are offered only for these
  onAdd: (source?: SignalSource) => void;
  onEdit: (id: string, patch: Patch) => void;
  onRemove: (id: string) => void;
  meterRef: (el: HTMLDivElement | null) => void;
}

const secs = (v: number) => `${v.toFixed(2)} s`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

function Row({ dial, m, index, stems, onAdd, onEdit, onRemove }: { dial: DialId; m: Mapping | null; index: number } & Pick<Props, 'stems' | 'onAdd' | 'onEdit' | 'onRemove'>) {
  const pickSource = (v: string) => {
    if (v === 'off') { if (m) onRemove(m.id); return; }
    if (m) onEdit(m.id, { source: v as SignalSource });
    else onAdd(v as SignalSource);
  };
  return (
    <div className="map-row">
      <div className="map-head">
        <label className="map-source">
          <span>Source</span>
          <select aria-label={`${dial} source ${index + 1}`} value={m ? m.source : 'off'} onChange={(e) => pickSource(e.target.value)}>
            <option value="off">Off</option>
            {sourceOptions(stems, m?.source).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        {m && <button className="btn ghost map-remove" aria-label="Remove source" onClick={() => onRemove(m.id)}>Remove</button>}
      </div>
      {m && unloadedStemSource(m.source, stems) && <p className="kv">no stem loaded</p>}
      {m && (
        <>
          <RailSlider label="Amount" value={m.amount} min={0} max={1} step={0.05} onChange={(v) => onEdit(m.id, { amount: v })} format={pct} />
          <RailSlider label="Release" value={m.release} min={0} max={1} step={0.01} onChange={(v) => onEdit(m.id, { release: v })} format={secs} />
          <details className="map-adv">
            <summary>Advanced</summary>
            <label className="map-source">
              <span>Curve</span>
              <select value={m.curve} onChange={(e) => onEdit(m.id, { curve: e.target.value as Curve })}>
                {CURVES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <RailSlider label="Attack" value={m.attack} min={0} max={1} step={0.01} onChange={(v) => onEdit(m.id, { attack: v })} format={secs} />
            <RailSlider label="Threshold" value={m.threshold} min={0} max={0.95} step={0.05} onChange={(v) => onEdit(m.id, { threshold: v })} format={(v) => v.toFixed(2)} />
            <div className="chips">
              <button className="chip" aria-pressed={m.invert} onClick={() => onEdit(m.id, { invert: !m.invert })}>Invert</button>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

export function DialCard({ dial, label, base, rows, stems, onAdd, onEdit, onRemove, meterRef }: Props) {
  return (
    <div className="group dial-card">
      <div className="dial-head">
        <h4>{label}</h4>
        {base && <span className="dial-base">{base}</span>}
        <div className="meter" aria-hidden="true"><div ref={meterRef} className="meter-fill" /></div>
      </div>
      {rows.length === 0
        ? <Row dial={dial} m={null} index={0} stems={stems} onAdd={onAdd} onEdit={onEdit} onRemove={onRemove} />
        : rows.map((m, i) => <Row key={m.id} dial={dial} m={m} index={i} stems={stems} onAdd={onAdd} onEdit={onEdit} onRemove={onRemove} />)}
      {rows.length > 0 && (
        <div className="chips" style={{ marginTop: 'var(--space-2)' }}>
          <button className="btn ghost" onClick={() => onAdd()}>+ Add source</button>
        </div>
      )}
    </div>
  );
}
