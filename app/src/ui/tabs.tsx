import type { ComponentType } from 'react';
import type { TabId } from '../state/store';
import { AudioPanel } from './panels/AudioPanel';
import { DirectPanel } from './panels/DirectPanel';

export const TABS: { id: TabId; label: string; Panel: ComponentType }[] = [
  { id: 'audio', label: 'Audio', Panel: AudioPanel },
  { id: 'direct', label: 'Direct', Panel: DirectPanel },
];
