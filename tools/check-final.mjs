// Drive the final check in headless Chrome, as an editor and as a member: node tools/check-final.mjs [folder for screenshots]
import { writeFile } from 'node:fs/promises';
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';
import { fictional, fictionalLong } from './fictional.mjs';

const shots = process.argv[2];
const server = createServer({ today: '2027-01-08' });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const backend = async (body) => (await fetch(`${base}/mock/backend`, { method: 'POST', body: JSON.stringify(body) })).json();
for (const row of [...fictional(2), fictionalLong()]) {
  const sent = await backend({ action: 'submit', submission: { ...row.submission, photos: [] } });
  if (!sent.ok) throw new Error(sent.error);
}

const chrome = await openChrome();
const { run, until, problems } = chrome;
let failed = false;
const check = (label, ok) => { failed ||= !ok; console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };
const click = (id) => run(`document.getElementById("${id}").click()`);
const text = (id) => run(`document.getElementById("${id}").innerText`);
const visible = (id) => run(`document.getElementById("${id}").offsetParent !== null`);
const size = (width, height, mobile = false) => chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shoot = async (name, whole = true) => {
  if (!shots) return;
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: whole });
  await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64'));
};
// Ask in short questions: one long wait would be lost when the page changes under it.
const go = async (url) => {
  await chrome.open('about:blank');
  await new Promise((done) => setTimeout(done, 300));
  await chrome.open(url);
  for (let i = 0; i < 100; i += 1) {
    await new Promise((done) => setTimeout(done, 200));
    if (await run('location.href + document.readyState').catch(() => '') === `${url}complete`) return;
  }
  throw new Error(`did not open ${url}`);
};
const editor = async () => {
  await go(`${base}/editor.html`);
  await until('document.readyState === "complete" && document.getElementById("Format")?.options.length');
  await run('document.getElementById("Code").value = "test-editor-code"; document.getElementById("Code-form").requestSubmit()');
  await until('document.querySelectorAll("#Queue tr").length === 3');
};
const member = async (link) => {
  await go(link);
  await until('document.readyState === "complete" && (document.getElementById("Message").hidden || document.getElementById("Message").classList.contains("red"))');
};

