import type { History } from '../state/history';

export function historyButton(kind: 'undo' | 'redo', h: History): { text: string; title: string; disabled: boolean } {
  const stack = kind === 'undo' ? h.past : h.future;
  const name = kind === 'undo' ? 'Undo' : 'Redo';
  const label = stack[stack.length - 1]?.label;
  return { text: `${name} ${stack.length}`, title: label ? `${name}: ${label}` : name, disabled: stack.length === 0 };
}
