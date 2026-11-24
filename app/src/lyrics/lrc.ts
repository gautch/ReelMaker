import { MAX_HOLD, ROUND_TRIP_EPS, estimateWords, newLineId, type LyricLine, type LyricWord } from '../model/lyrics';

const TIME = String.raw`(\d+):(\d{1,2})(?:\.(\d{1,3}))?`;
const LINE_RE = new RegExp(String.raw`^((?:\[${TIME}\]\s*)+)(.*)$`);
const STAMP_RE = new RegExp(String.raw`\[${TIME}\]`, 'g');
const WORD_RE = new RegExp(String.raw`<${TIME}>`, 'g');
const META_RE = /^\[([A-Za-z]+):(.*)\]$/;

/** Seconds from the parts of a stamp, or null when the seconds field is 60 or more. */
function seconds(m: string, s: string, f?: string): number | null {
  if (Number(s) >= 60) return null;
  return Number(m) * 60 + Number(s) + (f ? Number(`0.${f}`) : 0);
}

interface Entry { t: number; text: string; words?: LyricWord[]; order: number }

/** Reads standard and enhanced LRC. Never throws: lines it cannot read become warnings. */
export function parseLrc(input: string): { lines: LyricLine[]; warnings: string[] } {
  const warnings: string[] = [];
  const entries: Entry[] = [];
  let offset = 0;
  input.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    if (!line) return;
    const body = LINE_RE.exec(line);
    if (!body) {
      const meta = META_RE.exec(line);
      if (meta) { if (meta[1].toLowerCase() === 'offset' && Number.isFinite(Number(meta[2]))) offset = Number(meta[2]) / 1000; }
      else warnings.push(`Line ${n + 1} ignored: ${line.slice(0, 40)}`);
      return;
    }
    const times = [...body[1].matchAll(STAMP_RE)].map((m) => seconds(m[1], m[2], m[3]));
    if (times.some((t) => t === null)) { warnings.push(`Line ${n + 1} ignored: bad time`); return; }
    const text = body[5];
    const tagged = [...text.matchAll(WORD_RE)]; // word stamps in the text
    const plain = text.replace(WORD_RE, '').replace(/\s+/g, ' ').trim();
    let words: LyricWord[] | undefined;
    if (tagged.length && times.length === 1 && plain) {
      words = [];
      tagged.forEach((m, k) => {
        const seg = text.slice(m.index! + m[0].length, tagged[k + 1]?.index ?? text.length).trim();
        const t = seconds(m[1], m[2], m[3]);
        if (seg && t !== null) words!.push({ start: t, end: t, text: seg, source: 'enhanced' });
      });
    }
    for (const t of times as number[]) entries.push({ t: Math.max(0, t - offset), text: plain, words, order: entries.length });
  });
  entries.sort((a, b) => a.t - b.t || a.order - b.order);
  // Lines sharing a timestamp (an original and its translation) become one line, so none overlaps or hides another.
  for (let k = entries.length - 1; k > 0; k--) {
    const a = entries[k - 1], b = entries[k];
    if (a.t === b.t && a.text && b.text) { entries.splice(k - 1, 2, { t: a.t, text: `${a.text} / ${b.text}`, order: a.order }); }
  }
  const lines: LyricLine[] = [];
  entries.forEach((e, i) => {
    if (!e.text) return;
    const next = entries.slice(i + 1).find((x) => x.t > e.t);
    const end = Math.min(next ? next.t : Infinity, e.t + MAX_HOLD);
    const line: LyricLine = { id: newLineId(), start: e.t, end, text: e.text };
    if (e.words?.length) {
      const shift = -offset; // word stamps move with the line
      line.words = e.words.map((w, k, all) => ({ ...w, start: w.start + shift, end: k < all.length - 1 ? all[k + 1].start + shift : end }));
    } else {
      line.words = estimateWords(e.text, e.t, end);
    }
    lines.push(line);
  });
  return { lines, warnings };
}

function stamp(t: number, open = '[', close = ']'): string {
  const cs = Math.max(0, Math.round(t * 100));
  const m = Math.floor(cs / 6000), s = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${open}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}${close}`;
}

/** Standard LRC, with word stamps for lines that have any word that was not estimated, and a blank stamp wherever a line ends before the next starts. */
export function writeLrc(lines: readonly LyricLine[]): string {
  const out: string[] = [];
  lines.forEach((l, i) => {
    const enhanced = l.words?.some((w) => w.source !== 'estimated');
    const text = enhanced ? l.words!.map((w) => `${stamp(w.start, '<', '>')}${w.text}`).join(' ') : l.text;
    out.push(`${stamp(l.start)}${text}`);
    const next = lines[i + 1];
    if (!next || l.end < next.start - ROUND_TRIP_EPS) out.push(stamp(l.end));
  });
  return out.join('\n');
}
