// The team's preview: the approved pages of the book to look at, with nothing to edit.
import { VERSION } from './config.js';
import { Backend } from './api.js';
import { PRINTABLE_TYPES } from './privacy.js';
import { el, shareRecipe } from './layout.js';
import { planBook } from './book.js';
import { renderBook, thanksLines } from './bookview.js';
import { startLogin, cleanAddress } from './login.js';

const $ = (id) => document.getElementById(id);
const backend = new Backend();
const KEY = 'cookbook-editor-session'; // the editors' page uses the same sign-in, in this tab only
const AT_ONCE = 4; // photos loaded together

let session = '';
let member = '';

function say(text, tone = 'gold') {
  $('Message').hidden = !text;
  $('Message').className = `banner ${tone}`;
  $('Message').textContent = text;
}

function remember(got) {
  session = got?.session || '';
  member = got?.id || '';
  try {
    if (session) sessionStorage.setItem(KEY, JSON.stringify({ session, id: member })); else sessionStorage.removeItem(KEY);
  } catch { /* ask again next time */ }
  $('Who').textContent = session ? `Signed in as ${member}` : '';
  $('Signed-in').hidden = !session;
  $('Sign-in').hidden = Boolean(session);
}

const call = (action, payload = {}) => backend.call(action, { ...payload, session });

async function loadPhotos(subs) {
  const waiting = subs.flatMap((sub) => sub.photos);
  const total = waiting.length;
  let loaded = 0;
  const worker = async () => {
    for (let p = waiting.shift(); p; p = waiting.shift()) {
      p.data = (await call('photo', { fileId: p.fileId })).data;
      loaded += 1;
      say(`Loading photo ${loaded} of ${total}. This can take a few minutes…`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

async function open() {
  const stage = el('div', 'preview-stage');
  $('Retry').hidden = true;
  say('Opening the recipes…');
  try {
    const { rows } = await call('list');
    const { settings } = await call('settings');
    const wanted = rows.filter((r) => r.status !== 'excluded');
    // No living person but the contributor is shown, whatever a recipe's status says.
    const subs = wanted.filter((r) => r.status === 'approved' && PRINTABLE_TYPES.includes(r.submission.ancestor.profileType)).map((r) => r.submission);
    const later = wanted.length - subs.length;
    if (!subs.length) { say('No recipes are ready to look at yet. Please come back later.'); return; }
    await loadPhotos(subs);
    say('Laying out the pages…');
    document.body.append(stage);
    const shares = new Map();
    for (const sub of subs) shares.set(sub, await shareRecipe(stage, sub));
    const plan = planBook(subs, shares, { thanks: thanksLines(settings?.thanks).length > 0 });
    await renderBook(stage, plan, settings);
    const nodes = [...stage.children];
    $('print-root').replaceChildren(...nodes);
    document.body.classList.add('show-book');
    $('Count').textContent = `${subs.length} ${subs.length === 1 ? 'recipe' : 'recipes'}, ${plan.total} pages.${later ? ` ${later} more ${later === 1 ? 'is' : 'are'} still being worked on and not shown.` : ''}`;
    $('Jump').replaceChildren(new Option('Choose a recipe', ''));
    const seen = new Set();
    for (const [i, p] of plan.pages.entries()) {
      if (p.type !== 'story' || seen.has(p.sub)) continue;
      seen.add(p.sub);
      $('Jump').append(new Option(`${p.sub.recipe.title}, page ${p.number}`, i));
    }
    $('Jump').onchange = () => { if ($('Jump').value) nodes[$('Jump').value].scrollIntoView({ block: 'start' }); };
    $('About').hidden = false;
    say('');
  } catch (error) {
    if (error.code === 'signed-out') {
      remember(null);
      say('Your sign-in has ended. Please sign in again.', 'red');
    } else {
      say(error.message, 'red');
      $('Retry').hidden = false;
    }
  } finally {
    stage.remove();
  }
}

async function begin() {
  const authcode = new URL(location.href).searchParams.get('authcode');
  let kept = null;
  if (authcode) {
    history.replaceState(null, '', cleanAddress(location.href)); // the code works once
    say('Signing in…');
    try {
      kept = await backend.call('login', { authcode });
    } catch (error) {
      remember(null);
      say(error.message, 'red');
      return;
    }
  } else {
    try { kept = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { /* sign in again */ }
  }
  remember(kept);
  if (session) await open();
}

$('Footer').textContent = `Version ${VERSION} · Created by Robinson-27225`;
$('WikiTree-sign-in').addEventListener('click', () => startLogin());
$('Retry').addEventListener('click', open);
$('Sign-out').addEventListener('click', async () => {
  const old = session;
  remember(null);
  try { await backend.call('logout', { session: old }); } catch { /* it also ends by itself */ }
  location.reload();
});
$('Top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
const showTop = () => { $('Top').hidden = window.scrollY < 400; };
window.addEventListener('scroll', showTop, { passive: true });
showTop();
begin();