try {
  await size(1300, 900);
  await editor();
  // Catch the download and read the file an editor would get.
  await run('URL.createObjectURL = (blob) => { blob.text().then((t) => { window.saved = t; }); return "#"; }; HTMLAnchorElement.prototype.click = function () { window.savedName = this.download; };');
  await click('Links');
  await until('window.saved');
  const links = JSON.parse(await run('window.saved'));
  check('a link for every recipe', links.length === 3 && links.every((l) => /^http:\/\/127\.0\.0\.1:\d+\/check\.html#[\w-]+\.[\w-]{43}$/.test(l.link)) && new Set(links.map((l) => l.link)).size === 3);
  await shoot('editor-list');

  for (const { link, title } of links) {
    await member(link);
    check(`opens ${title}`, (await text('Hello')).includes(title) && await run('document.querySelectorAll("#Pages .page").length') >= 2);
  }
  await member(links[0].link);
  check('no answer yet, and the fix box is closed', !(await visible('Sent')) && !(await visible('Fix-form')));
  await shoot('member-desktop');
  await click('Fix');
  check('the fix box opens', await visible('Fix-form'));
  await run('document.getElementById("Fix-text").value = "It says 2 cups.\\nIt should say 3 <b>cups</b>."; document.getElementById("Fix-form").requestSubmit()');
  await until('!document.getElementById("Sent").hidden');
  check('the message comes back as typed', (await text('Sent')).includes('It should say 3 <b>cups</b>.') && !(await visible('Fix-form')));
  await click('Fix');
  await run('document.getElementById("Fix-text").value = "Not sent yet"');
  await click('Good');
  check('"Looks good" never throws away typed words', (await text('Problem')).includes('hasn’t been sent') && await run('document.getElementById("Fix-text").value') === 'Not sent yet');
  await run('document.getElementById("Fix-text").value = ""');
  await click('Good');
  await until('document.getElementById("Sent").textContent.includes("looks good")');
  await member(links[1].link);
  await click('Good');
  await until('!document.getElementById("Sent").hidden');
  await member(links[1].link);
  check('an answer is still there after a reload', (await text('Sent')).includes('looks good'));

  await size(375, 812, true);
  await member(links[0].link);
  check('fits a phone', await run('document.documentElement.scrollWidth <= 375'));
  await shoot('member-phone');
  await member(`${links[0].link}x`);
  check('a damaged link opens nothing', !(await visible('Check')) && (await text('Message')).includes('copied all of it'));
  await member(`${base}/check.html`);
  check('no link, no pages', !(await visible('Check')) && (await text('Message')).includes('private link'));

  await size(1300, 900);
  await editor();
  const cells = () => run('[...document.querySelectorAll("#Queue tr")].map((r) => r.lastChild.innerText)');
  check('the editors see each answer', JSON.stringify(await cells()) === JSON.stringify(['Needs fixing', 'Looks good', 'No answer']));
  await run('const f = document.querySelector("[data-filter=final]"); f.value = "Needs fixing"; f.dispatchEvent(new Event("input"))');
  check('the filter works', (await cells()).length === 1);
  await run('document.querySelector("#Queue tr").click()');
  await until('!document.getElementById("Detail").hidden && document.querySelectorAll("#Edit-preview .page").length >= 2');
  check('the message shows with the recipe', (await text('Answer')).includes('It should say 3 <b>cups</b>.'));
  await shoot('editor-answer');
  // The bar with the status and Save stays in view, and Top goes back up.
  await run('window.scrollTo(0, document.body.scrollHeight / 2)');
  await until('!document.getElementById("Top").hidden');
  await new Promise((done) => setTimeout(done, 600));
  await run('window.scrollTo({ top: document.getElementById("Edit").offsetTop + 900, behavior: "instant" })');
  const inView = (query) => run(`(() => { const b = document.querySelector('${query}').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('${query}') !== null; })()`);
  check('the status and Save stay in view', await inView('#Status-pick') && await inView('.edit-bar [type=submit]') && await inView('#Top'));
  await shoot('editor-bar', false);
  await size(375, 812, true);
  await run('window.scrollTo({ top: document.getElementById("Edit").offsetTop + 1500, behavior: "instant" })');
  check('and on a phone', await inView('#Status-pick') && await inView('.edit-bar [type=submit]'));
  await shoot('editor-bar-phone', false);
  await size(1300, 900);
  await click('Top');
  await until('window.scrollY === 0 && document.getElementById("Top").hidden');
  // A note in the directions.
  await run('const d = [...document.querySelectorAll("#Edit-recipe textarea")].find((t) => t.id.includes("directions")); d.value = "Mix.\\nNote: use a big bowl.\\nBake."; d.dispatchEvent(new Event("input"))');
  await until('document.querySelector("#Edit-preview .directions li.note")');
  check('a note has no number', await run('[...document.querySelectorAll("#Edit-preview .directions li")].map((li) => getComputedStyle(li, "::before").content === "none").join()') === 'false,true,false');
  await shoot('editor-note');
  // Sort by status, then by recipe.
  await run('document.getElementById("Clear").click()');
  const pick = (id, value) => run(`(() => { const s = document.getElementById("${id}"); s.value = "${value}"; s.dispatchEvent(new Event("change")); })()`);
  await pick('Sort-0', 'status');
  await pick('Sort-1', 'recipe');
  const names = () => run('[...document.querySelectorAll("#Queue tr")].map((r) => r.firstChild.innerText)');
  const az = await names();
  check('sorts by status, then by recipe', JSON.stringify(az) === JSON.stringify([...az].sort((a, b) => a.localeCompare(b))) && await run('document.querySelector("[data-sort=recipe]").dataset.place') === '2');
  await click('Sort-turn-1');
  check('and turns around', JSON.stringify(await names()) === JSON.stringify([...az].reverse()));
  await shoot('editor-sort', false);
  await run('Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.copied = t; } } })');
  await click('Copy-link');
  await until('window.copied');
  check('the copied link is this recipe’s', await run('window.copied') === links[0].link && (await text('Save-result')).includes(links[0].title));
  await run('Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("no"); } } })');
  await click('Copy-link');
  await until('document.getElementById("Save-result").textContent.startsWith("Copy this")');
  check('and shows when copying is blocked', (await text('Save-result')).includes(links[0].link));
  await run('const t = document.getElementById("p-relationship"); t.value = "great-aunt"; t.dispatchEvent(new Event("input")); document.getElementById("Status-pick").value = "approved"; document.getElementById("Edit").requestSubmit()');
  await until('document.getElementById("Save-result").textContent === "Saved."');
  check('an edit after the answer is noted', (await text('Answer')).includes('needs fixing, edited since'));
  await run('document.getElementById("Clear").click()');
  check('and shows in the list', (await cells())[0] === 'Needs fixing, edited since');
  if (problems.length) { failed = true; console.log('Page errors:', problems.slice(0, 5)); }
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
