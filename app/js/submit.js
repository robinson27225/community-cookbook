// The member's submit page.
import { VERSION, EDITION, HELP_URL, PROOFREAD_ENDS } from './config.js';
import { WikiTree, AncestorReader } from './wikitree.js';
import { checkLogin, showLogin } from './login.js';
import { Backend } from './api.js';
import { cleanWikiTreeId, isWikiTreeId, relationshipFor, displayName } from './people.js';
import { classify, printableAncestor, readable, FACTS, FACT_LABELS, PRINTABLE_TYPES } from './privacy.js';
import { blankSubmission, problems, photosToSend, CONSENTS, CREDIT_STYLES, TERMS_VERSION, RECIPE_CAP, progress } from './recipe.js';
import { recipeFields, makePreview, debounce } from './recipeform.js';
import { loadDraft, saveDraft, clearDraft, asideKey, remember, recall } from './draft.js';
import { el, profileUrl } from './layout.js';
import { renderCover } from './cover.js';
import { DEFAULT_SETTINGS } from './bookview.js';
import { drawReadBar } from './readbar.js';
import { countryList, countryName, countryFromPlace, currentFlag } from './countries.js';

const $ = (id) => document.getElementById(id);
const SENT = 'cookbook-sent-list';
const SENT_ONE = 'cookbook-sent'; // before 0.5.3 only the latest recipe was remembered
const wt = new WikiTree();
const backend = new Backend();

let user = null;
let sub = blankSubmission(EDITION);
let ancestorId = '';
let choices = { permission: false, include: {} };
let info = null; // the looked-up profile; never saved anywhere
let status = { known: false, closed: false, open: false, changesOpen: false, message: '', changesMessage: '', changesUntil: '' };
let fitProblems = [];
let lookUpTurn = 0;
let suggested = '';
let suggestedCountry = '';
let countryChosen = false; // the member picked the flag (or "No flag") themselves, so suggestions stop
let ancestors = null; // reads the member's ancestors, for the relationship
let sent = recall(SENT) ?? [recall(SENT_ONE)].filter((s) => s?.id); // [{ id, token, title, ancestorId, choices, ... }]
let revising = null; // the entry of `sent` being changed, or null for a new recipe
let version; // the version of that recipe this page loaded
let ticket = null; // { token, wtId }: this browser's key to a new recipe, kept before sending in case the answer is lost
let sending = false;
let loginProblem = ''; // said on the closed page too

const preview = makePreview($('Preview'), $('Fit'));

/** Members' own recipes, once new ones have closed: only for someone logged in, in the browser they sent it from. */
const mayChange = () => status.changesOpen && Boolean(user) && sent.length > 0;
const testing = () => location.hash === '#test'; // the team's test works while closed

/** Show the form while recipes are open. After that, show the cover and the news, and the form only for a change. */
function arrange() {
  const closed = status.closed && !testing();
  const form = status.known && (!closed || (mayChange() && Boolean(revising)));
  $('Work').hidden = !form;
  $('Lead').hidden = !form || closed;
  $('Closed').hidden = !closed || form;
  $('Sent').hidden = !sent.length || !status.known || (closed && !mayChange());
  $('Login').hidden = closed && !status.changesOpen;
  $('Login-prompt').hidden = closed || $('Login-prompt').dataset.off === 'yes';
  if (!closed) return;
  $('Progress').hidden = true;
  // What a member who sent a recipe can still do, and how.
  const say = !status.changesOpen || mayChange() ? '' // the green box with their recipe says it
    : !user ? `${loginProblem}Did you send a recipe? You can change it until ${status.changesUntil}. Log in with the Apps button at the top, in the browser you sent it from.`
      : `You are logged in as ${user.name}, but no recipe was sent from this browser. If you sent one, open this page in the browser you used then. You can change it until ${status.changesUntil}. For help, write to events@wikitree.com.`;
  $('Status').hidden = !say;
  $('Status').className = 'banner gold';
  $('Status').textContent = say;
}

/** The front of the printed cover, as on the Book tab without a picture. */
function drawClosed() {
  const size = { width: 12.25, height: 9.25, spine: 0, spineText: false };
  const cover = renderCover(DEFAULT_SETTINGS, size);
  const front = cover.querySelector('.front');
  front.querySelector('h1').replaceWith(el('div', 'cover-title', DEFAULT_SETTINGS.title)); // the page has its own headings
  cover.style.width = '6.125in';
  cover.replaceChildren(front);
  cover.setAttribute('aria-hidden', 'true');
  $('Cover').setAttribute('role', 'img');
  $('Cover').setAttribute('aria-label', `The front cover: ${DEFAULT_SETTINGS.title}. ${DEFAULT_SETTINGS.subtitle}`);
  $('Cover').replaceChildren(cover);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  $('Help-read').hidden = today > PROOFREAD_ENDS;
  $('Closed-title').textContent = `Submissions for the ${EDITION} edition are closed`;
}

