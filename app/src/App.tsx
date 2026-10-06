import { useEffect } from 'react';
import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';
import { Shell } from './ui/Shell';
import { Preview } from './ui/preview/Preview';
import { PreviewBar } from './ui/preview/PreviewBar';
import { TransportBar } from './ui/preview/TransportBar';
import { Timeline } from './ui/timeline/Timeline';
import { useTransportSync } from './ui/useTransportSync';
import { askPersistentStorage, watchSessionDraft } from './ui/projectActions';

export function App() {
  useTransportSync();
  useEffect(() => {
    askPersistentStorage();
    return watchSessionDraft();
  }, []);
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  return <Shell center={<><PreviewBar /><Preview /><TransportBar /></>} timeline={<Timeline />} />;
}
