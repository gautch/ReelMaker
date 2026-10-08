import { useStore } from '../../state/store';
import { drawMarkerLane } from './drawMarkers';
import { LaneCanvas } from './LaneCanvas';
import { MARKER_LANE_H } from './markerLane';
import type { Viewport } from './viewport';

interface Props { width: number; vp: Viewport; clipStart: number; clipEnd: number; duration: number }

export function MarkersLane({ width, vp, clipStart, clipEnd, duration }: Props) {
  const markers = useStore((s) => s.project.markers);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const args = { markers, vp, duration, clipStart, clipEnd, selected: null, analysis, tempo };
  return (
    <>
      <div className="tl-lab">MARKERS</div>
      <div className="tl-lane tl-lane-markers">
        <LaneCanvas width={width} height={MARKER_LANE_H} draw={(c, w, h) => drawMarkerLane(c, w, h, args)} deps={[markers, vp, duration, clipStart, clipEnd, analysis, tempo]} />
      </div>
    </>
  );
}
