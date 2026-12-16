// The member's submit page.
import { VERSION, EDITION, HELP_URL } from './config.js';
import { WikiTree } from './wikitree.js';
import { checkLogin, showLogin } from './login.js';
import { Backend } from './api.js';
import { cleanWikiTreeId, isWikiTreeId, relationshipFor, displayName } from './people.js';
import { classify, printableAncestor, readable, FACTS, FACT_LABELS, PRINTABLE_TYPES } from './privacy.js';
import { blankSubmission, problems, photosToSend, CONSENTS, CREDIT_STYLES, TERMS_VERSION, RECIPE_CAP, progress } from './recipe.js';
import { recipeFields, makePreview, debounce } from './recipeform.js';
import { loadDraft, saveDraft, clearDraft, remember, recall } from './draft.js';
import { el, profileUrl } from './layout.js';
import { countryList, countryName, countryFromPlace } from './countries.js';

const $ = (id) => document.getElementById(id);
const SENT = 'cookbook-sent';
const wt = new WikiTree();
const backend = new Backend();

let user = null;
let sub = blankSubmission(EDITION);
let ancestorId = '';
let choices = { permission: false, include: {} };
let info = null; // the looked-up profile; never saved anywhere
let status = { open: false, message: '' };
let fitProblems = [];
let lookUpTurn = 0;
let suggested = '';
let suggestedCountry = '';
let sent = recall(SENT); // { id, token, title, ancestorId, choices } for revising
let revising = false;
let sending = false;

const preview = makePreview($('Preview'), $('Fit'));

const keepDraft = debounce(() => saveDraft({ sub: { ...sub, ancestor: { relationship: sub.ancestor.relationship, country: sub.ancestor.country } }, ancestorId, choices, revising }), 400);

const redraw = debounce(async () => {
  const result = await preview(sub);
  if (result) { fitProblems = result; showProblems(); }
}, 250);

function changed() {
  sub.ancestor = info
    ? printableAncestor(info, ancestorId, { ...choices, relationship: $('Relationship').value, country: $('Country').value })
    : { ...blankSubmission(EDITION).ancestor, relationship: $('Relationship').value.trim(), country: $('Country').value };
  keepDraft();
  redraw();
  showProblems();
}

function showProblems() {
  const list = [...problems(sub), ...fitProblems];
  if (!status.open && !$('Test-code').value) list.unshift(status.message);
  $('Problems').textContent = '';
  $('Problems').append(...list.map((text) => el('li', '', text)));
  $('Send').disabled = sending || list.length > 0;
  $('Send').textContent = revising ? 'Send my changes' : 'Send my recipe';
}

function fillMember() {
  $('Member-id').value = sub.contributor.wtId;
  $('Member-name').value = sub.contributor.name;
  $('Credit').value = sub.contributor.credit;
}

function fillConsents() {
  $('Consents').textContent = '';
  for (const [key, text] of Object.entries(CONSENTS)) {
    const box = el('div', 'form-check consent mb-2');
    const tick = el('input', 'form-check-input');
    tick.type = 'checkbox';
    tick.id = `consent-${key}`;
    tick.checked = sub.consents[key];
    tick.addEventListener('change', () => {
      sub.consents[key] = tick.checked;
      if (key === 'terms') sub.termsVersion = tick.checked ? TERMS_VERSION : '';
      changed();
    });
    const label = el('label', 'form-check-label', text);
    label.htmlFor = tick.id;
    box.append(tick, label);
    if (key === 'terms') {
      const read = el('a', 'd-block', 'Read the contributor terms (opens in a new tab)');
      read.href = 'terms.html';
      read.target = '_blank';
      read.rel = 'noopener';
      box.append(read);
    }
    $('Consents').append(box);
  }
}

/** Ticks given under earlier terms all have to be given again, and the terms box needs the current ones. */
function checkTerms() {
  const earlier = Boolean(sub.termsVersion) && sub.termsVersion !== TERMS_VERSION;
  const consents = blankSubmission(EDITION).consents;
  if (!earlier) for (const key of Object.keys(consents)) consents[key] = Boolean(sub.consents?.[key]);
  if (sub.termsVersion !== TERMS_VERSION) { consents.terms = false; sub.termsVersion = ''; }
  sub.consents = consents;
}

function fillAll() {
  checkTerms();
  fillMember();
  $('Ancestor-id').value = ancestorId;
  $('Relationship').value = sub.ancestor.relationship ?? '';
  $('Country').value = sub.ancestor.country ?? '';
  if ($('Country').value !== (sub.ancestor.country ?? '')) $('Country').value = '';
  recipeFields($('Recipe'), sub, changed, 'r', { listPhotos });
  fillConsents();
}

