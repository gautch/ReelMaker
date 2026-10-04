import { useRef } from 'react';
import './controls.css';
import { fraction, valueFromPointer } from './sliderMath';

interface Props { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }

export function RailSlider({ label, value, min, max, step, onChange, format }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const f = fraction(value, min, max) * 100;
  const set = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    onChange(valueFromPointer(clientX, r.left, r.width, min, max, step));
  };
  return (
    <div className="ctl-row">
      <span>{label}</span>
      <div
        ref={ref} className="rail" role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
          if (d) { e.preventDefault(); onChange(Math.min(max, Math.max(min, Number((value + d).toFixed(6))))); }
        }}
      >
        <div className="rail-fill" style={{ width: `${f}%` }} />
        <div className="rail-thumb" style={{ left: `${f}%` }} />
      </div>
      <span className="readout">{format ? format(value) : String(value)}</span>
    </div>
  );
}
