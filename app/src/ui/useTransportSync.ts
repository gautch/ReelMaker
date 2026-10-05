import { useEffect } from 'react';
import { transport } from '../audio/transport';
import { clipWindow } from '../model/clip';
import { useStore } from '../state/store';

export function useTransportSync() {
  const clip = useStore((s) => s.project.clip);
  const tempo = useStore((s) => s.project.tempo);
  const audio = useStore((s) => s.audio);
  useEffect(() => {
    if (!audio) return;
    const w = clipWindow({ clip, tempo }, audio.duration);
    transport.setRange(w.start, w.start + w.duration);
  }, [clip, tempo, audio]);
}
