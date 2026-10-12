export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`;
  // Round first, then pick the unit, so 1048575 B reads 1.0 MB and not 1024.0 KB.
  const kb = (n / 1024).toFixed(1);
  if (Number(kb) < 1024) return `${kb} KB`;
  const mb = (n / 1024 / 1024).toFixed(1);
  if (Number(mb) < 1024) return `${mb} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** m:ss, or h:mm:ss from one hour up. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const ss = String(r).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function count(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatExportProgress(p: { ratio: string; shapeIndex?: number; shapeCount?: number; frame: number; total: number; elapsedSec: number; remainingSec: number | null; bytes: number | null }): string {
  const parts = [p.ratio];
  if (p.shapeCount !== undefined && p.shapeCount > 1) parts.push(`shape ${(p.shapeIndex ?? 0) + 1} of ${p.shapeCount}`);
  parts.push(`frame ${count(p.frame)} / ${count(p.total)}`);
  if (p.bytes) parts.push(formatBytes(p.bytes));
  parts.push(`elapsed ${clock(p.elapsedSec)}`);
  if (p.remainingSec !== null) parts.push(`about ${clock(p.remainingSec)} left`);
  return parts.join(' \u00b7 ');
}

export function formatExportDone(p: { names: string[]; clipSec: number; elapsedSec: number; shapes: number }): string {
  const each = p.shapes > 1 ? ' each' : '';
  return `Exported ${p.names.join(', ')} to the folder you chose. Video length ${clock(p.clipSec)}${each}, rendered in ${clock(p.elapsedSec)}.`;
}

/** The cancel notice: the file in progress is never kept, but shapes that had already finished stay in the folder. */
export function formatExportCancelled(finished: readonly string[]): string {
  if (finished.length === 0) return 'Export cancelled. No file was kept.';
  const verb = finished.length === 1 ? 'was finished and stays' : 'were finished and stay';
  return `Export cancelled. The shape in progress was not kept; ${finished.join(', ')} ${verb} in the folder.`;
}

/** The finished notice with the fast video decode line, when the export had video clips. */
export function withDecodeReport(text: string, line: string | null): string {
  return line ? `${text} ${line}` : text;
}
