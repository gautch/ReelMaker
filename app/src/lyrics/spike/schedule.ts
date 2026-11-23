// Synthetic content for the export spike: eight lyric lines and an intensity that ramps 0 -> 1 -> 0.
export const LINES = ['HOLD ON', 'FEEL IT', 'NO FEAR', 'GO LOUD', 'STAY GOLD', 'ONE MORE', 'LET GO', 'THE END'];

export type IntensityMode = 'ramp' | 0 | 1;

// Eight lines across the clip; the line changes on whole seconds so it can be checked against the audio click.
export function lineAt(t: number, durationSec: number): string {
  const lineSec = Math.max(1, Math.round(durationSec / LINES.length));
  return LINES[Math.min(LINES.length - 1, Math.floor(t / lineSec))];
}

export function intensityAt(t: number, mode: IntensityMode): number {
  if (mode !== 'ramp') return mode;
  const p = (t % 10) / 10;
  return 1 - Math.abs(2 * p - 1);
}
