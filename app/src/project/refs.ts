import { defaultProject } from '../model/types';
import type { Project } from '../model/types';
import type { FileRef } from './schema';

export interface MatchResult { matched: Map<string, File>; sizeMismatch: Map<string, File>; missing: FileRef[] }

export function matchFiles(refs: FileRef[], candidates: File[]): MatchResult {
  const matched = new Map<string, File>();
  const sizeMismatch = new Map<string, File>();
  const missing: FileRef[] = [];
  const used = new Set<number>();
  for (const ref of refs) {
    const name = ref.name.toLowerCase();
    let exact = -1;
    let near = -1;
    for (let i = 0; i < candidates.length; i++) {
      if (used.has(i) || candidates[i].name.toLowerCase() !== name) continue;
      if (candidates[i].size === ref.size) { exact = i; break; }
      if (near < 0) near = i;
    }
    if (exact >= 0) { used.add(exact); matched.set(ref.id, candidates[exact]); }
    else if (near >= 0) { used.add(near); sizeMismatch.set(ref.id, candidates[near]); }
    else missing.push(ref);
  }
  return { matched, sizeMismatch, missing };
}

export function applyTemplate(project: Project, newTitle: string): Project {
  return {
    ...project,
    tempo: null,
    clip: { ...project.clip, start: 0 },
    text: { ...project.text, title: newTitle, tempo: defaultProject.text.tempo, tempoAuto: true },
  };
}

export function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}
