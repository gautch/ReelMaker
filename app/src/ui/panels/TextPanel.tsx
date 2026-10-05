import './panels.css';
import { typefaces } from '../../layouts/typefaces';
import type { TextFields } from '../../model/types';
import { useStore } from '../../state/store';

const FIELDS: { key: keyof Omit<TextFields, 'showTempo' | 'tempoAuto'>; label: string }[] = [
  { key: 'smallCaps', label: 'Small caps line' }, { key: 'title', label: 'Track title' }, { key: 'artist', label: 'Artist' },
  { key: 'tempo', label: 'Tempo' }, { key: 'key', label: 'Key' },
];

export function TextPanel() {
  const project = useStore((s) => s.project);
  const update = useStore((s) => s.updateProject);
  return (
    <div>
      <div className="group">
        <h4>Text</h4>
        {FIELDS.map((f) => (
          <label className="field" key={f.key}>{f.label}
            <input type="text" value={project.text[f.key]} onChange={(e) => update((p) => ({ ...p, text: { ...p.text, [f.key]: e.target.value, ...(f.key === 'tempo' ? { tempoAuto: false } : {}) } }))} />
          </label>
        ))}
        <div className="chips">
          <button className="chip" aria-pressed={project.text.showTempo} onClick={() => update((p) => ({ ...p, text: { ...p.text, showTempo: !p.text.showTempo } }))}>Show tempo and key</button>
        </div>
      </div>
      <div className="group">
        <h4>Alternate lines</h4>
        {[0, 1].map((i) => (
          <label className="field" key={i}>{`Alternate line ${i + 1}`}
            <input type="text" value={project.textAlternates[i] ?? ''} onChange={(e) => update((p) => {
              const next = [p.textAlternates[0] ?? '', p.textAlternates[1] ?? ''];
              next[i] = e.target.value;
              return { ...p, textAlternates: next };
            })} />
          </label>
        ))}
        <p className="kv">Used by Text swap on the Direct tab.</p>
      </div>
      <div className="group">
        <h4>Typeface</h4>
        <div className="chips">
          {typefaces.map((t) => <button key={t.id} className="chip" aria-pressed={project.typefaceId === t.id} onClick={() => update((p) => ({ ...p, typefaceId: t.id }))}>{t.label}</button>)}
        </div>
      </div>
    </div>
  );
}
