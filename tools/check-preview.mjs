// Drive the team preview in headless Chrome: node tools/check-preview.mjs [folder for screenshots]
import { writeFile } from 'node:fs/promises';
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';
import { fictional } from './fictional.mjs';

const shots = process.argv[2];
const server = createServer({ today: '2027-01-08' });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const backend = async (body) => {
  const got = await (await fetch(`${base}/mock/backend`, { method: 'POST', body: JSON.stringify(body) })).json();
  if (!got.ok) throw new Error(got.error);
  return got;
};
const code = 'test-editor-code';
const RTL = 'مربای حویج (Demo’s Carrot Jam)';
const chrome = await openChrome();
const { run, until, problems } = chrome;
const photo = await run(`(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; c.getContext('2d').fillRect(0, 0, 900, 600); return c.toDataURL('image/jpeg'); })()`);
for (const { submission } of fictional(4, { photo })) await backend({ action: 'submit', submission });
const { rows } = await backend({ action: 'list', code });
rows[0].submission.recipe.title = RTL;
rows[1].submission.recipe.title = 'Sambar (South Indian Lentil and Vegetable Stew)';
for (const [i, r] of rows.entries()) if (i < 3) await backend({ action: 'save', code, id: r.id, version: 1, status: 'approved', notes: 'a private note', submission: r.submission });

let failed = false;
const check = (label, ok) => { failed ||= !ok; console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };
const text = (id) => run(`document.getElementById("${id}").innerText`);
const visible = (id) => run(`document.getElementById("${id}").offsetParent !== null`);
const size = (width, height, mobile = false) => chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shoot = async (name) => { if (shots) { const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' }); await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64')); } };
const go = async (url) => { await chrome.open('about:blank'); await new Promise((done) => setTimeout(done, 300)); await chrome.open(url); await new Promise((done) => setTimeout(done, 1500)); };
try {
  await size(1300, 900);
  await go(`${base}/preview.html`);
  check('signed out: only the sign-in shows', await visible('Sign-in') && !(await visible('About')) && !(await run('document.querySelectorAll(".page").length')));
  await go(`${base}/preview.html?authcode=code-Demo-Visitor-2~1`);
  check('someone outside the team sees no pages', await run('document.getElementById("Message").classList.contains("red")') && !(await run('document.querySelectorAll(".page").length')));
  await go(`${base}/preview.html?authcode=code-Demo-Editor-3~2`);
  await until('!document.getElementById("About").hidden');
  check('the code is gone from the address', !(await run('location.href')).includes('authcode'));
  check('the count is right', /^3 recipes, \d+ pages\. 1 more is still being worked on/.test(await text('Count')));
  check('only approved recipes, each in the list', await run('document.getElementById("Jump").options.length') === 4 && !(await run('document.getElementById("print-root").innerText')).includes(rows[3].submission.recipe.title));
  check('nothing private or editable', !(await run('document.body.innerText')).includes('a private note') && !(await run('document.querySelectorAll("textarea, input").length')));
  check('photos load', await run('[...document.querySelectorAll("#print-root .photo img")].length > 0 && [...document.querySelectorAll("#print-root .photo img")].every((i) => i.naturalWidth > 0)'));
  check('no title is cut off in the lists', await run('[...document.querySelectorAll("#print-root .rows .label")].every((l) => l.scrollWidth <= l.clientWidth + 1)'));
  await shoot('preview-top');
  await run(`(() => { const j = document.getElementById("Jump"); j.value = [...j.options].find((o) => o.text.includes("حویج")).value; j.dispatchEvent(new Event("change")); })()`);
  await new Promise((done) => setTimeout(done, 1500)); // it scrolls smoothly
  check('facing pages sit side by side', await run('(() => { const p = [...document.querySelectorAll("#print-root .page")].map((x) => x.getBoundingClientRect()); return p[1].top === p[2].top && p[1].left < p[2].left && p[0].left === p[2].left; })()'));
  check('the list jumps to the recipe', await run(`Math.abs([...document.querySelectorAll("#print-root .page .title")].find((t) => t.innerText.includes("حویج")).closest(".page").getBoundingClientRect().top) < 60`));
  await shoot('preview-rtl');
  await go(`${base}/preview.html`);
  await until('!document.getElementById("About").hidden');
  check('a reload keeps the sign-in', true);
  await size(375, 800, true);
  check('fits a phone', await run('document.documentElement.scrollWidth <= 376'));
  await shoot('preview-phone');
  await run('document.getElementById("Sign-out").click()');
  await new Promise((done) => setTimeout(done, 1500)); // the page reloads
  await until('!document.getElementById("Sign-in").hidden && !document.querySelectorAll(".page").length');
  check('signing out closes it', true);
  if (problems.length) { failed = true; console.log('Page errors:', problems.slice(0, 5)); }
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
