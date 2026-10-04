import { useState } from 'react';
import { RailSlider } from './RailSlider';
import { SegBar } from './SegBar';
import { RotaryDial } from './RotaryDial';

export function ControlsGallery() {
  const [a, setA] = useState(55);
  const [d, setD] = useState(0.6);
  return (
    <div className="gallery">
      <RailSlider label="Darken" value={a} min={0} max={100} step={1} onChange={setA} />
      <SegBar value={a / 100} label="Meter" />
      <div style={{ display: 'flex', gap: 16 }}>
        <RotaryDial label="Amount" value={d} min={0} max={1} step={0.01} onChange={setD} format={(v) => v.toFixed(2)} />
      </div>
    </div>
  );
}
