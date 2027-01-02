// Drive the editors' page in headless Chrome and print its three outputs (proof, interior, cover) the way the
// buttons do, to be sure the print styles give exactly the right pages: node tools/check-editor-print.mjs
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';
import { fictional, fictionalLong } from './fictional.mjs';
import { exactPageSize } from '../app/js/pdfsize.js';

const server = createServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const backend = async (body) => (await fetch(`${base}/mock/backend`, { method: 'POST', body: JSON.stringify(body) })).json();

for (const row of [...fictional(6), fictionalLong()]) {
  const sent = await backend({ action: 'submit', profileId: 'Demo-Private-3', submission: { ...row.submission, photos: [] } }); // the ID is for the recipe whose relative is private
  const saved = await backend({ action: 'save', code: 'test-editor-code', id: sent.id, version: 1, status: 'approved', notes: '' });
  if (!saved.ok) throw new Error(saved.error);
}

const chrome = await openChrome();
const { run, until, problems } = chrome;

let failed = false;
try {
  await chrome.open(`${base}/editor.html`);
  await until('document.readyState === "complete" && document.getElementById("Format")?.options.length');
  // Catch the print call, so each button can be pressed as an editor would.
  await run('window.print = () => { window.printed = document.body.className; }');
  await run('document.getElementById("Code").value = "test-editor-code"; document.getElementById("Code-form").requestSubmit()');
  await until('document.querySelectorAll("#Queue tr").length === 7');

  const printNow = async (label, width, height, pages) => {
    const text = Buffer.from(exactPageSize(await chrome.pdf(), width, height).bytes).toString('latin1');
    const count = (text.match(/\/Type\s*\/Page\b/g) || []).length;
    const type3 = /\/Subtype\s*\/Type3/.test(text);
    const ok = count === pages && !type3;
    failed ||= !ok;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: ${count} pages (expected ${pages}), ${width} x ${height} in, ${type3 ? 'has Type 3 fonts' : 'no Type 3 fonts'}`);
    await run('window.dispatchEvent(new Event("afterprint"))');
  };

  await run('document.querySelector("#Queue tr").click()');
  await until('!document.getElementById("Detail").hidden && document.querySelectorAll("#Edit-preview .page").length === 2');
  await run('window.printed = ""; document.getElementById("Proof").click()');
  await until('window.printed.includes("printing-proof")');
  await printNow('proof', 6.125, 9.25, 2);

  // A recipe too long for two pages: every word and step number must survive the page breaks.
  await run('window.confirm = () => true; [...document.querySelectorAll("#Queue tr")].find((r) => r.innerText.includes("Very Long Stew")).click()');
  await until('document.querySelectorAll("#Edit-preview .page").length > 2');
  const long = await run('document.querySelectorAll("#Edit-preview .page").length');
  console.log(`     ${await run('document.getElementById("Edit-fit").innerText')}`);
  const plain = (text) => text.replace(/\s+/g, '');
  const { story, ingredients, directions } = fictionalLong().submission.recipe;
  for (const [selector, words] of [['.story-text', story], ['.ingredients', ingredients.join('')], ['.directions', directions.join('')]]) {
    const shown = await run(`[...document.querySelectorAll('#Edit-preview ${selector}')].map((n) => n.textContent).join('')`);
    if (plain(shown) !== plain(words)) { failed = true; console.log(`FAIL words lost in ${selector}`); }
  }
  await run('window.printed = ""; document.getElementById("Proof").click()');
  await until('window.printed.includes("printing-proof")');
  await printNow('long proof', 6.125, 9.25, long);

  // Changing tabs while the book is being built must not spoil the measurements.
  await run('document.querySelector("[data-tab=Book]").click(); document.getElementById("Build").click(); document.querySelector("[data-tab=Recipes]").click()');
  await until('!document.getElementById("Outputs").hidden');
  await run('document.querySelector("[data-tab=Book]").click()');
  if (await run('Boolean(document.querySelector("#Build-result .fit.no"))')) { failed = true; console.log('FAIL the book has a page that does not fit'); }
  const total = await run('document.querySelectorAll("#print-root .page").length');
  console.log(`     ${(await run('document.getElementById("Build-result").innerText')).replace(/\n/g, ' | ')}`);
  await run('document.getElementById("Print-book").click()');
  await printNow('interior', 6.125, 9.25, total);

  await run('document.getElementById("Print-cover").click()');
  const width = await run('parseFloat(document.querySelector("#cover-root .cover").style.width)');
  await printNow('cover', width, 9.25, 1);

  if (problems.length) { failed = true; console.log('Page errors:', problems.slice(0, 5)); }
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
