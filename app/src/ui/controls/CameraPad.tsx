import { useRef } from 'react';
import './controls.css';
import { clampCamera, CAMERA_MAX, type CameraAngle } from '../../lyrics/camera';
import { cubeTransform, dragCamera, keyCamera, typedAngle } from './cameraPadMath';

interface Props { value: CameraAngle; onDragStart: () => void; onDrag: (c: CameraAngle) => void; onKey: (c: CameraAngle) => void; onEdit: (c: CameraAngle) => void }

const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
const FIELDS: { axis: 'x' | 'y'; label: string }[] = [{ axis: 'x', label: 'X (up / down)' }, { axis: 'y', label: 'Y (left / right)' }];

export function CameraPad({ value, onDragStart, onDrag, onKey, onEdit }: Props) {
  const from = useRef<{ x: number; y: number; angle: CameraAngle } | null>(null);
  const commit = (axis: 'x' | 'y', input: HTMLInputElement) => {
    const typed = typedAngle(input.value);
    const next = typed === null ? value : clampCamera({ ...value, [axis]: typed });
    input.value = String(next[axis]); // also after a value past the limit, which would not remount the field
    if (next[axis] !== value[axis]) onEdit(next);
  };
  return (
    <div>
      <div className="campad-box">
        <div
          className="campad" role="application" tabIndex={0}
          aria-label={`Camera angle: up and down ${value.x} degrees, left and right ${value.y} degrees. Arrow keys turn it.`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, angle: value }; onDragStart(); }}
          onPointerMove={(e) => {
            const s = from.current;
            if (s && e.currentTarget.hasPointerCapture(e.pointerId)) onDrag(dragCamera(s.angle, e.clientX - s.x, e.clientY - s.y, e.currentTarget.clientWidth));
          }}
          onLostPointerCapture={() => { from.current = null; }}
          onKeyDown={(e) => {
            const next = keyCamera(value, e.key);
            if (next) { e.preventDefault(); onKey(next); }
          }}
        >
          <div className="cube" style={{ transform: cubeTransform(value) }}>
            {FACES.map((f) => <i key={f} className={`cube-${f}`} />)}
          </div>
        </div>
        <button className="campad-reset" aria-label="Centre the camera" title="Centre the camera" disabled={!value.x && !value.y} onClick={() => onEdit({ x: 0, y: 0 })}>↺</button>
      </div>
      {FIELDS.map((f) => (
        <label className="campad-field" key={f.axis}>
          <span>{f.label}</span>
          <input
            key={value[f.axis]} type="number" min={-CAMERA_MAX} max={CAMERA_MAX} step={1} defaultValue={value[f.axis]}
            onBlur={(e) => commit(f.axis, e.currentTarget)}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(f.axis, e.currentTarget); }}
          />
          <span aria-hidden="true">°</span>
        </label>
      ))}
    </div>
  );
}
