import type { Preset, Shine } from './blend';

/** The reflection line a layer draws: only the face (layer 0) has one. Pure, so the renderer's choice is testable in node. */
export const shineFor = (preset: Preset, layerIndex: number): Shine | null => (layerIndex === 0 ? preset.shine ?? null : null);
