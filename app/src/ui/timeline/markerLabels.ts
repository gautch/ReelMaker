import type { PointAction, RangeState } from '../../model/markers';

export type MarkerTypeId = PointAction | 'section' | 'range';

export const MARKER_TYPES: { id: MarkerTypeId; label: string }[] = [
  { id: 'flash', label: 'Flash' }, { id: 'cut', label: 'Cut' }, { id: 'punch', label: 'Punch' }, { id: 'next-line', label: 'Next line' },
  { id: 'blank', label: 'Blank' }, { id: 'section', label: 'Section' }, { id: 'range', label: 'Range' },
];
export const POINT_LABEL: Record<PointAction, string> = { flash: 'Flash', cut: 'Cut', punch: 'Punch', 'next-line': 'Next line', blank: 'Blank' };
export const RANGE_LABEL: Record<RangeState, string> = {
  breakdown: 'Breakdown', drop: 'Drop', blackout: 'Blackout', freeze: 'Freeze', spotlight: 'Spotlight',
  'fade-to-black': 'Fade to black', 'fade-from-black': 'Fade from black', 'fade-to-white': 'Fade to white', 'fade-from-white': 'Fade from white',
};
/** Existing tokens only: one colour per point action. */
export const POINT_COLOR: Record<PointAction, string> = {
  flash: '--color-gold', cut: '--viz-marker-point', punch: '--color-black', 'next-line': '--color-info', blank: '--color-grey-400',
};
export const typeLabel = (id: MarkerTypeId): string => MARKER_TYPES.find((t) => t.id === id)?.label ?? id;
