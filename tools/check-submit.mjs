// Send recipes through the real form in headless Chrome, and fill a whole final check: node tools/check-submit.mjs
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';

const server = createServer({ today: '2026-12-10' });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const backend = async (body) => (await fetch(`${base}/mock/backend`, { method: 'POST', body: JSON.stringify(body) })).json();
const rows = async () => (await backend({ action: 'list', code: 'test-editor-code' })).rows;

const chrome = await openChrome();
const { run, until, problems } = chrome;
let failed = false;
const check = (label, ok) => { failed ||= !ok; console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const go = async (url) => {
  await chrome.open('about:blank');
  await pause(300);
  await chrome.open(url);
  for (let i = 0; i < 100; i += 1) {
    await pause(200);
    if (await run('location.href.startsWith("http") && document.readyState === "complete"').catch(() => false)) return;
  }
  throw new Error(`did not open ${url}`);
};
const type = (find, value) => run(`(() => { const box = document.querySelector(${JSON.stringify(find)}); box.value = ${JSON.stringify(value)}; for (const e of ['input', 'change']) box.dispatchEvent(new Event(e, { bubbles: true })); })()`);
const tick = (find) => run(`(() => { const box = document.querySelector(${JSON.stringify(find)}); if (!box.checked) box.click(); })()`);
const fill = async (member, relative) => {
  await until('document.getElementById("Send").offsetParent && document.querySelector("[id$=-title]")');
  await type('#Member-id', member);
  await type('#Member-name', 'Robin Sample');
  await type('#Ancestor-id', relative);
  await run('document.getElementById("Look-up").click()');
  await until('document.getElementById("Ancestor").innerText.length > 60');
  await pause(1000); // the relationship is suggested after the details show
  await type('#Relationship', 'grandmother');
  for (const [name, value] of Object.entries({ title: `Bread for ${relative}`, story: 'A story.', ingredients: '1 cup flour', directions: 'Mix. Bake.' })) await type(`#Recipe [id$="-${name}"]`, value);
  await run('document.querySelectorAll("#Consents input").forEach((box) => box.checked || box.click())');
};
const sendIt = async () => {
  await until('!document.getElementById("Send").disabled');
  await run('document.getElementById("Form").requestSubmit()');
  await until('/has been sent/.test(document.getElementById("Sent").innerText) || document.getElementById("Send-result").classList.contains("red")');
  return run('document.getElementById("Send-result").innerText');
};

try {
  await go(`${base}/index.html`);
  await fill('Demo-Cook-1', 'Demo-Public-4');
  check('a recipe for a public relative is sent', await sendIt() === '');
  const [first] = await rows();
  check('with WikiTree’s details', first?.submission.ancestor.wtId === 'Demo-Public-4' && /Nora/.test(first.submission.ancestor.name) && first.submission.ancestor.birthPlace === 'County Clare, Ireland');

  await run('document.querySelector("#Sent button").click()');
  await until('/is loaded below/.test(document.getElementById("Sent").innerText) && document.getElementById("Ancestor").innerText.length > 60');
  await pause(1000);
  await type('#Recipe [id$="-title"]', 'Changed bread');
  check('a change is sent', await sendIt() === '');
  const [changed] = await rows();
  check('and keeps the details', changed.submission.recipe.title === 'Changed bread' && JSON.stringify(changed.submission.ancestor) === JSON.stringify(first.submission.ancestor));

  await go(`${base}/index.html?authcode=Demo-Member-1`);
  await until('!/authcode/.test(location.href)');
  await fill('Demo-Member-1', 'Demo-Private-3');
  check('a recipe for a private relative is sent', await sendIt() === '');
  let hidden = (await rows()).find((r) => r.submission.contributor.wtId === 'Demo-Member-1');
  check('with only the public details', hidden?.submission.ancestor.profileType === 'limited' && hidden.submission.ancestor.birthPlace === '');

  await run('document.querySelector("#Sent button").click()');
  await until('/is loaded below/.test(document.getElementById("Sent").innerText) && document.getElementById("Permission")');
  await pause(1000);
  await tick('#Permission');
  await tick('#include-birthPlace');
  check('a ticked permission is sent', await sendIt() === '');
  hidden = (await rows()).find((r) => r.submission.contributor.wtId === 'Demo-Member-1');
  check('with the private detail they chose', hidden.submission.ancestor.permission && hidden.submission.ancestor.birthPlace.startsWith('Sampleville') && hidden.submission.ancestor.deathPlace === '');

  await go(`${base}/check.html#${changed.id}.${changed.checkKey}`);
  await until('document.getElementById("Check").offsetParent !== null && document.getElementById("Answer").offsetParent');
  await run('document.querySelectorAll("#Checklist input[type=text], #Fix-text").forEach((box) => { box.value = "x".repeat(box.maxLength); })');
  await run('document.getElementById("Fix").click(); document.getElementById("Fix-form").requestSubmit()');
  await until('!document.getElementById("Sent").hidden || document.getElementById("Problem").textContent');
  const answers = (await rows()).find((r) => r.id === changed.id).answers;
  check('a final check with every box full is sent whole', answers.length === 1 && answers[0].text.length > 4000);
  check('no errors on the pages', problems.length === 0);
} catch (error) {
  failed = true;
  console.log(`FAIL ${error.message}`);
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
