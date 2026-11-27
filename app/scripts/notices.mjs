// Builds public/licenses.txt, the third-party notices that ship with the site. Run: npm run notices
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const clean = (s) => s.replace(/\r\n/g, '\n').trim();

// Code that a library carries inside its own files, so it is in no package list.
const BUNDLED = [
  `earcut 3.0.2 (inside three)
Licence: ISC

ISC License

Copyright (c) 2024, Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.`,
  `tiny-inflate 1.0.3 (inside opentype.js)
Licence: MIT

MIT License

Copyright (c) 2015-present Devon Govett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
];

/** Every package whose code or files end up in the built site. */
export function shippedPackages(appDir) {
  const deps = Object.keys(readJson(join(appDir, 'package.json')).dependencies);
  // scheduler comes in with react-dom.
  return [...deps.filter((n) => !n.startsWith('@types/')), 'scheduler'].sort();
}

export function licenceBlock(name, dir) {
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!file) throw new Error(`No licence file for ${name}`);
  const pkg = readJson(join(dir, 'package.json'));
  return `${name} ${pkg.version}\nLicence: ${pkg.license}\n\n${clean(readFileSync(join(dir, file), 'utf8'))}`;
}

export function noticesText(appDir) {
  const blocks = shippedPackages(appDir).map((n) => licenceBlock(n, join(appDir, 'node_modules', n)));
  const rule = `\n\n${'-'.repeat(72)}\n\n`;
  return ['Reel Maker uses the following fonts and libraries.', ...blocks, ...BUNDLED].join(rule) + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync('public/licenses.txt', noticesText('.'));
}
