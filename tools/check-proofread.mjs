// Drive proofreading in headless Chrome, as two proofreaders and an editor: node tools/check-proofread.mjs [folder for screenshots]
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
for (const { submission } of fictional(4)) await backend({ action: 'submit', submission: { ...submission, photos: [] } });
const { rows } = await backend({ action: 'list', code });
rows[0].submission.recipe.ingredients.push('⅓ cup (80 ml) milk', '⅔ teaspoon salt', '⅛ teaspoon nutmeg', '1½ cups (180 g) flour');
for (const [i, r] of rows.entries()) if (i < 3) await backend({ action: 'save', code, id: r.id, version: 1, status: 'approved', notes: 'a private note', submission: i ? undefined : r.submission });

const chrome = await openChrome();
const { run, until, problems } = chrome;
let failed = false;
const check = (label, ok) => { failed ||= !ok; console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };
const click = (id) => run(`document.getElementById("${id}").click()`);
const text = (id) => run(`document.getElementById("${id}").innerText`);
const visible = (id) => run(`document.getElementById("${id}").offsetParent !== null`);
const size = (width, height, mobile = false) => chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const shoot = async (name) => {
  if (!shots) return;
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64'));
};
const settle = async (question) => {
  for (let i = 0; i < 100; i += 1) {
    await new Promise((done) => setTimeout(done, 200));
    if (await run(question).catch(() => false)) return;
  }
  throw new Error(`never happened: ${question}`);
};
const go = async (url) => { await chrome.open('about:blank'); await new Promise((done) => setTimeout(done, 300)); await chrome.open(url); await settle('location.href !== "about:blank" && document.readyState === "complete"'); };
let n = 0;
/** Come back from WikiTree as this person. */
const signIn = async (page, id) => { n += 1; await go(`${base}/${page}.html?authcode=code-${id}~${n}`); };
const pagesShown = 'document.querySelectorAll("#Pages .page").length >= 2 && document.getElementById("Message").hidden';
const openFirst = async () => { await run('document.querySelector("#Todo button").click()'); await settle(pagesShown); };
const titles = (id) => run(`[...document.querySelectorAll("#${id} button")].map((b) => b.innerText)`);
const type = (words) => run(`(() => { const t = document.getElementById("Notes"); t.value = ${JSON.stringify(words)}; t.dispatchEvent(new Event("input", { bubbles: true })); })()`);

