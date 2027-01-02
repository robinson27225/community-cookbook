// The proofreading page: volunteers read the approved recipes as they will print, and say what needs fixing.
import { VERSION } from './config.js';
import { Backend } from './api.js';
import { chapterOf, creditName } from './recipe.js';
import { chapterChoices } from './categories.js';
import { makePreview } from './recipeform.js';
import { startLogin, cleanAddress } from './login.js';
import { el, profileUrl } from './layout.js';
import { readGroups, drawReadBar } from './readbar.js';
import { makeChecklist, written } from './checklist.js';

const $ = (id) => document.getElementById(id);
const backend = new Backend();
const preview = makePreview($('Pages'), el('div')); // the notes about fit and photo size are for the editors
const KEY = 'cookbook-proofreader'; // the sign-in, kept in this tab through a reload
const OPEN = 'cookbook-proof-open'; // the recipe to come back to after signing in again
const MAX_ASK = 300; // one question for the member. Must match MAX_ASK in apps-script/Code.gs
const draftKey = (id) => `cookbook-proof-notes-${member}-${id}`; // each person's own, on a shared computer

let session = '';
let member = '';
let recipes = [];
let open = null; // { id, version, proofId }
let turn = 0;
let sending = false;

/** This tab's storage. Without it the page still works, but a reload forgets. */
const keep = (key, value) => { try { if (value) sessionStorage.setItem(key, value); else sessionStorage.removeItem(key); } catch { /* not kept */ } };
const kept = (key) => { try { return sessionStorage.getItem(key) || ''; } catch { return ''; } };

function say(text, tone = 'gold') {
  $('Message').hidden = !text;
  $('Message').className = `banner ${tone}`;
  $('Message').textContent = text;
}

function show(part) {
  for (const id of ['Sign-in', 'List', 'Recipe']) $(id).hidden = id !== part;
  $('Signed-in').hidden = !session;
  $('Who').textContent = session ? `Signed in as ${member}` : '';
}

function forget() {
  session = '';
  member = '';
  keep(KEY, '');
}

async function call(action, payload = {}) {
  const used = session;
  try {
    return await backend.call(action, { ...payload, session });
  } catch (error) {
    if (error.code === 'signed-out' && used === session) {
      keep(OPEN, open?.id);
      forget();
      show('Sign-in');
      window.scrollTo({ top: 0 });
      say('Your sign-in has ended. Please sign in again. Anything you typed is kept in this tab.', 'red');
    }
    throw error;
  }
}

const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/** A steady order that is different for each person, so the first volunteers don't all start with the same recipe. */
function mix(text) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  return (n ^ (n >>> 13)) >>> 0;
}

const editedSince = (r) => r.mine && r.mine.version < r.version;

/** What this person still has to read: recipes with the fewest readers first. */
const todo = () => recipes.filter((r) => !r.mine || editedSince(r))
  .sort((a, b) => a.people - b.people || mix(member + a.id) - mix(member + b.id));

function drawList() {
  const line = (r, note) => {
    const item = el('li');
    const button = el('button', 'btn btn-link', r.title);
    button.type = 'button';
    button.addEventListener('click', () => openRecipe(r.id));
    item.append(button, el('span', '', `from ${creditName(r.contributor)}`), el('span', '', note));
    return item;
  };
  const people = (r) => (r.people ? `read by ${r.people} ${r.people === 1 ? 'person' : 'people'}` : 'not read yet');
  drawReadBar($('Reading'), readGroups(recipes.map((r) => r.people)));
  const left = todo();
  const done = recipes.filter((r) => !left.includes(r)).sort((a, b) => a.title.localeCompare(b.title, 'en'));
  $('Todo').replaceChildren(...left.map((r) => line(r, editedSince(r) ? 'edited since you checked it' : people(r))));
  $('Done').replaceChildren(...done.map((r) => line(r, `you said ${r.mine.ok ? 'it looks good' : 'it needs fixing'} · ${people(r)}`)));
  $('Done-title').hidden = !done.length;
  $('Progress').textContent = !recipes.length ? 'No recipes are ready for proofreading yet. Please come back later.'
    : left.length ? `You have checked ${done.length} of ${recipes.length} recipes.`
      : `You have checked all ${recipes.length} recipes. Thank you!`;
}

