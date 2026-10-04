import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';

export function App() {
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  return <div style={{ padding: 'var(--space-6)' }}>Reel Maker</div>;
}