/** What is kept in this browser: never the relative's details, which are looked up again. */
const draft = () => ({ sub: { ...sub, ancestor: { relationship: sub.ancestor.relationship, country: sub.ancestor.country } }, ancestorId, choices, countryChosen, revising: revising?.id ?? '', version, ticket });
const keepDraft = debounce(() => { if (!sending) saveDraft(draft()); }, 400);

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
  if (info && cleanWikiTreeId($('Ancestor-id').value) !== ancestorId) list.unshift('Press “Look up” for the new ID you typed in step 2.');
  const allowed = revising ? status.changesOpen : status.open;
  if (!allowed && !$('Test-code').value) list.unshift(revising ? status.changesMessage : status.message);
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
  $('Country').value = currentFlag(sub.ancestor.country);
  $('Relationship-help').textContent = '';
  recipeFields($('Recipe'), sub, changed, 'r', { listPhotos });
  fillConsents();
}

/** The relative's profile photos, offered only for someone who can be in the book. */
async function listPhotos() {
  if (!info) throw new Error('Look up your ancestor or relative first (step 2).');
  if (!PRINTABLE_TYPES.includes(info.type)) throw new Error('Photos can only come from the profile of a relative who has died.');
  // Without permission, offer only the photos a logged-out visitor can see, as with the printed details.
  const all = info.type === 'public' || choices.permission;
  const photos = await wt.getPhotos(ancestorId, Boolean(user) && all);
  if (!all) photos.note = 'Parts of this profile are private, so only photos anyone can see are listed. To see the rest, tick “I have permission to publish more details about this person” in step 2.';
  return photos;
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
  const turn = ++lookUpTurn; // any earlier look-up still on its way is now out of date
  const id = cleanWikiTreeId($('Ancestor-id').value);
  $('Ancestor-id').value = id;
  if (id !== ancestorId) {
    choices = { permission: false, include: {} };
    countryChosen = countryChosen && !ancestorId;
    if (ancestorId) { $('Relationship').value = ''; setCountry('', ''); } // they described the other person
  }
  ancestorId = id;
  info = null;
  $('Relationship-help').textContent = '';
  changed();
  if (!isWikiTreeId(id)) { message('Enter a WikiTree ID such as Smith-123, or paste the profile address.'); return; }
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
  if (countryChosen || ($('Country').value && $('Country').value !== suggestedCountry)) return;
  const fromBirth = countryFromPlace(info.open.birthPlace);
  const code = fromBirth || countryFromPlace(info.open.deathPlace);
  if (code) setCountry(code, `Suggested from their ${fromBirth ? 'birthplace' : 'death place'}: ${countryName(code)}. Change it if their family is from somewhere else.`);
  else setCountry('', '');
  changed();
}

/** Five generations (at most 63 people) are read at once. Going further back waits for a click each time. */
async function suggestRelationship(target, turn) {
  const member = cleanWikiTreeId($('Member-id').value);
  if (!target || !isWikiTreeId(member)) return;
  const field = $('Relationship');
  const help = $('Relationship-help');
  const stale = () => turn !== lookUpTurn || (field.value && field.value !== suggested);
  if (stale()) return;
  if (ancestors?.key !== member || ancestors.loggedIn !== Boolean(user)) ancestors = new AncestorReader(wt, member, Boolean(user));
  const reader = ancestors;

  const show = () => {
    const word = relationshipFor(reader.people, member, target);
    help.textContent = '';
    suggested = word;
    field.value = word;
    changed();
    if (word) return;
    if (reader.done) { help.textContent = 'We could not work this out from your tree. Please type it.'; return; }
    const more = el('button', 'btn btn-link btn-sm p-0 align-baseline', 'Look further back');
    more.type = 'button';
    more.addEventListener('click', async () => {
      more.disabled = true;
      more.textContent = 'Looking…';
      try {
        await reader.next();
        if (!stale()) show();
        else help.textContent = '';
      } catch (error) {
        help.textContent = `${error.message} You can type the relationship instead.`;
      }
    });
    help.append(`Not found among the ${reader.people.size} nearest people in your tree. Type it, or `, more, ' (up to 100 people at a time).');
  };

  try {
    if (!reader.people.size) await reader.next();
    if (!stale()) show();
  } catch { /* the member can type it */ }
}

// ---- sending ----

const newToken = () => crypto.randomUUID();

/** Keep the list of recipes sent from this browser, newest first. */
function rememberSent(entry) {
  sent = [entry, ...sent.filter((s) => s.id !== entry.id)];
  remember(SENT, sent);
}

