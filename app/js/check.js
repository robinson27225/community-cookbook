// The final check: a member opens their private link, sees their finished pages, and says if they are right.
import { VERSION } from './config.js';
import { Backend } from './api.js';
import { chapterOf, creditName } from './recipe.js';
import { chapterChoices } from './categories.js';
import { makePreview } from './recipeform.js';
import { el } from './layout.js';
import { makeChecklist, written } from './checklist.js';

const $ = (id) => document.getElementById(id);
const backend = new Backend();
const preview = makePreview($('Pages'), el('div')); // the notes about fit and photo size are for the editors
const checklist = makeChecklist($('Checklist'), { hint: 'What to fix (optional)', name: 'Line', max: 300 });
let link = null; // { id, key }, from the address
let version = 0;
let closed = false;
let asked = []; // our questions: { text, reply, box }

const readLink = () => {
  const [, id, key] = location.hash.match(/^#([\w-]+)\.([\w-]+)$/) ?? [];
  return id ? { id, key } : null;
};

function say(text, tone = 'gold') {
  $('Message').hidden = !text;
  $('Message').className = `banner ${tone}`;
  $('Message').textContent = text;
}

function showSent(answer, replied = 0) {
  $('Sent').hidden = !answer;
  if (!answer) return;
  const day = new Date(answer.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('Sent').className = 'banner green sent-text';
  $('Sent').textContent = answer.ok ? `Thank you! On ${day}, you told us that everything looks good.${replied ? ' We have your answers, too.' : ''}${closed ? '' : ' If you spot something later, you can still send it here.'}` : `Thank you! We received this on ${day}:\n${answer.text}${closed ? '' : '\nIf there is more, you can send it here.'}`;
}

function openFix(show) {
  $('Fix-form').hidden = !show;
  $('Fix').setAttribute('aria-expanded', String(show));
}

/** Our questions, each with a box for the reply. A reply sent earlier is there to read or change. */
function showQuestions(list) {
  asked = list.map((q, i) => {
    const label = el('label', 'form-label fw-bold', q.text);
    const box = el('textarea', 'form-control mb-3');
    label.htmlFor = `Reply-${i}`;
    box.id = `Reply-${i}`;
    box.rows = 2;
    box.maxLength = 2000;
    box.value = q.reply;
    box.disabled = closed;
    return { ...q, label, box };
  });
  $('Ask').hidden = !asked.length;
  $('Ask-note').hidden = !asked.length;
  $('Ask').querySelector('h3').textContent = asked.length === 1 ? 'We have a question for you' : 'We have some questions for you';
  $('Ask-list').replaceChildren(...asked.flatMap((q) => [q.label, q.box]));
}

async function send(good) {
  const buttons = $('Answer').querySelectorAll('button');
  $('Problem').textContent = '';
  const fixes = [...written(checklist), $('Fix-text').value.trim()].filter(Boolean).join('\n');
  if (good && fixes) {
    openFix(true);
    $('Problem').textContent = 'You typed something that needs fixing, but it hasn’t been sent. Choose Send, or empty what you typed first.';
    return;
  }
  const empty = asked.find((q) => !q.box.value.trim());
  if (good && empty) {
    $('Problem').textContent = `Please answer our ${asked.length === 1 ? 'question' : 'questions'} first. If you don’t know, write “not sure”.`;
    empty.box.focus();
    return;
  }
  const replies = asked.filter((q) => q.box.value.trim() && q.box.value.trim() !== q.reply).map((q) => ({ q: q.text, a: q.box.value.trim() }));
  for (const b of buttons) b.disabled = true;
  try {
    const { answer } = await backend.call('answerCheck', { ...link, version, good, text: good ? '' : fixes, replies });
    for (const q of asked) q.reply = q.box.value.trim();
    showSent(answer, replies.length);
    $('Fix-text').value = '';
    for (const c of checklist) c.box.value = '';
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
    $('Chapter').textContent = `The chapter: your recipe is in “${chapterOf(sub)}”. The chapters are: ${chapterChoices()}.`;
    $('Answer').hidden = closed;
    for (const c of checklist) c.box.hidden = closed;
    $('Closed').hidden = !closed;
    showQuestions(got.questions ?? []); // a storage script from before 0.8.5 sends none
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
