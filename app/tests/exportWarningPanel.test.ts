import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExportPanel } from '../src/ui/panels/ExportPanel';

vi.mock('../src/audio/transport', () => ({ transport: {} })); // the real one needs AudioContext

// The startup notice is cleared by loading a song or opening a project, so the Export tab says it too.
const html = (userAgent: string) => {
  vi.stubGlobal('navigator', { userAgent });
  return renderToStaticMarkup(createElement(ExportPanel));
};

describe('Export tab browser warning', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('says in Opera that export does not work', () => {
    expect(html('Chrome/130 OPR/115')).toContain('Export does not work in Opera');
  });
  it('says nothing in Chrome', () => {
    expect(html('Chrome/130')).not.toContain('Opera');
  });
});