async function send(event) {
  event.preventDefault();
  showProblems();
  if (sending || $('Send').disabled) return;
  sending = true;
  showProblems();
  $('Form').inert = true; // nothing can change between what is sent and what is remembered
  const result = $('Send-result');
  result.className = 'mt-2';
  result.textContent = 'Sending…';
  let done = false;
  try {
    if (!revising && ticket?.wtId !== sub.contributor.wtId) ticket = { token: newToken(), wtId: sub.contributor.wtId };
    const record = { title: sub.recipe.title, ancestorId, choices, countryChosen };
    await saveDraft(draft());
    const answer = await backend.call('submit', {
      submission: { ...sub, photos: photosToSend(sub.photos) },
      profileId: ancestorId, // for the storage script to check with WikiTree. Kept only if it will be printed
      id: revising?.id,
      token: revising ? revising.token : ticket.token,
      version: revising ? version : undefined,
      trap: $('Website').value,
      code: $('Test-code').value || undefined,
    });
    done = true;
    rememberSent({ id: answer.id, token: answer.token, ...record });
    ticket = null;
    await clearDraft();
    result.textContent = '';
    resetForm();
    showSent(`Thank you! “${record.title}” has been sent.`);
    readStatus(); // count this one on the progress bar
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    result.className = 'mt-2 banner red';
    result.textContent = error.message;
    if (!done && ['offline', 'unreadable', 'server'].includes(error.code)) result.textContent += ' Your recipe is still here. It is safe to send it again: it will not be counted twice.';
  } finally {
    sending = false;
    $('Form').inert = false;
    showProblems();
  }
}

function showSent(lead = '') {
  arrange();
  const box = $('Sent');
  if (!sent.length) return;
  box.textContent = '';
  if (lead) box.append(el('div', 'fw-bold', lead));
  const canChange = status.changesOpen || $('Test-code').value;
  box.append(el('div', '', `${sent.length === 1 ? 'This recipe is' : 'These recipes are'} saved with the cookbook team.${canChange ? ` You can make changes from this browser until ${status.changesUntil || 'recipes close'}.` : ''}`));
  for (const entry of sent) {
    const line = el('div', 'd-flex flex-wrap gap-2 align-items-center mt-2', `“${entry.title}”`);
    if (canChange) {
      const button = el('button', 'btn btn-secondary btn-sm', 'Load it to make changes');
      button.type = 'button';
      button.setAttribute('aria-label', `Load “${entry.title}” to make changes`);
      button.addEventListener('click', () => loadSent(entry));
      line.append(button);
    }
    box.append(line);
  }
}

async function loadSent(entry) {
  if (sending) return;
  const typed = sub.recipe.title || sub.recipe.story || sub.recipe.ingredients.length || sub.recipe.directions.length || sub.photos.length;
  const question = $('Work').hidden ? `This browser also has a recipe that was never sent${sub.recipe.title ? `, “${sub.recipe.title}”` : ''}. Replace it with “${entry.title}”?` : `Replace what is on the form now with “${entry.title}”?`;
  if (typed && !confirm(question)) return;
  $('Sent').textContent = 'Loading your recipe…';
  try {
    const answer = await backend.call('mine', { id: entry.id, token: entry.token });
    lookUpTurn += 1;
    sub = { ...blankSubmission(EDITION), ...answer.submission };
    sub.contributor.loggedInAs = user?.name ?? '';
    ancestorId = entry.ancestorId ?? sub.ancestor.wtId;
    choices = entry.choices ?? { permission: false, include: {} };
    countryChosen = entry.countryChosen ?? Boolean(sub.ancestor.country);
    revising = entry;
    version = answer.version;
    info = null;
    suggested = '';
    $('Send-result').className = 'mt-2';
    $('Send-result').textContent = '';
    fillAll();
    arrange();
    const loseDetails = !user && sub.ancestor.permission;
    $('Sent').textContent = `“${entry.title}” is loaded below. Make your changes, then choose “Send my changes”.${loseDetails ? ' Log in with the Apps button first: you included private details, and they drop out if you send while logged out.' : ''}`;
    if (ancestorId) await lookUp();
    else changed();
  } catch (error) {
    showSent();
    $('Sent').prepend(el('div', 'fw-bold', error.message));
  }
}

function resetForm() {
  const contributor = sub.contributor;
  lookUpTurn += 1; // a look-up still on its way must not fill the empty form
  sub = blankSubmission(EDITION);
  sub.contributor = contributor;
  ancestorId = '';
  info = null;
  suggested = '';
  revising = null;
  version = undefined;
  countryChosen = false;
  choices = { permission: false, include: {} };
  fillAll();
  setCountry('', '');
  $('Ancestor').textContent = '';
  fitProblems = [];
  redraw();
}