/** The relative's profile photos, offered only for someone who can be in the book. */
async function listPhotos() {
  if (!info) throw new Error('Look up your ancestor or relative first (step 2).');
  if (!PRINTABLE_TYPES.includes(info.type)) throw new Error('Photos can only come from the profile of a relative who has died.');
  return wt.getPhotos(ancestorId, Boolean(user));
}

// ---- the ancestor panel: what you can see, and what will be printed ----

function check(id, text, checked, onChange) {
  const box = el('div', 'form-check');
  const tick = el('input', 'form-check-input');
  tick.type = 'checkbox';
  tick.id = id;
  tick.checked = checked;
  tick.addEventListener('change', () => onChange(tick.checked));
  const label = el('label', 'form-check-label', text);
  label.htmlFor = id;
  box.append(tick, label);
  return box;
}

function message(text, tone = 'gold') {
  $('Ancestor').textContent = '';
  $('Ancestor').append(el('div', `banner ${tone} mb-0`, text));
}

function showAncestor() {
  const box = $('Ancestor');
  box.textContent = '';
  if (!info) return;
  const hiddenHelp = user
    ? `You are logged in as ${user.name}. This profile may be private to you: ask its manager to add you to its Trusted List.`
    : 'You are logged out. Use the Apps button at the top to log in, then look them up again.';
  const link = el('a', 'small', `Open ${ancestorId} on WikiTree`);
  link.href = profileUrl(ancestorId);
  link.target = '_blank';
  link.rel = 'noopener';

  // Someone who can't be in the book: say why, and show none of their details.
  if (!PRINTABLE_TYPES.includes(info.type)) {
    box.append(el('div', 'banner red', info.type === 'living'
      ? `The cookbook is for relatives who have died. WikiTree lists ${ancestorId} as living, or does not yet say they have died. Please choose someone else.`
      : `WikiTree doesn’t show whether ${ancestorId} has died, so they can’t be included yet. ${hiddenHelp} Or choose someone else.`), link);
    return;
  }

  if (FACTS.some((f) => info.screen[f])) {
    box.append(el('p', 'mb-1 fw-bold', 'What WikiTree shows you'));
    const list = el('dl', 'row who-card mb-2');
    for (const f of FACTS) {
      if (!info.screen[f]) continue;
      const value = el('dd', 'col-8 mb-0', info.screen[f]);
      if (info.privateOnly.includes(f)) value.append(el('span', 'only-you', 'only you can see this'));
      list.append(el('dt', 'col-4', FACT_LABELS[f]), value);
    }
    box.append(list);
  } else {
    box.append(el('div', 'banner gold', `WikiTree returned no details for ${ancestorId}. ${hiddenHelp}`));
  }
  box.append(link);

  const rules = el('div', 'banner mt-2 mb-0');
  box.append(rules);
  if (info.type === 'public') {
    rules.classList.add('green');
    rules.append(el('div', '', 'This is a public profile of someone who has died. Their name, dates, places, and a code linking to the profile will be printed.'));
    return;
  }
  rules.classList.add('gold');
  rules.append(el('div', 'mb-2', 'Parts of this profile are private. Only what a logged-out visitor can see will be printed, unless you have permission for more.'));
  rules.append(check('Permission', 'I have permission to publish more details about this person.', choices.permission, (on) => { choices.permission = on; showAncestor(); changed(); }));
  if (choices.permission && info.privateOnly.length) {
    rules.append(el('div', 'mt-2 mb-1', 'Also print:'));
    for (const f of info.privateOnly) {
      rules.append(check(`include-${f}`, `${FACT_LABELS[f]}: ${info.screen[f]}`, Boolean(choices.include[f]), (on) => { choices.include[f] = on; changed(); }));
    }
  }
}

async function lookUp() {
  const id = cleanWikiTreeId($('Ancestor-id').value);
  $('Ancestor-id').value = id;
  if (id !== ancestorId) {
    choices = { permission: false, include: {} };
    if (ancestorId) { $('Relationship').value = ''; setCountry('', ''); } // they described the other person
  }
  ancestorId = id;
  info = null;
  changed();
  if (!isWikiTreeId(id)) { message('Enter a WikiTree ID such as Smith-123, or paste the profile address.'); return; }
  const turn = ++lookUpTurn;
  message('Looking them up…');
  try {
    const found = await wt.lookUp(id, Boolean(user));
    if (turn !== lookUpTurn) return;
    if (!found.found) { message(`WikiTree has no profile for ${id}, or it cannot be seen. Check the ID${user ? '' : ', or log in with the Apps button'}.`, 'red'); return; }
    info = classify(found.memberView, found.publicView);
    showAncestor();
    changed();
    if (PRINTABLE_TYPES.includes(info.type)) suggestCountry();
    if (PRINTABLE_TYPES.includes(info.type)) await suggestRelationship(readable(found.memberView) ? found.memberView : found.publicView, turn);
  } catch (error) {
    if (turn === lookUpTurn) message(error.message || 'WikiTree could not be reached.', 'red');
  }
}

