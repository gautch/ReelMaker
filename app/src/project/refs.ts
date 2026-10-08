import { defaultProject } from '../model/types';
import type { Project } from '../model/types';
import type { FileRef } from './schema';

export interface MatchResult { matched: Map<string, File>; sizeMismatch: Map<string, File>; missing: FileRef[] }

const norm = (n: string): string => n.normalize('NFC').toLowerCase();

export function matchFiles(refs: FileRef[], candidates: File[]): MatchResult {
  const matched = new Map<string, File>();
  const sizeMismatch = new Map<string, File>();
  const names = candidates.map((c) => norm(c.name));
  const used = new Set<number>();
  const pending: FileRef[] = [];
  for (const ref of refs) {
    const name = norm(ref.name);
    let hit = -1;
    for (let i = 0; i < candidates.length; i++) {
      if (!used.has(i) && names[i] === name && candidates[i].size === ref.size) { hit = i; break; }
    }
    if (hit >= 0) { used.add(hit); matched.set(ref.id, candidates[hit]); }
    else pending.push(ref);
  }
  const missing: FileRef[] = [];
  for (const ref of pending) {
    const name = norm(ref.name);
    let hit = -1;
    for (let i = 0; i < candidates.length; i++) {
      if (!used.has(i) && names[i] === name) { hit = i; break; }
    }
    if (hit >= 0) { used.add(hit); sizeMismatch.set(ref.id, candidates[hit]); }
    else missing.push(ref);
  }
  return { matched, sizeMismatch, missing };
}

export function applyTemplate(project: Project, newTitle: string): Project {
  return {
    ...project,
    tempo: null,
    markers: [], // the old song's markers would fire at meaningless times on a new track
    clip: { ...project.clip, start: 0 },
    text: { ...project.text, title: newTitle, tempo: defaultProject.text.tempo, tempoAuto: true },
  };
}

export function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}