try {
  await size(1300, 900);
  await go(`${base}/proofread.html`);
  check('signed out: only the sign-in shows', await visible('Sign-in') && !(await visible('List')) && !(await visible('Recipe')));
  await shoot('proof-signed-out');
  await run('document.getElementById("WikiTree-sign-in").click()');
  await settle('document.title === "Stand-in login"');
  await run('[...document.querySelectorAll("a")].find((a) => a.innerText.startsWith("Demo-Visitor-2")).click()');
  await settle('location.pathname === "/proofread.html" && !document.getElementById("Message").hidden && document.getElementById("Message").classList.contains("red")');
  check('someone not on the list is told so', (await text('Message')).includes('Demo-Visitor-2, which is not on the cookbook’s list of proofreaders') && !(await visible('List')) && !(await run('location.href')).includes('authcode'));

  await signIn('proofread', 'Demo-Proofreader-4');
  await settle('document.querySelectorAll("#Todo li").length === 3');
  check('three approved recipes to read, not the fourth', (await text('Progress')).includes('0 of 3'));
  await shoot('proof-list');
  await openFirst();
  const first = await text('Title');
  check('the list names the recipe’s chapter, as the page prints it', await run('(() => { const c = document.getElementById("Chapter").textContent; return c.includes(`“${document.querySelector("#Pages .kicker").textContent}”`) && c.includes("Soups & Stews; Main Dishes"); })()'));
  check('the list links to the relative’s profile', await run('(() => { const a = document.getElementById("Profile"); return a.offsetParent !== null && a.href.startsWith("https://www.wikitree.com/wiki/") && a.href.endsWith(document.querySelector("#Pages figcaption:last-of-type") ? [...document.querySelectorAll("#Pages figcaption")].at(-1).textContent : "?"); })()'));
  check('nothing private on the page', !(await run('document.body.innerText')).includes('a private note'));
  await shoot('proof-recipe');
  await click('Fix');
  check('"Needs fixing" asks for a note', (await text('Problem')).includes('Say in the notes') && !(await visible('Sent')));
  check('every line has a tick box and a question', await run('[...document.querySelectorAll("#Checklist li")].length === 8 && [...document.querySelectorAll("#Checklist li")].every((li) => li.querySelector("input[type=checkbox]") && li.querySelector("input[type=text]"))'));
  await run('(() => { document.getElementById("Tick-0").click(); document.querySelector("label[for=Tick-3]").click(); const a = document.getElementById("Ask-6"); a.value = "Who is <b>on the left</b>?"; a.dispatchEvent(new Event("input", { bubbles: true })); })()');
  await type('Not sent yet');
  await go(`${base}/proofread.html`);
  await settle(pagesShown);
  check('a reload keeps the recipe and the notes', await text('Title') === first && await run('document.getElementById("Notes").value') === 'Not sent yet');
  check('and the ticks and the question', await run('[...document.querySelectorAll("#Checklist input[type=checkbox]")].map((t) => t.checked).join()') === 'true,false,false,true,false,false,false,false' && await run('document.getElementById("Ask-6").value') === 'Who is <b>on the left</b>?');
  await shoot('proof-checklist');
  await type('It says 2 cups.\nIt should say 3 <b>cups</b>.');
  await click('Fix');
  await settle('!document.getElementById("Sent").hidden');
  check('the check comes back as typed', (await text('Others')).includes('It should say 3 <b>cups</b>.') && !(await visible('Check-form')));
  check('and the question is on its way', (await text('Sent-text')).includes('question is on the member’s list') && (await text('Others')).includes('Photos: Who is <b>on the left</b>?'));
  await shoot('proof-sent');
  await click('Next');
  await settle(`document.getElementById("Title").innerText !== ${JSON.stringify(first)} && ${pagesShown}`);
  check('the next one starts empty', await run('document.getElementById("Notes").value') === '' && await run('[...document.querySelectorAll("#Checklist input")].every((i) => !i.checked && !i.value.replace("on", ""))') && !(await visible('Others')) && await visible('Check-form'));
  await click('Good');
  await settle('!document.getElementById("Sent").hidden');
  await click('Next');
  await settle(`!document.getElementById("Recipe").hidden && document.getElementById("Sent").hidden && ${pagesShown}`);
  await click('Good');
  await settle('!document.getElementById("Sent").hidden');
  check('after the last one, back to the list', await text('Next') === 'Back to the list');
  await click('Next');
  await settle('!document.getElementById("List").hidden');
  check('all done', (await text('Progress')).includes('checked all 3') && (await titles('Done')).length === 3 && (await titles('Todo')).length === 0);

  await size(375, 812, true);
  await signIn('proofread', 'Demo-Proofreader-5');
  await settle('document.querySelectorAll("#Todo li").length === 3');
  check('the list fits a phone', await run('document.documentElement.scrollWidth <= 375'));
  await shoot('proof-list-phone');
  await run(`[...document.querySelectorAll("#Todo button")].find((b) => ${JSON.stringify(first)}.includes(b.innerText)).click()`);
  await settle(pagesShown);
  check('the pages fit a phone', await run('document.documentElement.scrollWidth <= 375'));
  check('another person’s check waits for your own', !(await visible('Others')));
  await shoot('proof-recipe-phone');
  await type('Typed before the sign-in ended');
  await run('sessionStorage.setItem("cookbook-proofreader", JSON.stringify({ session: "x".repeat(40), id: "Demo-Proofreader-5" }))');
  await go(`${base}/proofread.html`);
  await settle('!document.getElementById("Sign-in").hidden');
  check('an ended sign-in asks for a new one', (await text('Message')).includes('sign-in has ended'));
  await signIn('proofread', 'Demo-Proofreader-5');
  await settle(pagesShown);
  check('and the recipe and notes are still there', await text('Title') === first && await run('document.getElementById("Notes").value') === 'Typed before the sign-in ended');
  await click('Good');
  await settle('!document.getElementById("Sent").hidden');
  check('then both checks show', await run('document.querySelectorAll("#Others .proof").length') === 2);

  // The connection drops: nothing typed is lost, and "Next" never gets stuck on a recipe that was taken back.
  await click('Next');
  await settle(`document.getElementById("Sent").hidden && ${pagesShown} && !document.getElementById("Check-form").hidden`);
  await run('window.realFetch = window.fetch; window.fetch = async () => { throw new Error("offline"); }');
  await click('Back');
  await settle('document.getElementById("Message").innerText.includes("Could not reach")');
  await type('Typed while offline');
  await click('Fix');
  await settle('document.getElementById("Problem").innerText.includes("Could not reach")');
  check('offline: the recipe and the words stay', await visible('Check-form') && await run('document.getElementById("Notes").value') === 'Typed while offline');
  await run('window.fetch = window.realFetch');
  const now = (await text('Title')).match(/“(.+)”/)[1];
  const all = (await backend({ action: 'list', code })).rows;
  const taken = all.find((r) => r.status === 'approved' && r.submission.recipe.title !== now && !first.includes(r.submission.recipe.title));
  await backend({ action: 'save', code, id: taken.id, version: taken.version, status: 'needs changes', notes: '' });
  await click('Good');
  await settle('!document.getElementById("Sent").hidden');
  await click('Next');
  await settle('!document.getElementById("List").hidden && document.getElementById("Message").classList.contains("red")');
  check('a recipe taken back is explained and gone from the list', (await text('Message')).includes('isn’t ready') && !(await titles('Todo')).includes(taken.submission.recipe.title));
  await backend({ action: 'save', code, id: taken.id, version: taken.version + 1, status: 'approved', notes: '' });
  await click('Sign-out');
  await settle('!document.getElementById("Sign-in").hidden');
  await signIn('proofread', 'Demo-Editor-3');
  await settle('document.querySelectorAll("#Todo li").length === 3');

  await size(1300, 900);
  await signIn('editor', 'Demo-Editor-3');
  await settle('document.querySelectorAll("#Queue tr").length === 4');
  const cells = () => run('[...document.querySelectorAll("#Queue tr")].map((r) => r.children[7].innerText)');
  check('the editors see the counts', JSON.stringify((await cells()).sort()) === JSON.stringify(['1 check', 'Needs fixing (2 checks)', 'Not checked', 'Notes to read (2 checks)']));
  await run('const f = document.querySelector("[data-filter=proof]"); f.value = "Needs fixing"; f.dispatchEvent(new Event("input"))');
  check('the filter works', (await cells()).length === 1);
  await run('document.querySelector("#Queue tr").click()');
  await until('!document.getElementById("Detail").hidden && document.querySelectorAll("#Edit-preview .page").length >= 2');
  check('and the notes, as typed', (await text('Proofs')).includes('It should say 3 <b>cups</b>.') && (await text('Proofs')).includes('Typed before'));
  await shoot('editor-proofs');
  check('the editor finds the question in the contributor’s list', await run('document.getElementById("Questions").value') === 'Photos: Who is <b>on the left</b>?');
  const asked = await run('document.getElementById("Questions").value');
  await run('document.getElementById("Questions").value = ""');
  await run('[...document.querySelectorAll("#Proofs button")].filter((b) => b.innerText === "Ask the contributor").forEach((b) => b.click())');
  check('"Ask the contributor" copies each note onto its own line', await run('document.getElementById("Questions").value.split("\\n").length === [...document.querySelectorAll("#Proofs button")].filter((b) => b.innerText === "Ask the contributor").length && document.getElementById("Questions").value.includes("3 <b>cups</b>")'));
  await shoot('editor-ask');
  await run(`document.getElementById("Questions").value = ${JSON.stringify(asked)}`); // as saved, so the page has nothing to ask when we leave it
  await run('[...document.querySelectorAll("#Proofs button")].filter((b) => b.innerText === "Mark as done").forEach((b) => b.click())');
  await until('[...document.querySelectorAll("#Proofs button")].filter((b) => b.innerText !== "Ask the contributor").every((b) => b.innerText === "Not done after all")');
  await run('document.getElementById("Clear").click()');
  check('marking them done settles it', (await cells()).includes('2 checks') && !(await cells()).some((c) => c.includes('fixing')));
  // Are ⅓, ⅔, and ⅛ printed in Roboto?
  await run('document.querySelector("#Queue tr").click()');
  await until('document.querySelector("#Edit-preview").innerText.includes("⅓")');
  check('thirds and eighths have a Roboto font', await run('[...document.fonts].some((f) => f.family === "Roboto" && f.unicodeRange.toUpperCase().startsWith("U+2150") && f.status === "loaded")'));
  await shoot('fractions');
  // The thank-you page in the book.
  await run('document.querySelector("[data-tab=Book]").click(); const t = document.getElementById("s-thanks"); t.value = "Demo Reader (Demo-Proofreader-4)\\nBo <b>Demo</b>"; document.getElementById("Build").click()');
  await until('!document.getElementById("Outputs").hidden');
  check('the book thanks the proofreaders by name', await run('[...document.querySelectorAll("#print-root .page.thanks li")].map((l) => l.innerText).join("|")') === 'Demo Reader (Demo-Proofreader-4)|Bo <b>Demo</b>');
  check('and says who is missing', (await text('Build-result')).includes('not on the thank-you list: Demo-Proofreader-5.') && !(await text('Build-result')).includes('too long'));
  await run('document.querySelector("#print-root .page.thanks").scrollIntoView()');
  if (shots) { const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' }); await writeFile(`${shots}/thanks.png`, Buffer.from(data, 'base64')); }
  if (problems.length) { failed = true; console.log('Page errors:', problems.slice(0, 5)); }
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
