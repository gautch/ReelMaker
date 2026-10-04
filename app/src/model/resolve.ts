import type { Dials, Focus, Project, Ratio } from './types';

export function resolveDials(project: Project, ratio: Ratio): Dials & { focus: Focus } {
  const o = project.overrides[ratio] ?? {};
  return {
    darken: o.darken ?? project.dials.darken,
    textScale: o.textScale ?? project.dials.textScale,
    position: o.position ?? project.dials.position,
    focus: o.focus ?? project.background.focus,
  };
}