const checklist = makeChecklist($('Checklist'), { hint: 'Question for the member (optional)', name: 'Ask', max: MAX_ASK });

function keepDraft() {
  if (!open) return;
  const draft = { notes: $('Notes').value, ticks: checklist.map((c) => c.tick.checked), asks: checklist.map((c) => c.box.value) };
  keep(draftKey(open.id), draft.notes || draft.ticks.some(Boolean) || draft.asks.some(Boolean) ? JSON.stringify(draft) : '');
}

function fillDraft(text) {
  let draft = {};
  try { draft = JSON.parse(text || '{}'); } catch { draft = { notes: text }; } // notes kept before 0.8.6
  if (!draft || typeof draft !== 'object') draft = { notes: text };
  $('Notes').value = draft.notes ?? '';
  checklist.forEach((c, i) => { c.tick.checked = Boolean(draft.ticks?.[i]); c.box.value = draft.asks?.[i] ?? ''; });
}

/** True once the list is on the page. A recipe that is open stays open until then. */
async function openList() {
  turn += 1;
  const mine = turn;
  $('Retry').hidden = true;
  say('Opening the list…');
  try {
    const got = await call('proofList');
    if (mine !== turn) return false;
    open = null;
    keep(OPEN, '');
    recipes = got.recipes;
    member = got.id;
    drawList();
    show('List');
    window.scrollTo({ top: 0 });
    say('');
    return true;
  } catch (error) {
    if (mine === turn && session) {
      say(error.message, 'red');
      window.scrollTo({ top: 0 });
      $('Retry').hidden = !$('List').hidden || !$('Recipe').hidden;
    }
    return false;
  }
}

function showChecks(checks) {
  $('Others').hidden = !checks.length;
  $('Others').replaceChildren(el('h3', '', 'Checks of this recipe so far'), ...[...checks].reverse().map((c) => {
    const item = el('div', `banner proof ${c.ok ? 'green' : 'gold'}`);
    item.append(el('strong', '', `${c.by}, ${day(c.at)}: ${c.ok ? 'looks good' : 'needs fixing'}${c.version < open.version ? ' (edited since)' : ''}`));
    if (c.text) item.append(el('div', 'sent-text', c.text));
    if (c.questions) item.append(el('div', 'sent-text', `For the member:\n${c.questions}`));
    return item;
  }));
}

async function openRecipe(id) {
  if (sending) return;
  turn += 1;
  const mine = turn;
  say('Opening the pages…');
  try {
    const got = await call('proofOpen', { id });
    if (mine !== turn) return;
    open = { id, version: got.version, proofId: crypto.randomUUID() };
    keep(OPEN, id);
    $('Title').textContent = `“${got.submission.recipe.title}”, from ${creditName(got.submission.contributor)}`;
    $('Chapter').textContent = `The recipe is in the right chapter. This one is in “${chapterOf(got.submission)}”. The chapters are: ${chapterChoices()}.`;
    const relative = got.submission.ancestor;
    $('Profile-box').hidden = !relative.wtId;
    $('Profile').textContent = `Open the profile of ${relative.name || relative.wtId} (new tab)`;
    if (relative.wtId) $('Profile').href = profileUrl(relative.wtId); else $('Profile').removeAttribute('href');
    fillDraft(kept(draftKey(id)));
    $('Problem').textContent = '';
    $('Sent').hidden = true;
    $('Check-form').hidden = true; // until the pages are there to read
    showChecks(got.checks);
    $('Pages').replaceChildren();
    show('Recipe');
    window.scrollTo({ top: 0 });
    $('Title').focus({ preventScroll: true });
    await preview(got.submission);
    if (mine !== turn) return;
    $('Check-form').hidden = false;
    say('');
  } catch (error) {
    if (mine !== turn || !session) return;
    if (error.code === 'not-found') await openList(); // it was taken back for changes, so it is not on the list now
    window.scrollTo({ top: 0 });
    say(error.message, 'red');
  }
}

