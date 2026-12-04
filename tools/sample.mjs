// Print sample books of invented recipes with headless Chrome and check the PDFs: npm run sample [counts...]
// Files go to samples/. Set CHROME_PATH if Chrome is somewhere unusual.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';
import { exactPageSize } from '../app/js/pdfsize.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'samples');
const counts = process.argv.slice(2).map(Number).filter(Boolean);

let report = null;
const server = createServer({ onReport: (r) => { report = r; } });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/tools/sample.html`;
await mkdir(out, { recursive: true });
const chrome = await openChrome();

async function print(query, name) {
  const file = path.join(out, name);
  report = null;
  await chrome.open(`${base}?${query}`);
  // The page reports when every page is laid out; printing any earlier would miss the photo sizes.
  const deadline = Date.now() + 240_000;
  while (!report) {
    if (chrome.problems.length) throw new Error(chrome.problems[0]);
    if (Date.now() > deadline) throw new Error(`The page took too long: ${name}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  const [width, height] = report.size ? [report.size.width, report.size.height] : [6.125, 9.25];
  const bytes = exactPageSize(await chrome.pdf(), width, height).bytes;
  await writeFile(file, bytes);
  const pdf = Buffer.from(bytes).toString('latin1');
  return {
    file, report,
    pages: (pdf.match(/\/Type\s*\/Page\b/g) || []).length,
    boxes: [...new Set([...pdf.matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map((m) => m[1].trim()))],
    fonts: [...new Set([...pdf.matchAll(/\/BaseFont\s*\/([^\s/<>\[\]]+)/g)].map((m) => m[1].replace(/^[A-Z]{6}\+/, '')))],
    embedded: (pdf.match(/\/FontFile[23]?\b/g) || []).length,
    type3: (pdf.match(/\/Subtype\s*\/Type3/g) || []).length,
    megabytes: Math.round((pdf.length / 1e6) * 10) / 10,
  };
}

let failed = false;
try {
  for (const count of counts.length ? counts : [50, 100, 300]) {
    const r = await print(`count=${count}`, `sample-${count}.pdf`);
    const ok = r.pages === r.report.total && !r.report.tooLong.length && r.boxes.length === 1 && r.boxes[0] === '0 0 441 666' && !r.type3 && r.embedded > 0;
    failed ||= !ok;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${count} recipes: ${r.pages} PDF pages (planned ${r.report.total}), page box [${r.boxes}], ${r.report.tooLong.length} pages too long, ${r.megabytes} MB`);
    console.log(`     fonts: ${r.fonts.join(', ') || 'none named'}; embedded font files: ${r.embedded}; Type 3 fonts: ${r.type3}`);
    if (r.report.tooLong.length) console.log(r.report.tooLong.slice(0, 5));
    if (count === 100) {
      const c = await print(`cover=${r.report.total}`, `sample-cover-${r.report.total}.pdf`);
      console.log(`     cover: ${c.pages} page, box [${c.boxes}], expected ${(c.report.size.width * 72).toFixed(2)} x ${c.report.size.height * 72}`);
    }
  }
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
