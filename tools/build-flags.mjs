// Builds app/js/flags.js from the round flags of the circle-flags package (MIT license, by HatScripts).
//   node tools/build-flags.mjs <folder holding the package's flags, e.g. .../package/flags>
// Keeps the countries and territories (two-letter codes) and the four nations of the United Kingdom.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const source = process.argv[2];
if (!source) { console.error('Give the folder that holds the flag .svg files.'); process.exit(1); }

const NOT_COUNTRIES = new Set(['eu', 'un', 'xx']);
// Retired codes, and second codes for a country already here (countries.js says which flag replaces each).
const REPLACED = new Set(['an', 'fx', 'su', 'uk', 'yu']);
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const wanted = (code) => /^gb-(eng|sct|wls|nir)$/.test(code) || (/^[a-z]{2}$/.test(code) && !NOT_COUNTRIES.has(code) && !REPLACED.has(code) && names.of(code.toUpperCase()) !== code.toUpperCase());

const codes = (await readdir(source)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).filter(wanted).sort();
const flags = {};
for (const code of codes) flags[code] = (await readFile(`${source}/${code}.svg`, 'utf8')).replace(/\s*\n\s*/g, '').trim();

const lines = Object.entries(flags).map(([code, svg]) => `  ${JSON.stringify(code)}: ${JSON.stringify(svg)},`);
await writeFile(new URL('../app/js/flags.js', import.meta.url), `// Round country flags, built by tools/build-flags.mjs. Do not edit by hand.
// Artwork: circle-flags 2.8.3 by HatScripts, https://github.com/HatScripts/circle-flags, MIT license
// (Copyright (c) 2026 HatScripts: permission to use, copy, modify, and distribute is granted, provided this notice stays;
// the software is provided "as is", without warranty of any kind).
export const FLAGS = {
${lines.join('\n')}
};
`);
console.log(`${codes.length} flags written`);
