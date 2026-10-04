import './controls.css';

export function SegBar({ value, segments = 20, label }: { value: number; segments?: number; label?: string }) {
  const on = Math.round(Math.min(1, Math.max(0, value)) * segments);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="seg-bar">
      {Array.from({ length: segments }, (_, i) => <i key={i} className={i < on ? 'on' : ''} />)}
    </div>
  );
}
