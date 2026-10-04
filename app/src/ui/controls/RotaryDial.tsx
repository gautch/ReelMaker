import { useRef } from 'react';
import './controls.css';
import { dialAngle, fraction, valueFromDrag } from './sliderMath';

interface Props { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }

export function RotaryDial({ label, value, min, max, step, onChange, format }: Props) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const angle = dialAngle(fraction(value, min, max));
  return (
    <div className="dial">
      <div
        className="dial-face" role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: value }; }}
        onPointerMove={(e) => { if (drag.current) onChange(valueFromDrag(drag.current.v, e.clientY - drag.current.y, min, max, step)); }}
        onPointerUp={() => { drag.current = null; }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -step : 0;
          if (d) { e.preventDefault(); onChange(Math.min(max, Math.max(min, Number((value + d).toFixed(6))))); }
        }}
      >
        {Array.from({ length: 11 }, (_, i) => <span key={i} className="dial-tick" style={{ transform: `rotate(${-135 + i * 27}deg)` }} />)}
        <div className="dial-needle" style={{ transform: `rotate(${angle}deg)` }} />
        <div className="dial-hub" />
      </div>
      {label}<br /><span className="readout">{format ? format(value) : String(value)}</span>
    </div>
  );
}
