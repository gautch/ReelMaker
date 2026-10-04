import { ControlsGallery } from './ui/controls/ControlsGallery';

export function App() {
  if (location.hash === '#controls') return <ControlsGallery />;
  return <div style={{ padding: 'var(--space-6)' }}>Reel Maker</div>;
}
