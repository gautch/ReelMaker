import type { ComponentType } from 'react';
import type { TabId } from '../state/store';
import { AudioPanel } from './panels/AudioPanel';
import { BackgroundPanel } from './panels/BackgroundPanel';
import { DirectPanel } from './panels/DirectPanel';
import { ExportPanel } from './panels/ExportPanel';
import { LayoutPanel } from './panels/LayoutPanel';
import { LyricsPanel } from './panels/LyricsPanel';
import { MotionPanel } from './panels/MotionPanel';
import { TextStylePanel } from './panels/TextStylePanel';
import { StylePanel } from './panels/StylePanel';
import { TextPanel } from './panels/TextPanel';

export const TABS: { id: TabId; label: string; Panel: ComponentType }[] = [
  { id: 'audio', label: 'Audio', Panel: AudioPanel },
  { id: 'layout', label: 'Layout', Panel: LayoutPanel },
  { id: 'text', label: 'Text', Panel: TextPanel },
  { id: 'lyrics', label: 'Lyrics', Panel: LyricsPanel },
  { id: 'textstyle', label: 'Text style', Panel: TextStylePanel },
  { id: 'motion', label: 'Motion', Panel: MotionPanel },
  { id: 'background', label: 'Background', Panel: BackgroundPanel },
  { id: 'style', label: 'Style', Panel: StylePanel },
  { id: 'direct', label: 'Direct', Panel: DirectPanel },
  { id: 'export', label: 'Export', Panel: ExportPanel },
];