/** Choose a flag, and say where the suggestion came from (or nothing, when the member chose it themselves). */
function setCountry(code, note) {
  $('Country').value = code;
  suggestedCountry = note ? code : '';
  $('Country-help').textContent = note || 'Choose the country their family is from. We suggest one from their birthplace when we can.';
}

/** Suggest a flag from the places that will be printed (what a logged-out visitor sees), unless the member picked one. */
function suggestCountry() {
  const field = $('Country');
  if (field.value && field.value !== suggestedCountry) return;
  const fromBirth = countryFromPlace(info.open.birthPlace);
  const code = fromBirth || countryFromPlace(info.open.deathPlace);
  if (code) setCountry(code, `Suggested from their ${fromBirth ? 'birthplace' : 'death place'}: ${countryName(code)}. Change it if their family is from somewhere else.`);
  else setCountry('', '');
  changed();
}

async function suggestRelationship(target, turn) {
  const member = cleanWikiTreeId($('Member-id').value);
  if (!target || !isWikiTreeId(member)) return;
  const field = $('Relationship');
  const typed = () => field.value && field.value !== suggested;
  if (typed()) return;
  try {
    let word = '';
    // Five generations cover most recipes and answer quickly. Go further only when they are not there.
    for (const generations of [5, 10]) {
      const people = await wt.getAncestors(member, Boolean(user), generations);
      if (turn !== lookUpTurn || typed()) return;
      word = relationshipFor(people, member, target);
      if (word) break;
    }
    suggested = word;
    field.value = word;
    changed();
  } catch { /* the member can type it */ }
}

// ---- sending ----

async function send(event) {
  event.preventDefault();
  if (sending || $('Send').disabled) return;
  sending = true;
  showProblems();
  const result = $('Send-result');
  result.className = 'mt-2';
  result.textContent = 'Sending…';
  try {
    const answer = await backend.call('submit', {
      submission: { ...sub, photos: photosToSend(sub.photos) },
      id: revising ? sent?.id : undefined,
      token: revising ? sent?.token : undefined,
      trap: $('Website').value,
      code: $('Test-code').value || undefined,
    });
    sent = { id: answer.id, token: answer.token, title: sub.recipe.title, ancestorId, choices };
    remember(SENT, sent);
    await clearDraft();
    result.textContent = '';
    resetForm();
    showSent('Thank you! Your recipe has been sent.');
    readStatus(); // count this one on the progress bar
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    result.className = 'mt-2 banner red';
    result.textContent = error.message;
  } finally {
    sending = false;
    showProblems();
  }
}

function showSent(lead = '') {
  const box = $('Sent');
  box.hidden = !sent;
  if (!sent) return;
  box.textContent = '';
  box.append(el('div', '', `${lead} “${sent.title}” is saved with the cookbook team. ${status.open ? 'You can revise it from this browser until recipes close.' : ''}`.trim()));
  if (status.open || $('Test-code').value) {
    const button = el('button', 'btn btn-secondary btn-sm mt-2', 'Load it to make changes');
    button.type = 'button';
    button.addEventListener('click', loadSent);
    box.append(button);
  }
}

async function loadSent() {
  try {
    const answer = await backend.call('mine', { id: sent.id, token: sent.token });
    sub = { ...blankSubmission(EDITION), ...answer.submission };
    sub.contributor.loggedInAs = user?.name ?? '';
    ancestorId = sent.ancestorId ?? sub.ancestor.wtId;
    choices = sent.choices ?? { permission: false, include: {} };
    revising = true;
    info = null;
    fillAll();
    const loseDetails = !user && sub.ancestor.permission;
    $('Sent').textContent = `Your recipe is loaded below. Make your changes, then choose “Send my changes”.${loseDetails ? ' Log in with the Apps button first: you included private details, and they drop out if you send while logged out.' : ''}`;
    if (ancestorId) await lookUp();
    else changed();
  } catch (error) {
    $('Sent').textContent = error.message;
  }
}

function resetForm() {
  const contributor = sub.contributor;
  sub = blankSubmission(EDITION);
  sub.contributor = contributor;
  ancestorId = '';
  info = null;
  suggested = '';
  revising = false;
  choices = { permission: false, include: {} };
  fillAll();
  $('Ancestor').textContent = '';
  fitProblems = [];
  redraw();
}

