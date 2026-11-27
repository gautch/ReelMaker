import { describe, it, expect } from 'vitest';
import { licenceBlock, noticesText, shippedPackages } from '../scripts/notices.mjs';
import committed from '../public/licenses.txt?raw';

describe('third-party notices', () => {
  it('lists what ships and no type packages', () => {
    const names = shippedPackages('.');
    expect(names).toEqual(expect.arrayContaining(['react', 'scheduler', 'three', 'opentype.js', '@fontsource/bowlby-one']));
    expect(names.filter((n) => n.startsWith('@types/'))).toEqual([]);
  });
  it('the committed page is up to date (npm run notices)', () => {
    expect(committed.replace(/\r\n/g, '\n')).toBe(noticesText('.'));
  });
  it('carries the font licence, every package and the code bundled inside libraries', () => {
    const text = noticesText('.');
    expect(text).toContain('SIL OPEN FONT LICENSE');
    for (const n of shippedPackages('.')) expect(text).toContain(`\n${n} `);
    expect(text).toContain('Copyright (c) 2024, Mapbox');
    expect(text).toContain('Devon Govett');
  });
  it('stops with the name of a package that has no licence file', () => {
    expect(() => licenceBlock('some-package', 'src')).toThrow(/some-package/);
  });
});
