import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';
import { Shell } from './ui/Shell';

export function App() {
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  return <Shell center={null} timeline={null} />;
}