async function send(good) {
  if (sending || !open) return;
  const { id, version, proofId } = open;
  const text = $('Notes').value.trim();
  $('Problem').textContent = '';
  const asks = written(checklist);
  if (!good && !text && !asks.length) {
    $('Problem').textContent = 'Say in the notes what needs fixing, or ask the member a question.';
    $('Notes').focus();
    return;
  }
  const parts = $('Check-form').querySelectorAll('button, textarea, input');
  for (const part of parts) part.disabled = true;
  $('Back').disabled = true;
  sending = true;
  try {
    const got = await call('proofSend', { id, version, proofId, good, text, questions: asks });
    keep(draftKey(id), '');
    fillDraft('');
    const r = recipes.find((x) => x.id === id);
    if (r) Object.assign(r, { people: new Set(got.checks.map((c) => c.by.toLowerCase())).size, version: got.version, mine: { ok: good, version } });
    showChecks(got.checks);
    $('Check-form').hidden = true;
    $('Sent-text').textContent = `Thank you! Your check is saved: ${good ? 'looks good' : 'needs fixing'}${text && good ? ', with your notes' : ''}.${asks.length ? ` Your ${asks.length === 1 ? 'question is' : 'questions are'} on the member’s list.` : ''}${got.edited ? ' An editor changed this recipe while you were reading, so please open it once more.' : ''}`;
    $('Next').textContent = todo().some((x) => x.id !== id) ? 'Next recipe' : 'Back to the list';
    $('Sent').hidden = false;
    $('Next').focus();
  } catch (error) {
    $('Problem').textContent = error.message;
  } finally {
    sending = false;
    for (const part of parts) part.disabled = false;
    $('Back').disabled = false;
  }
}

function next() {
  const [first] = todo().filter((r) => r.id !== open?.id);
  if (first) openRecipe(first.id); else openList();
}

async function begin() {
  const authcode = new URL(location.href).searchParams.get('authcode');
  if (authcode) {
    history.replaceState(null, '', cleanAddress(location.href)); // the code works once
    say('Signing in…');
    try {
      const got = await backend.call('login', { authcode, role: 'proofreader' });
      session = got.session;
      member = got.id;
      keep(KEY, JSON.stringify({ session, id: member }));
    } catch (error) {
      forget();
      show('Sign-in');
      say(error.message, 'red');
      return;
    }
  } else {
    try { ({ session = '', id: member = '' } = JSON.parse(kept(KEY) || '{}')); } catch { /* sign in again */ }
  }
  if (!session) { show('Sign-in'); return; }
  await openFirst();
}

/** The list, or the recipe that was open before a reload or a new sign-in. */
async function openFirst() {
  const back = kept(OPEN);
  if (await openList()) {
    if (recipes.some((r) => r.id === back)) openRecipe(back);
  } else keep(OPEN, back);
}

$('Footer').textContent = `Version ${VERSION} · Created by Robinson-27225`;
$('WikiTree-sign-in').addEventListener('click', () => startLogin());
$('Sign-out').addEventListener('click', async () => {
  const old = session;
  forget();
  keep(OPEN, '');
  try { await backend.call('logout', { session: old }); } catch { /* it also ends by itself */ }
  location.reload();
});
$('Back').addEventListener('click', openList);
$('Retry').addEventListener('click', openFirst);
$('Next').addEventListener('click', next);
$('Check-form').addEventListener('input', keepDraft);
$('Check-form').addEventListener('submit', (e) => e.preventDefault());
$('Good').addEventListener('click', () => send(true));
$('Fix').addEventListener('click', () => send(false));
begin();
