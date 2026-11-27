import { describe, it, expect } from 'vitest';
import config from '../vite.config';
import nodeVersion from '../.node-version?raw';

// Keys carry the on-disk file names, so a wrong-case import fails here and not first on the Linux build machine.
const code = import.meta.glob('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const files = new Set([...Object.keys(import.meta.glob('../src/**/*')), '../package.json']);

const join = (from: string, spec: string): string => {
  const parts = from.split('/').slice(0, -1);
  for (const p of spec.split('?')[0].split('/')) {
    if (p === '.') continue;
    if (p === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop();
    else parts.push(p);
  }
  return parts.join('/');
};

describe('published build', () => {
  it('builds only the app', () => {
    expect(config.build?.rollupOptions?.input).toBeUndefined();
  });
  it('keeps a relative base', () => {
    expect(config.base).toBe('./');
  });
  it('pins Node 22 for the host', () => {
    expect(nodeVersion.trim()).toBe('22');
  });
  it('imports match file names exactly', () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const [file, text] of Object.entries(code)) {
      for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|new URL\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
        seen++;
        const to = join(file, m[1]);
        if (![to, `${to}.ts`, `${to}.tsx`, `${to}/index.ts`].some((p) => files.has(p))) wrong.push(`${file}: ${m[1]}`);
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });
});
