import type { LayoutId, ProjectKind } from '../model/types';
import type { LayoutDef } from './types';
import { poster } from './poster';
import { headline } from './headline';
import { minimal } from './minimal';
import { vinyl } from './vinyl';
import { editorial } from './editorial';
import { specSheet } from './specSheet';
import { captionBox } from './captionBox';
import { plainCaption } from './plainCaption';
import { letterbox } from './letterbox';
import { lyricsPlain, lyricsRule } from './lyricsLayouts';
import { waveformCard } from './waveformCard';

export const layouts: LayoutDef[] = [poster, headline, minimal, vinyl, editorial, specSheet, captionBox, plainCaption, letterbox, waveformCard];

export const lyricsLayouts: LayoutDef[] = [lyricsPlain, lyricsRule];

export const layoutsFor = (kind: ProjectKind): LayoutDef[] => (kind === 'lyrics' ? lyricsLayouts : layouts);

export function getLayout(id: LayoutId): LayoutDef {
  return layouts.find((l) => l.id === id) ?? lyricsLayouts.find((l) => l.id === id) ?? specSheet;
}