function showProgress(received) {
  const box = $('Progress');
  box.hidden = !Number.isInteger(received);
  if (box.hidden) return;
  const { text, percent } = progress(received);
  $('Progress-text').textContent = text;
  $('Progress-bar').style.width = `${percent}%`;
  $('Progress-meter').setAttribute('aria-valuemax', String(RECIPE_CAP));
  $('Progress-meter').setAttribute('aria-valuenow', String(Math.min(received, RECIPE_CAP)));
}

async function readStatus() {
  const banner = $('Status');
  try {
    const answer = await backend.call('status');
    const open = answer.open;
    const text = open
      ? `Recipes are open until ${niceDate(answer.closes)} at 5 PM ET. One recipe for each member, and the first edition is planned for ${RECIPE_CAP}.`
      : answer.early
        ? `Recipes open on ${niceDate(answer.opens)}. You can prepare yours now: it is kept in this browser.`
        : `Recipes for the ${EDITION} edition closed on ${niceDate(answer.closes)} at 5 PM ET.`;
    status = { open, message: open ? '' : text };
    showProgress(answer.received);
    banner.className = `banner ${open ? 'green' : 'gold'}`;
    banner.textContent = text;
  } catch (error) {
    status = { open: false, message: error.message };
    banner.className = 'banner red';
    banner.textContent = error.message;
  }
}

function niceDate(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

async function start() {
  $('Footer').append(`Version ${VERSION} · Created by `);
  const maker = el('a', '', 'Robinson-27225');
  maker.href = profileUrl('Robinson-27225');
  const help = el('a', '', 'Help');
  help.href = HELP_URL;
  const terms = el('a', '', 'Contributor terms');
  terms.href = 'terms.html';
  $('Footer').append(maker, ' · ', help, ' · ', terms);
  for (const [value, text] of Object.entries(CREDIT_STYLES)) $('Credit').append(new Option(text, value));
  $('Country').append(new Option('No flag', ''), ...countryList().map(({ code, name }) => new Option(name, code)));
  $('Test-code-box').hidden = location.hash !== '#test';

  const login = await checkLogin(wt);
  user = login.user;
  showLogin($('Login'), user, wt, () => saveDraft({ sub: { ...sub, ancestor: { relationship: sub.ancestor.relationship, country: sub.ancestor.country } }, ancestorId, choices, revising }));
  $('Login-prompt').hidden = Boolean(user);
  if (login.problem) {
    $('Login-prompt').prepend(el('b', '', login.problem === 'expired' ? 'Your Apps login has expired. ' : 'The login did not work. Please try again. '));
  }

  const draft = await loadDraft();
  if (draft?.sub) {
    const blank = blankSubmission(EDITION);
    sub = { ...blank, ...draft.sub, ancestor: { ...blank.ancestor, ...draft.sub.ancestor } };
    ancestorId = draft.ancestorId ?? '';
    choices = draft.choices ?? choices;
    revising = Boolean(draft.revising && sent);
  }
  // A different member has logged in on this browser: the saved "you" belongs to the earlier one.
  const earlier = sub.contributor.loggedInAs;
  if (user && earlier && earlier !== user.name && sub.contributor.wtId === earlier) Object.assign(sub.contributor, { wtId: '', name: '' });
  sub.contributor.loggedInAs = user?.name ?? '';
  if (user && !sub.contributor.wtId) sub.contributor.wtId = user.name;
  fillAll();

  $('Member-id').addEventListener('change', () => { $('Member-id').value = cleanWikiTreeId($('Member-id').value); sub.contributor.wtId = $('Member-id').value; changed(); if (ancestorId) lookUp(); });
  $('Member-name').addEventListener('input', () => { sub.contributor.name = $('Member-name').value; changed(); });
  $('Credit').addEventListener('change', () => { sub.contributor.credit = $('Credit').value; changed(); });
  $('Look-up').addEventListener('click', lookUp);
  $('Ancestor-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookUp(); } });
  $('Relationship').addEventListener('input', changed);
  $('Country').addEventListener('change', () => { setCountry($('Country').value, ''); changed(); });
  $('Test-code').addEventListener('input', () => { showProblems(); showSent(); });
  $('Form').addEventListener('submit', send);
  $('Clear').addEventListener('click', async () => {
    if (!confirm('Clear the whole form? Anything not yet sent is removed from this browser.')) return;
    await clearDraft();
    resetForm();
    showSent();
  });

  await readStatus();
  showSent();
  changed();
  if (ancestorId) await lookUp();
  if (user && !sub.contributor.name) {
    try {
      const own = await wt.getProfile(sub.contributor.wtId, 'include');
      if (!sub.contributor.name && readable(own.person)) {
        sub.contributor.name = displayName(own.person);
        fillMember();
        changed();
      }
    } catch { /* the member can type it */ }
  }
}

start();
