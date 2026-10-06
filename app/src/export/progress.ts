export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function count(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatExportProgress(p: { ratio: string; frame: number; total: number; elapsedSec: number; remainingSec: number | null; bytes: number | null }): string {
  const parts = [p.ratio, `frame ${count(p.frame)} / ${count(p.total)}`];
  if (p.bytes) parts.push(formatBytes(p.bytes));
  parts.push(`elapsed ${clock(p.elapsedSec)}`);
  if (p.remainingSec !== null) parts.push(`about ${clock(p.remainingSec)} left`);
  return parts.join(' \u00b7 ');
}
