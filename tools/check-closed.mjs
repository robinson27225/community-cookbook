// The main page after recipes close, in headless Chrome: node tools/check-closed.mjs [folder for screenshots]
import { writeFile } from 'node:fs/promises';
import { createServer } from './serve.mjs';
import { openChrome } from './chrome.mjs';
import { fictional } from './fictional.mjs';

const shots = process.argv[2];
process.env.MOCK_CLOSES = '2026-12-30';
const code = 'test-editor-code';
const servers = [];
const serve = async (today) => {
  const server = createServer({ today });
  servers.push(server);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const backend = async (body) => (await fetch(`${base}/mock/backend`, { method: 'POST', body: JSON.stringify(body) })).json();
  return { base, backend };
};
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
    if (await run('location.href.startsWith("http") && !document.getElementById("Status").textContent.startsWith("Opening")').catch(() => false)) return;
  }
  throw new Error(`did not open ${url}`);
};
const visible = (id) => run(`document.getElementById("${id}").offsetParent !== null`);
const text = (id) => run(`document.getElementById("${id}").innerText`);
const size = (width, height, mobile = false) => chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shoot = async (name) => {
  if (!shots) return;
  await pause(500);
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64'));
};

try {
  await size(1300, 900);
  const { base, backend } = await serve('2027-01-02');
  const sent = [];
  for (const { submission } of fictional(20)) sent.push(await backend({ action: 'submit', code, submission: { ...submission, photos: [] } }));
  const { received } = await backend({ action: 'status' });
  const { rows } = await backend({ action: 'list', code });
  // Read by one, two, and four people, and the rest by nobody.
  let n = 0;
  for (const [at, people] of [[0, ['Demo-Proofreader-4']], [1, ['Demo-Proofreader-4', 'Demo-Proofreader-5']], [2, ['Demo-Proofreader-4', 'Demo-Proofreader-5', 'Demo-Editor-3']]]) {
    await backend({ action: 'save', code, id: rows[at].id, version: 1, status: 'approved', notes: '' });
    for (const who of people) {
      n += 1;
      const { session } = await backend({ action: 'login', role: 'proofreader', authcode: `code-${who}~${n}` });
      const got = await backend({ action: 'proofSend', session, id: rows[at].id, version: 1, proofId: crypto.randomUUID(), good: true, text: '' });
      if (!got.ok) throw new Error(got.error);
    }
  }

  await go(`${base}/index.html`);
  check('everyone sees that submissions are closed, and the cover', await visible('Closed') && (await text('Closed-title')).includes('2027 edition are closed') && (await text('Cover')).includes('WikiTree Community Cookbook') && (await text('Closed')).includes('WikiTree Days'));
  check('and no form or old progress bar', !(await visible('Work')) && !(await visible('Progress')) && !(await visible('Login-prompt')) && !(await visible('Lead')));
  check('the proofreading bar has the numbers', received > 3 && await run('document.querySelector("#Reading .read-bar").getAttribute("aria-label")') === `Not read yet: ${received - 3}, Read once: 1, Read twice: 1, Read 3 times: 1, Read 4 or more times: 0`);
  check('logged out, the banner says how to change a recipe', /until midnight ET at the end of 6 January 2027\. Log in with the Apps button/.test(await text('Status')));
  const asks = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) <= '2027-01-14';
  check('the call for proofreaders shows until 14 January', await visible('Help-read') === asks && await run('document.querySelector("#Help-read a").href') === 'https://www.wikitree.com/g2g/2125553');
  await shoot('closed-public');
  await size(390, 844, true);
  check('it fits on a phone', await run('document.documentElement.scrollWidth <= 390'));
  await shoot('closed-phone');
  await size(1300, 900);

  const kept = JSON.stringify([{ id: sent[0].id, token: sent[0].token, title: 'My bread', ancestorId: '' }]);
  await run(`localStorage.setItem('cookbook-sent-list', ${JSON.stringify(kept)})`);
  await go(`${base}/index.html`);
  check('a sent recipe stays out of sight until they log in', !(await visible('Sent')) && !(await visible('Work')));

  await go(`${base}/index.html?authcode=Demo-Member-1`);
  await until('document.getElementById("Sent").offsetParent !== null');
  check('logged in, the recipe is offered', (await text('Sent')).includes('My bread') && await visible('Closed') && !(await visible('Work')));
  await shoot('closed-member');
  await run('document.querySelector("#Sent button").click()');
  await until('document.getElementById("Work").offsetParent !== null');
  check('loading it opens the form', !(await visible('Closed')) && await run('document.querySelector("#Recipe [id$=-title]").value') !== '');
  await pause(1000); // the draft is kept
  check('to send changes, not a new recipe', await text('Send') === 'Send my changes');
  await go(`${base}/index.html`);
  check('a reload keeps the change that was started', await visible('Work') && await text('Send') === 'Send my changes');
  await shoot('closed-editing');

  await run("localStorage.removeItem('cookbook-sent-list'); localStorage.removeItem('cookbook-sent')");
  await go(`${base}/index.html`);
  check('logged in without a recipe: no form, and where to look', !(await visible('Work')) && await visible('Closed') && (await text('Status')).includes('no recipe was sent from this browser'));
  await go(`${base}/index.html#test`);
  check('the team test still opens the form', await visible('Work') && await visible('Test-code'));

  const later = await serve('2027-01-08');
  await go(`${later.base}/index.html`);
  check('after 6 January: no banner and no login, only the news', await visible('Closed') && !(await visible('Status')) && !(await visible('Login')) && !(await visible('Work')));
  check('with no recipes, no bar', !(await visible('Reading')));
  process.env.MOCK_CLOSES = '2027-12-30';
  const open = await serve('2027-01-08');
  await go(`${open.base}/index.html`);
  check('while recipes are open, the page is as before', await visible('Work') && await visible('Lead') && await visible('Progress') && !(await visible('Closed')));
  check('no errors on the pages', problems.length === 0);
  if (problems.length) console.log(problems);
} catch (error) {
  failed = true;
  console.log(`FAIL ${error.message}`);
} finally {
  await chrome.close();
  for (const server of servers) server.close();
}
process.exit(failed ? 1 : 0);