/** Put a saved form back. The relative's details are looked up again afterwards. */
function useDraft(saved) {
  const blank = blankSubmission(EDITION);
  sub = { ...blank, ...saved.sub, ancestor: { ...blank.ancestor, ...saved.sub.ancestor } };
  ancestorId = saved.ancestorId ?? '';
  choices = saved.choices ?? choices;
  countryChosen = saved.countryChosen ?? Boolean(sub.ancestor.country);
  // Before 0.5.3 a draft only said that it was a change to the one recipe remembered then.
  revising = (saved.revising === true ? sent[0] : sent.find((s) => s.id === saved.revising)) ?? null;
  version = saved.version;
  ticket = saved.ticket ?? null;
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
    // A storage script from before 0.5.4 has one closing date for everything.
    const changesOpen = answer.changesOpen ?? open;
    const changesClose = answer.changesClose ?? answer.closes;
    const later = changesClose > answer.closes;
    // Closes at midnight: CLOSING_TIME in Code.gs. "The end of" says which midnight.
    const changesUntil = `midnight ET at the end of ${niceDate(changesClose)}`;
    const text = open
      ? `Recipes are open until midnight ET at the end of ${niceDate(answer.closes)}. One recipe for each member, and the first edition is planned for ${RECIPE_CAP}.${later ? ` Once you have sent yours, you can change it until ${changesUntil}.` : ''}`
      : answer.early
        ? `Recipes open on ${niceDate(answer.opens)}. You can prepare yours now: it is kept in this browser.`
        : `Recipes for the ${EDITION} edition closed at midnight ET at the end of ${niceDate(answer.closes)}.${later && changesOpen ? ` If you sent one, you can change it until ${changesUntil}, in the browser you sent it from.` : ''}`;
    status = { known: true, closed: !open && !answer.early, open, changesOpen, message: open ? '' : text, changesMessage: answer.early ? text : `Changes closed at ${changesUntil}.`, changesUntil };
    showProgress(answer.received);
    drawReadBar($('Reading'), answer.reads);
    banner.hidden = false;
    banner.className = `banner ${open ? 'green' : 'gold'}`;
    banner.textContent = text;
    arrange();
  } catch (error) {
    status = { ...status, open: false, changesOpen: false, message: error.message, changesMessage: error.message, changesUntil: '' };
    banner.hidden = false;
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

  drawClosed();
  const login = await checkLogin(wt);
  user = login.user;
  showLogin($('Login'), user, wt, () => saveDraft(draft()));
  $('Login-prompt').dataset.off = user ? 'yes' : '';
  if (login.problem) {
    loginProblem = login.problem === 'expired' ? 'Your Apps login has expired. ' : 'The login did not work. Please try again. ';
    $('Login-prompt').prepend(el('b', '', loginProblem));
  }

  let saved = await loadDraft();
  // A different member has logged in on this browser: the form belongs to the earlier one. Keep it for them, and
  // bring back this member's own, if they left one.
  const earlier = saved?.sub?.contributor?.loggedInAs;
  if (user && earlier && earlier !== user.name) {
    const earlierForm = saved;
    await saveDraft(earlierForm, asideKey(earlier));
    saved = await loadDraft(asideKey(user.name));
    await clearDraft(asideKey(user.name));
    await clearDraft();
    const { recipe, photos } = earlierForm.sub;
    const started = earlierForm.ancestorId || photos?.length || recipe.title || recipe.story || recipe.ingredients.length || recipe.directions.length;
    $('Login-prompt').dataset.off = started ? '' : 'yes';
    $('Login-prompt').textContent = `The form ${earlier} left here is kept in this browser, and comes back when they log in.`;
  }
  if (saved?.sub) useDraft(saved);
  sub.contributor.loggedInAs = user?.name ?? '';
  if (user && !sub.contributor.wtId) sub.contributor.wtId = user.name;
  fillAll();

  $('Member-id').addEventListener('change', () => { $('Member-id').value = cleanWikiTreeId($('Member-id').value); sub.contributor.wtId = $('Member-id').value; changed(); if (ancestorId) lookUp(); });
  $('Member-name').addEventListener('input', () => { sub.contributor.name = $('Member-name').value; changed(); });
  $('Credit').addEventListener('change', () => { sub.contributor.credit = $('Credit').value; changed(); });
  $('Look-up').addEventListener('click', lookUp);
  $('Ancestor-id').addEventListener('input', showProblems);
  $('Ancestor-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookUp(); } });
  $('Relationship').addEventListener('input', changed);
  $('Country').addEventListener('change', () => { countryChosen = true; setCountry($('Country').value, ''); changed(); });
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
