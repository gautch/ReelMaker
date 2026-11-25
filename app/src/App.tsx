import { useEffect } from 'react';
import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';
import { LyricsGallery } from './dev/LyricsGallery';
import { LyricsMotion } from './dev/LyricsMotion';
import { Shell } from './ui/Shell';
import { Preview } from './ui/preview/Preview';
import { PreviewBar } from './ui/preview/PreviewBar';
import { TransportBar } from './ui/preview/TransportBar';
import { Timeline } from './ui/timeline/Timeline';
import { useTransportSync } from './ui/useTransportSync';
import { useHistoryShortcuts } from './ui/useHistoryShortcuts';
import { useHelpShortcut } from './ui/useHelpShortcut';
import { askPersistentStorage, startSessionDraft } from './ui/projectActions';

export function App() {
  useTransportSync();
  useHistoryShortcuts();
  useHelpShortcut();
  useEffect(() => {
    askPersistentStorage();
    return startSessionDraft();
  }, []);
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  if (location.hash === '#lyrics-looks') return <LyricsGallery />;
  if (location.hash === '#lyrics-motion') return <LyricsMotion />;
  return <Shell center={<><PreviewBar /><Preview /><TransportBar /></>} timeline={<Timeline />} />;
}
