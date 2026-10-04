import { useEffect } from 'react';
import { transport } from '../audio/transport';
import { clipDuration } from '../model/clip';
import { useStore } from '../state/store';

export function useTransportSync() {
  const clip = useStore((s) => s.project.clip);
  const audio = useStore((s) => s.audio);
  useEffect(() => {
    if (!audio) return;
    const dur = clipDuration(clip.length, audio.duration);
    const start = clip.length === 'full' ? 0 : clip.start;
    transport.setRange(start, start + dur);
  }, [clip, audio]);
}
