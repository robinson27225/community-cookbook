// The final check: a member opens their private link, sees their finished pages, and says if they are right.
import { VERSION } from './config.js';
import { Backend } from './api.js';
import { creditName } from './recipe.js';
import { makePreview } from './recipeform.js';
import { el } from './layout.js';

const $ = (id) => document.getElementById(id);
const backend = new Backend();
const preview = makePreview($('Pages'), el('div')); // the notes about fit and photo size are for the editors
let link = null; // { id, key }, from the address
let version = 0;
let closed = false;

const readLink = () => {
  const [, id, key] = location.hash.match(/^#([\w-]+)\.([\w-]+)$/) ?? [];
  return id ? { id, key } : null;
};

function say(text, tone = 'gold') {
  $('Message').hidden = !text;
  $('Message').className = `banner ${tone}`;
  $('Message').textContent = text;
}

function showSent(answer) {
  $('Sent').hidden = !answer;
  if (!answer) return;
  const day = new Date(answer.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('Sent').className = 'banner green sent-text';
  $('Sent').textContent = answer.ok ? `Thank you! On ${day}, you told us that everything looks good.${closed ? '' : ' If you spot something later, you can still send it here.'}` : `Thank you! We received this on ${day}:\n${answer.text}${closed ? '' : '\nIf there is more, you can send it here.'}`;
}

function openFix(show) {
  $('Fix-form').hidden = !show;
  $('Fix').setAttribute('aria-expanded', String(show));
}

async function send(good) {
  const buttons = $('Answer').querySelectorAll('button');
  $('Problem').textContent = '';
  if (good && $('Fix-text').value.trim()) {
    openFix(true);
    $('Problem').textContent = 'You typed something that needs fixing, but it hasn’t been sent. Choose Send, or empty the box first.';
    return;
  }
  for (const b of buttons) b.disabled = true;
  try {
    const { answer } = await backend.call('answerCheck', { ...link, version, good, text: good ? '' : $('Fix-text').value });
    showSent(answer);
    $('Fix-text').value = '';
    openFix(false);
    $('Sent').scrollIntoView({ block: 'center' });
  } catch (error) {
    $('Problem').textContent = error.message;
  } finally {
    for (const b of buttons) b.disabled = false;
  }
}

async function begin() {
  link = readLink();
  if (!link) { say('This page opens from the private link in our email. Check that you copied all of the link.', 'red'); return; }
  try {
    const got = await backend.call('check', link);
    const sub = got.submission;
    version = got.version;
    closed = got.closed;
    $('Hello').textContent = `Hello ${creditName({ ...sub.contributor, credit: 'first' })}! Here is “${sub.recipe.title}”, as it will be printed in the WikiTree Community Cookbook.`;
    $('Answer').hidden = closed;
    $('Closed').hidden = !closed;
    showSent(got.answer);
    $('Check').hidden = false;
    await preview(sub);
    say('');
  } catch (error) {
    $('Check').hidden = true;
    say(error.message, 'red');
  }
}

$('Footer').textContent = `Version ${VERSION} · Created by Robinson-27225`;
$('Good').addEventListener('click', () => send(true));
$('Fix').addEventListener('click', () => { openFix($('Fix-form').hidden); if (!$('Fix-form').hidden) $('Fix-text').focus(); });
$('Fix-form').addEventListener('submit', (e) => { e.preventDefault(); send(false); });
window.addEventListener('hashchange', () => location.reload());
begin();
