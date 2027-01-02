// The editors' page: review recipes, then build the book.
import { VERSION } from './config.js';
import { Backend, BackendError } from './api.js';
import { photosToSend, RECIPE_CAP } from './recipe.js';
import { entries, filterEntries, sortEntries, nextSort, setSort, keptSort, checksFound, finalCheck, proofCheck, PROOF, FINAL, STATUSES, COLUMNS, DIRECTIONS, SORT_LEVELS, NOTHING_TO_CHECK } from './queue.js';
import { CATEGORIES } from './categories.js';
import { PRINTABLE_TYPES } from './privacy.js';
import { recipeFields, makePreview, debounce } from './recipeform.js';
import { el, recipePages, shareRecipe, profileUrl } from './layout.js';
import { planBook, MAX_PAGES_FOR_GUTTER } from './book.js';
import { renderBook, setPrintSize, DEFAULT_SETTINGS, thanksLines, notThanked } from './bookview.js';
import { readGroups, drawReadBar } from './readbar.js';
import { coverSize, renderCover, printWidth } from './cover.js';
import { FORMATS, printCost, minimumPrice, royalty } from './cost.js';
import { permissionsCsv } from './report.js';
import { preparePhoto } from './photos.js';
import { exactPageSize } from './pdfsize.js';
import { WikiTree } from './wikitree.js';
import { startLogin, cleanAddress } from './login.js';
import { countryList, currentFlag } from './countries.js';

const $ = (id) => document.getElementById(id);
const backend = new Backend();
const wt = new WikiTree();
const photoCache = new Map();

let session = ''; // the sign-in the storage script gave this tab, after WikiTree confirmed who it is
let member = ''; // their WikiTree ID
let code = ''; // the backup editor code, used only without a sign-in
let rows = [];
let open = null; // the row being edited: { id, version, status, notes, sub }
let built = null; // { plan, rows }
let coverArt = '';
let unsaved = false; // the recipe itself was edited (the status and notes are compared with the saved ones)
let saving = false;
let unsavedBook = false; // the book details were typed in and not saved
let openTurn = 0;

/** Anything on the form that a save would keep. */
const pending = () => Boolean(open) && (unsaved || $('Status-pick').value !== open.status || $('Notes').value !== open.notes || $('Questions').value !== open.questions);

const preview = makePreview($('Edit-preview'), $('Edit-fit'));
const redraw = debounce(() => open && preview(open.sub), 250);
const changed = () => { unsaved = true; redraw(); };

function say(text, tone = 'gold') {
  $('Message').hidden = !text;
  $('Message').className = `banner ${tone}`;
  $('Message').textContent = text;
}

async function call(action, payload = {}) {
  const used = session || code;
  if (!used) {
    signedOut();
    throw new BackendError('Your sign-in has ended. Please sign in again.', 'signed-out');
  }
  try {
    return await backend.call(action, session ? { ...payload, session } : { ...payload, code });
  } catch (error) {
    // A late answer to an earlier sign-in must not end the one that replaced it.
    if (['signed-out', 'bad-code'].includes(error.code) && used === (session || code)) signedOut();
    throw error;
  }
}

async function photoData(fileId) {
  if (!photoCache.has(fileId)) photoCache.set(fileId, (await call('photo', { fileId })).data);
  return photoCache.get(fileId);
}

async function withPhotos(submission) {
  const sub = structuredClone(submission);
  for (const p of sub.photos) p.data = await photoData(p.fileId);
  return sub;
}

const editFields = () => recipeFields($('Edit-recipe'), open.sub, changed, 'e', {
  listPhotos: async () => {
    const id = open.sub.ancestor.wtId;
    if (!id) throw new Error('This recipe has no relative’s ID to look for photos on.');
    return wt.getPhotos(id, false);
  },
});

// ---- the queue ----

const LIST_KEY = 'cookbook-editor-list'; // the sort and filters, kept in this tab through a reload
let sorts = []; // the columns to sort by, the most important first: { key, down }
const filterBoxes = () => [...document.querySelectorAll('[data-filter]')];

function readFilters() {
  return Object.fromEntries(filterBoxes().map((box) => [box.dataset.filter, box.value]));
}

const shortDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function drawQueue() {
  const all = entries(rows);
  const checkBox = document.querySelector('[data-filter="check"]');
  const want = checkBox.value;
  // A chosen check stays on the list after the last recipe with it is fixed, so the filter never changes by itself.
  const checks = checksFound(all);
  if (want && want !== NOTHING_TO_CHECK && !checks.includes(want)) checks.push(want);
  checkBox.replaceChildren(new Option('all', ''), new Option(NOTHING_TO_CHECK), ...checks.map((c) => new Option(c)));
  checkBox.value = want;

  const filters = readFilters();
  const filtered = Object.values(filters).some((v) => v.trim());
  const shown = sortEntries(filterEntries(all, filters), sorts);
  $('Queue').textContent = '';
  for (const entry of shown) {
    const line = el('tr');
    const title = el('button', 'btn btn-link p-0 text-start', entry.recipe);
    title.type = 'button';
    const first = el('td');
    first.append(title);
    const found = el('td');
    for (const f of entry.check) found.append(el('span', 'flag', f));
    line.append(first, el('td', '', entry.contributor), el('td', '', entry.relative), el('td', '', entry.chapter), el('td', '', entry.status), el('td', 'text-nowrap', shortDate(entry.updated)), found, el('td', '', entry.proof.text), el('td', '', entry.final));
    line.addEventListener('click', () => openRow(entry.row));
    $('Queue').append(line);
  }
  if (!shown.length) {
    const cell = el('td', '', rows.length ? 'No recipes match these filters.' : 'No recipes yet.');
    cell.colSpan = COLUMNS.length;
    const line = el('tr');
    line.append(cell);
    $('Queue').append(line);
  }
  for (const button of document.querySelectorAll('[data-sort]')) {
    const at = sorts.findIndex((s) => s.key === button.dataset.sort);
    button.closest('th').setAttribute('aria-sort', at < 0 ? 'none' : sorts[at].down ? 'descending' : 'ascending');
    button.dataset.place = at >= 0 && sorts.length > 1 ? at + 1 : '';
  }
  drawSorts();
  $('Clear').hidden = !filtered && !sorts.length;
  const counted = rows.filter((r) => r.status !== 'excluded');
  const received = counted.length;
  drawReadBar($('Reading'), readGroups(counted.map((r) => proofCheck(r).people)));
  $('Counts').textContent = [...(filtered ? [`Showing ${shown.length} of ${rows.length}`] : []), `${received} of ${RECIPE_CAP} recipes`, ...STATUSES.map((s) => `${s}: ${rows.filter((r) => r.status === s).length}`)].join(' · ');
  try { sessionStorage.setItem(LIST_KEY, JSON.stringify({ sorts, filters })); } catch { /* start fresh next time */ }
}

const columnName = (key) => document.querySelector(`[data-sort="${key}"]`).textContent;

/** The "Sort by, then by" choices. They are made once and then only updated, so the keyboard keeps its place. */
function setUpSorts() {
  for (let level = 0; level < SORT_LEVELS; level += 1) {
    const box = el('span', 'sort-level');
    const label = el('label', 'small', level ? 'then by' : 'Sort by');
    label.htmlFor = `Sort-${level}`;
    const pick = el('select', 'form-select form-select-sm');
    pick.id = `Sort-${level}`;
    pick.append(new Option(level ? 'nothing more' : 'order they arrived', ''), ...COLUMNS.map((key) => new Option(columnName(key), key)));
    pick.addEventListener('change', () => { sorts = setSort(sorts, level, pick.value); drawQueue(); });
    const turn = el('button', 'btn btn-secondary btn-sm');
    turn.type = 'button';
    turn.id = `Sort-turn-${level}`;
    turn.title = 'Turn this sort around';
    turn.addEventListener('click', () => { sorts = sorts.map((s, i) => (i === level ? { ...s, down: !s.down } : s)); drawQueue(); });
    box.append(label, pick, turn);
    $('Sorts').append(box);
  }
}

function drawSorts() {
  for (let level = 0; level < SORT_LEVELS; level += 1) {
    const now = sorts[level];
    const turn = $(`Sort-turn-${level}`);
    $(`Sort-${level}`).value = now?.key ?? '';
    $(`Sort-${level}`).parentElement.hidden = level > sorts.length; // the next choice appears once this one is made
    turn.hidden = !now;
    turn.textContent = now ? DIRECTIONS[now.key][now.down ? 1 : 0] : '';
  }
}

function setUpList() {
  setUpSorts();
  const fill = (key, values) => document.querySelector(`[data-filter="${key}"]`).append(new Option('all', ''), ...values.map((v) => new Option(v)));
  fill('chapter', CATEGORIES);
  fill('status', STATUSES);
  fill('proof', PROOF);
  fill('final', FINAL);
  try {
    const kept = JSON.parse(sessionStorage.getItem(LIST_KEY) || 'null');
    sorts = keptSort(kept?.sorts ?? kept?.sort); // one sort was kept before 0.7.1
    for (const box of filterBoxes()) {
      const value = kept?.filters?.[box.dataset.filter];
      if (!value) continue;
      if (box.dataset.filter === 'check') box.append(new Option(value)); // the real choices come with the recipes
      box.value = value;
    }
  } catch { /* start fresh */ }
  for (const box of filterBoxes()) box.addEventListener('input', drawQueue);
  for (const button of document.querySelectorAll('[data-sort]')) button.addEventListener('click', () => { sorts = nextSort(sorts, button.dataset.sort); drawQueue(); });
  $('Clear').addEventListener('click', () => {
    for (const box of filterBoxes()) box.value = '';
    sorts = [];
    drawQueue();
  });
}

async function loadList() {
  const answer = await call('list');
  rows = answer.rows.sort((a, b) => a.created.localeCompare(b.created));
  drawQueue();
  const again = open && rows.find((r) => r.id === open.id);
  if (again) showProofs(again); // new checks may have come in
  const damaged = answer.damaged ?? [];
  $('Damaged').hidden = !damaged.length;
  $('Damaged').textContent = damaged.length ? `Not shown, because their row in the sheet is damaged: ${damaged.map((d) => `row ${d.line} (${d.title || 'no title'}, ${d.contributorId || 'no ID'})`).join('; ')}. The numbered files in Drive are safe.` : '';
}

/** What an editor would notice about a recipe, to say what a reload brought in. */
const mark = (r) => JSON.stringify([r.version, r.status, r.questions, r.answers, r.proofs]);

/** Reload the list, and say on the page that it happened and what is different. */
async function reloadList() {
  const before = new Map(rows.map((r) => [r.id, mark(r)]));
  const button = $('Reload');
  button.disabled = true;
  button.textContent = 'Reloading…';
  $('Reloaded').textContent = '';
  try {
    await loadList();
    say('');
    const added = rows.filter((r) => !before.has(r.id)).length;
    const changes = rows.filter((r) => before.has(r.id) && before.get(r.id) !== mark(r)).length;
    const count = (n, word) => `${n} ${word} ${n === 1 ? 'recipe' : 'recipes'}`;
    const news = [...(added ? [count(added, 'new')] : []), ...(changes ? [count(changes, 'changed')] : [])].join(' and ') || 'nothing new';
    const now = open && rows.find((r) => r.id === open.id);
    const old = now && Number(now.version) > Number(open.version);
    $('Reloaded').textContent = `Reloaded at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}: ${news}.${old ? ' The recipe you have open was changed. Close it and open it again before you edit.' : ''}`;
  } catch (error) {
    $('Reloaded').textContent = `The list did not reload. ${error.message}`;
  } finally {
    button.disabled = false;
    button.textContent = 'Reload list';
  }
}

/** Keep the heights of the heading and the list's controls, so that what stays in view stacks without overlapping. */
function measureBars() {
  const set = () => {
    document.body.style.setProperty('--heading', `${document.querySelector('.app-header').offsetHeight}px`);
    document.body.style.setProperty('--controls', `${$('List-bar').offsetHeight}px`);
  };
  const watch = new ResizeObserver(set);
  watch.observe(document.querySelector('.app-header'));
  watch.observe($('List-bar'));
  set();
}

// ---- the final check ----

/** A member's private link. The key comes after the #, which browsers never send to a server. */
const checkLink = (row) => (row.checkKey ? `${new URL('check.html', location.href.split(/[?#]/)[0])}#${row.id}.${row.checkKey}` : '');

async function downloadLinks() {
  try {
    await loadList(); // a recipe that arrived since the page was opened must not be missed
    const list = rows.filter(checkLink).map((r) => ({ wtId: r.submission.contributor.wtId, name: r.submission.contributor.name, title: r.submission.recipe.title, status: r.status, link: checkLink(r) }));
    if (!list.length) throw new Error('There are no links yet.');
    download(new Blob([JSON.stringify(list, null, 1)], { type: 'application/json' }), 'cookbook-final-check-links.json');
    say(`Links for ${list.length} ${list.length === 1 ? 'recipe' : 'recipes'} are in your downloads. Each link opens that member’s pages without a sign-in, so keep the file private.${$('Damaged').hidden ? '' : ' Recipes with a damaged row are not in it.'}`);
  } catch (error) {
    say(error.message, 'red');
  }
}

async function copyLink() {
  const row = rows.find((r) => r.id === open.id);
  const link = row && checkLink(row);
  const result = $('Save-result');
  if (!link) { result.textContent = 'An excluded recipe has no link.'; return; }
  const title = row.submission.recipe.title;
  try {
    await navigator.clipboard.writeText(link);
    if (open?.id === row.id) result.textContent = `The private link for “${title}” is copied. It opens the pages as last saved.`;
  } catch {
    if (open?.id === row.id) result.textContent = `Copy this private link for “${title}”: ${link}`;
  }
}

function showAnswer(row) {
  const answers = row.answers ?? [];
  $('Answer').hidden = !answers.length;
  if (!answers.length) return;
  const now = finalCheck(row);
  $('Answer').className = `banner answer ${now === 'Looks good' ? 'green' : 'gold'}`;
  $('Answer').textContent = [`Final check: ${now.toLowerCase()}.`, ...answers.map((a) => `${shortDate(a.at)}: ${[a.ok ? 'Looks good.' : a.text, ...(a.replies ?? []).map((r) => `${r.q} → ${r.a}`)].filter(Boolean).join('\n')}`)].join('\n');
}

// ---- proofreading ----

/** Every check of this recipe, the newest first, with a button to mark its notes as done. */
function showProofs(row) {
  const proofs = [...(row.proofs ?? [])].reverse();
  const box = $('Proofs');
  box.hidden = !proofs.length;
  if (!proofs.length) return;
  const changed = Number(row.submission.contentVersion ?? row.submission.editedVersion) || 0;
  box.replaceChildren(el('h3', '', `Proofreading: ${proofCheck(row).text}`));
  for (const p of proofs) {
    const waiting = (p.text || p.questions) && !p.done;
    const item = el('div', `banner proof ${!waiting ? 'green' : p.ok ? 'gold' : 'red'}`);
    item.append(el('strong', '', `${p.by}, ${shortDate(p.at)}: ${p.ok ? 'looks good' : 'needs fixing'}${p.version < changed ? ' (the recipe was edited since)' : ''}`));
    if (p.text || p.questions) {
      if (p.text) item.append(el('div', 'sent-text', p.text));
      if (p.questions) item.append(el('div', 'sent-text', `On the contributor’s list:\n${p.questions}`));
      const button = el('button', 'btn btn-secondary btn-sm mt-1', p.done ? 'Not done after all' : 'Mark as done');
      button.type = 'button';
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          p.done = (await call('proofDone', { proofId: p.id, done: !p.done })).done;
          drawQueue();
          if (open?.id === row.id) showProofs(row);
        } catch (error) {
          button.disabled = false;
          if (open?.id === row.id) $('Save-result').textContent = error.message;
        }
      });
      const ask = el('button', 'btn btn-secondary btn-sm mt-1 ms-2', 'Ask the contributor');
      ask.type = 'button';
      ask.title = 'Copies this note into the questions, for you to edit';
      ask.addEventListener('click', () => {
        const asking = $('Questions');
        const text = p.text.replace(/\s*\n\s*/g, ' ');
        const added = [asking.value.trim(), text].filter(Boolean).join('\n');
        if (added.length > asking.maxLength) { $('Save-result').textContent = 'The questions box is full.'; return; }
        asking.value = added;
        $('Save-result').textContent = 'The note is in the questions. Word it for the contributor, then save.';
        asking.scrollIntoView({ block: 'center' });
        asking.focus({ preventScroll: true });
      });
      item.append(button);
      if (p.text) item.append(ask);
    }
    box.append(item);
  }
}

function personFields(sub) {
  $('Person').textContent = '';
  const add = (target, key, label, width = 6) => {
    const box = el('div', `col-sm-${width}`);
    const title = el('label', 'form-label', label);
    title.htmlFor = `p-${key}`;
    const input = el('input', 'form-control form-control-sm');
    input.id = `p-${key}`;
    input.value = target[key] ?? '';
    input.addEventListener('input', () => { target[key] = input.value; changed(); });
    box.append(title, input);
    $('Person').append(box);
  };
  add(sub.contributor, 'name', 'Contributor name');
  // The member chose this on the submit page.
  const creditBox = el('div', 'col-sm-6');
  const creditTitle = el('label', 'form-label', 'Credit in the book (the member’s choice)');
  creditTitle.htmlFor = 'p-credit';
  const creditPick = el('select', 'form-select form-select-sm');
  creditPick.id = 'p-credit';
  creditPick.append(...[['full', 'Name and WikiTree ID'], ['id', 'WikiTree ID only'], ['first', 'First name only']].map(([value, text]) => new Option(text, value)));
  creditPick.value = sub.contributor.credit || 'full';
  creditPick.addEventListener('change', () => { sub.contributor.credit = creditPick.value; changed(); });
  creditBox.append(creditTitle, creditPick);
  $('Person').append(creditBox);
  add(sub.ancestor, 'relationship', 'Relationship');
  add(sub.ancestor, 'name', 'Relative’s printed name');
  add(sub.ancestor, 'surname', 'Relative’s surname (files them in the index)');
  add(sub.ancestor, 'wtId', 'Relative’s printed ID');
  add(sub.ancestor, 'born', 'Born');
  add(sub.ancestor, 'birthPlace', 'Birthplace');
  add(sub.ancestor, 'died', 'Died');
  add(sub.ancestor, 'deathPlace', 'Death place');
  const flagBox = el('div', 'col-sm-6');
  const flagTitle = el('label', 'form-label', 'Flag');
  flagTitle.htmlFor = 'p-country';
  const flagPick = el('select', 'form-select form-select-sm');
  flagPick.id = 'p-country';
  flagPick.append(new Option('No flag', ''), ...countryList().map(({ code, name }) => new Option(name, code)));
  flagPick.value = currentFlag(sub.ancestor.country);
  flagPick.addEventListener('change', () => { sub.ancestor.country = flagPick.value; changed(); });
  flagBox.append(flagTitle, flagPick);
  $('Person').append(flagBox);
  const note = el('div', 'col-12 form-text', `Profile type: ${sub.ancestor.profileType || 'unknown'}. Extra permission ticked: ${sub.ancestor.permission ? 'yes' : 'no'}. Terms agreed: ${sub.termsVersion ? `version ${sub.termsVersion}${sub.agreedAt ? `, on ${sub.agreedAt.slice(0, 10)}` : ''}` : 'not recorded'}.`);
  $('Person').append(note);
}

async function openRow(row) {
  if (saving) { say('Still saving. Try again in a moment.'); return; }
  if (pending() && !confirm('Leave this recipe without saving your changes?')) return;
  const turn = ++openTurn;
  say('Opening…');
  try {
    const { id, version, status, notes } = row;
    const sub = await withPhotos(row.submission);
    if (turn !== openTurn) return; // another recipe was chosen while this one was loading
    const questions = row.questions ?? '';
    open = { id, version, status, notes, questions, sub };
    unsaved = false;
    $('Detail').hidden = false;
    $('Edit-title').textContent = sub.recipe.title;
    $('Status-pick').value = status;
    $('Notes').value = notes;
    $('Questions').value = questions;
    showAnswer(row);
    showProofs(row);
    $('Draft-box').hidden = true;
    $('Save-result').textContent = '';
    personFields(sub);
    editFields();
    say('');
    await preview(sub);
    $('Detail').scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    if (turn === openTurn) say(error.message, 'red');
  }
}

function closeRow() {
  openTurn += 1;
  open = null;
  unsaved = false;
  $('Detail').hidden = true;
}

async function save(event) {
  event.preventDefault();
  if (saving || !open) return;
  const mine = open; // the recipe being saved, whatever happens on the page meanwhile
  const status = $('Status-pick').value;
  const notes = $('Notes').value;
  const questions = $('Questions').value;
  const content = unsaved ? { ...mine.sub, photos: photosToSend(mine.sub.photos) } : undefined;
  const result = $('Save-result');
  result.textContent = 'Saving…';
  saving = true;
  $('Edit').inert = true;
  openTurn += 1; // a recipe still loading must not take this one's place
  try {
    const answer = await call('save', { id: mine.id, version: mine.version, status, notes, questions, questionsSeen: mine.questions, submission: content });
    const now = answer.questions ?? questions; // with any a proofreader asked meanwhile
    $('Questions').value = now;
    const row = rows.find((r) => r.id === mine.id);
    if (row) Object.assign(row, { updated: new Date().toISOString(), status, notes, questions: now, version: answer.version, checkKey: answer.checkKey, submission: answer.submission });
    Object.assign(mine, { status, notes, questions: now, version: answer.version });
    unsaved = false;
    if (row) { showAnswer(row); showProofs(row); }
    drawQueue();
    mine.sub = await withPhotos(answer.submission);
    personFields(mine.sub);
    editFields();
    redraw();
    say('');
    result.textContent = 'Saved.';
  } catch (error) {
    result.textContent = error.message;
  } finally {
    saving = false;
    $('Edit').inert = false;
  }
}

async function printProof() {
  const root = $('proof-root');
  const { stage, done } = openStage();
  try {
    await recipePages(stage, open.sub);
    root.replaceChildren(...stage.children);
  } finally {
    done();
  }
  printAs('printing-proof', 6.125, 9.25);
}

/** A place to lay pages out unseen. It is never hidden, so changing tabs can't make every measurement zero. */
function openStage() {
  const stage = el('div', 'preview-stage');
  document.body.append(stage);
  return { stage, done: () => stage.remove() };
}

function draftMessage() {
  const c = open.sub.contributor;
  $('Draft-box').hidden = false;
  $('Draft-text').value = `Hi ${c.name.split(/\s+/)[0] || c.wtId},\n\nThank you for sharing “${open.sub.recipe.title}” with the WikiTree Community Cookbook. Before it goes into the book, could you help with this?\n\n[What needs checking]\n\nThanks so much,\n[Your name]\nWikiTree Community Cookbook team`;
  $('Profile-link').href = profileUrl(c.wtId);
}

// ---- the book ----

function readSettings() {
  const s = {};
  for (const key of ['title', 'subtitle', 'publisher', 'welcome', 'thanks', 'back']) s[key] = $(`s-${key}`).value;
  s.format = $('Format').value;
  s.price = Number($('Price').value) || 0;
  s.art = coverArt;
  return s;
}

function fillSettings(settings) {
  const s = { ...DEFAULT_SETTINGS, format: 'paperback-premium', price: 0, ...settings };
  if (s.title === 'The WikiTree Cookbook') s.title = DEFAULT_SETTINGS.title; // the book's earlier name
  for (const key of ['title', 'subtitle', 'publisher', 'welcome', 'thanks', 'back']) $(`s-${key}`).value = s[key];
  $('Format').value = FORMATS[s.format] ? s.format : 'paperback-premium';
  $('Price').value = s.price || '';
}

const money = (n) => (n == null ? 'not allowed' : `${n < 0 ? '−' : ''}$${Math.abs(n).toFixed(2)}`);

function showCosts() {
  if (!built) return;
  const pages = built.plan.total;
  const price = Number($('Price').value) || 0;
  const table = el('table', 'table table-sm cost-table');
  const head = el('tr');
  for (const text of [`${pages} pages`, 'Print cost', 'At-cost price', price ? 'Royalty at your price' : 'Royalty at cost']) head.append(el('th', '', text));
  table.append(head);
  for (const [key, f] of Object.entries(FORMATS)) {
    const cost = printCost(key, pages);
    const line = el('tr', key === $('Format').value ? 'table-warning' : '');
    const atCost = minimumPrice(cost);
    const each = royalty(key, pages, price || atCost);
    line.append(el('td', '', f.label), el('td', '', money(cost)), el('td', '', money(atCost)), el('td', '', cost == null ? '' : each < 0 ? 'price too low' : money(each)));
    table.append(line);
  }
  $('Costs').textContent = '';
  $('Costs').append(table, el('p', 'small', 'To sell at cost, use the at-cost price as the list price. It is the lowest KDP allows and covers printing and Amazon’s share. Amazon.com figures read 27 November 2026. Confirm in KDP before pricing.'));
}

async function build() {
  const result = $('Build-result');
  const include = $('Include-new').checked ? ['approved', 'new', 'needs changes'] : ['approved'];
  const { stage, done } = openStage();
  $('Build').disabled = true;
  $('Outputs').hidden = true;
  built = null;
  try {
    result.textContent = 'Loading recipes…';
    await loadList();
    const wanted = rows.filter((r) => include.includes(r.status));
    // No living person but the contributor goes in the book, whatever a recipe's status says.
    const chosen = wanted.filter((r) => PRINTABLE_TYPES.includes(r.submission.ancestor.profileType));
    const left = wanted.filter((r) => !chosen.includes(r));
    const leftOut = left.map((r) => `Left out “${r.submission.recipe.title}” (${r.submission.contributor.wtId}): the relative is not shown to have died.`);
    if (!chosen.length) { result.textContent = ['No recipes to build with yet. Approve some, or tick the draft preview box.', ...leftOut].join(' '); return; }
    const subs = [];
    for (const [i, row] of chosen.entries()) {
      result.textContent = `Loading photos for recipe ${i + 1} of ${chosen.length}…`;
      subs.push(await withPhotos(row.submission));
    }
    const shares = new Map();
    for (const [i, sub] of subs.entries()) {
      result.textContent = `Laying out recipe ${i + 1} of ${subs.length}…`;
      shares.set(sub, await shareRecipe(stage, sub));
    }
    result.textContent = 'Laying out the book…';
    const plan = planBook(subs, shares, { thanks: thanksLines($('s-thanks').value).length > 0 });
    document.body.classList.remove('show-book', 'show-cover');
    const root = $('print-root');
    const { tooLong, lowPhotos } = await renderBook(stage, plan, readSettings());
    root.replaceChildren(...stage.children);
    document.body.classList.add('show-book');
    built = { plan, rows: chosen };
    drawCover();
    showCosts();
    result.textContent = '';
    result.append(el('div', 'fit yes', `${subs.length} ${subs.length === 1 ? 'recipe' : 'recipes'}, ${plan.total} pages.${include.length > 1 ? ' This is a draft preview, not for publishing.' : ''}`));
    const longer = subs.filter((s) => shares.get(s).story.length + shares.get(s).recipe.length > 2);
    if (longer.length) result.append(el('div', 'fit yes', `${longer.length} ${longer.length === 1 ? 'recipe takes' : 'recipes take'} more than two pages: ${longer.map((s) => `${s.recipe.title} (${shares.get(s).story.length + shares.get(s).recipe.length})`).join(', ')}.`));
    for (const text of leftOut) result.append(el('div', 'fit warn', text));
    if (subs.length > RECIPE_CAP) result.append(el('div', 'fit warn', `This book has ${subs.length} recipes. The edition is planned for ${RECIPE_CAP}.`));
    for (const p of tooLong) result.append(el('div', 'fit no', `Page ${p.number}, ${p.title}: about ${p.over} line(s) too long. Shorten it before printing.`));
    for (const p of lowPhotos) result.append(el('div', 'fit warn', `Page ${p.number}, ${p.title}: a photo prints at ${p.dpi} dots per inch.`));
    const f = FORMATS[$('Format').value];
    if (plan.total < f.min || plan.total > f.max) result.append(el('div', 'fit no', `${f.label} needs ${f.min} to ${f.max} pages. Choose another format or split the book.`));
    if (plan.total > MAX_PAGES_FOR_GUTTER) result.append(el('div', 'fit no', 'Over 700 pages the inside margin is too small for KDP. Split the book into volumes.'));
    if (!$('s-publisher').value.trim() || !$('s-welcome').value.trim()) result.append(el('div', 'fit warn', 'The publisher or welcome letter is still a placeholder.'));
    const missed = notThanked(rows, $('s-thanks').value);
    if (missed.length) result.append(el('div', 'fit warn', `Proofread a recipe, but not on the thank-you list: ${missed.join(', ')}.`));
    $('Outputs').hidden = false;
  } catch (error) {
    result.textContent = error.message;
  } finally {
    done();
    $('Build').disabled = false;
  }
}

function drawCover() {
  const root = $('cover-root');
  root.textContent = '';
  document.body.classList.remove('show-cover');
  const size = built && coverSize($('Format').value, built.plan.total);
  $('Print-cover').disabled = !size;
  $('Print-cover').title = size ? '' : 'For a hardcover, make the cover from KDP’s cover calculator template.';
  if (!size) return null;
  root.append(renderCover({ ...readSettings() }, size));
  document.body.classList.add('show-cover');
  return size;
}

function printAs(mode, width, height) {
  setPrintSize(width, height);
  document.body.classList.add(mode);
  window.addEventListener('afterprint', () => document.body.classList.remove(mode), { once: true });
  window.print();
}

function download(blob, name) {
  const link = el('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// The leading byte-order mark makes spreadsheets read accented names correctly.
const downloadReport = () => download(new Blob(['﻿', permissionsCsv(built.rows)], { type: 'text/csv' }), 'cookbook-permissions.csv');

async function fixSize(input, width, height) {
  const file = input.files[0];
  if (!file) return;
  const result = $('Fix-result');
  try {
    const { bytes, found } = exactPageSize(await file.arrayBuffer(), width, height);
    download(new Blob([bytes], { type: 'application/pdf' }), file.name.replace(/\.pdf$/i, '') + '-kdp.pdf');
    result.textContent = `${found} ${found === 1 ? 'page' : 'pages'} set to ${width} × ${height} inches. The new file is in your downloads.`;
  } catch (error) {
    result.textContent = error.message;
  }
  input.value = '';
}

// ---- start ----

function showTab(name) {
  for (const id of ['Recipes', 'Book']) $(id).hidden = id !== name;
  for (const b of $('Tabs').children) b.classList.toggle('active', b.dataset.tab === name);
  $('print-root').hidden = $('cover-root').hidden = name !== 'Book';
}

// ---- signing in ----

const KEY = 'cookbook-editor-session'; // this tab only: closing it signs you out here
const RETURN = 'cookbook-editor-return';
let waiting = null; // the channel this tab listens on for a sign-in made in a new tab

/** The recipes are on the page, so leaving it could lose something typed. */
const opened = () => !$('Tabs').hidden;

function remember(got) {
  session = got?.session || '';
  member = got?.id || '';
  try {
    if (session) sessionStorage.setItem(KEY, JSON.stringify({ session, id: member }));
    else sessionStorage.removeItem(KEY);
  } catch { /* ask again next time */ }
}

function showWho() {
  $('Who').textContent = member ? `Signed in as ${member}` : 'Using the editor code';
  $('Signed-in').hidden = false;
}

/** The sign-in ended. The page stays as it is, so nothing typed is lost. */
function signedOut() {
  remember(null);
  code = '';
  $('Signed-in').hidden = true;
  $('Sign-in').hidden = false;
  $('Sign-in').scrollIntoView({ block: 'center' });
  $('Sign-in-note').textContent = opened() ? 'Your sign-in has ended, but your work is still on this page. Signing in opens a new tab. Once you’re signed in there, come back to this one and save.' : '';
}

function goSignIn() {
  if (!opened()) { startLogin(); return; }
  // The new tab starts with a copy of this tab's storage, so only it knows the channel's name. Other apps on the
  // same server can't listen in.
  const name = `cookbook-${crypto.randomUUID()}`;
  waiting?.close();
  waiting = new BroadcastChannel(name);
  waiting.addEventListener('message', ({ data }) => { if (data?.session) { remember(data); signedInAgain(); } });
  sessionStorage.setItem(RETURN, name);
  startLogin({ newTab: name });
}

async function signOut() {
  if ((pending() || unsavedBook) && !confirm('Sign out without saving your changes?')) return;
  unsavedBook = false;
  closeRow();
  try { if (session) await backend.call('logout', { session }); } catch { /* it also ends by itself */ }
  remember(null);
  location.reload();
}

/** Opens the page's work with whichever way in we have. */
async function openPage() {
  say('Opening…');
  try {
    await loadList();
    fillSettings((await call('settings')).settings);
    say('');
    $('Sign-in').hidden = true;
    $('Tabs').hidden = false;
    showWho();
    showTab('Recipes');
  } catch (error) {
    say(error.message, 'red');
  }
}

async function useCode(event) {
  event.preventDefault();
  code = $('Code').value.trim();
  remember(null);
  if (!opened()) { openPage(); return; }
  // Work is on the page: check the code without redrawing anything.
  try {
    await call('settings');
    signedInAgain();
  } catch (error) {
    say(error.message, 'red');
  }
}

function signedInAgain() {
  waiting?.close();
  waiting = null;
  $('Sign-in').hidden = true;
  showWho();
  say('You are signed in again. Your work is still here: save it now.');
}

/** Coming back from WikiTree with a one-time code, or a sign-in kept from earlier in this tab. */
async function begin() {
  const authcode = new URL(location.href).searchParams.get('authcode');
  if (authcode) {
    history.replaceState(null, '', cleanAddress(location.href)); // the code works once
    remember(null);
    say('Signing in…');
    try {
      const got = await backend.call('login', { authcode });
      remember(got);
      const name = sessionStorage.getItem(RETURN);
      if (name) {
        new BroadcastChannel(name).postMessage({ session, id: member });
        sessionStorage.removeItem(RETURN);
      }
    } catch (error) {
      say(error.message, 'red');
      return;
    }
  } else {
    try {
      const kept = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      session = kept?.session || '';
      member = kept?.id || '';
    } catch { /* sign in again */ }
  }
  if (session) await openPage();
}

function start() {
  $('Footer').textContent = `Version ${VERSION} · Created by Robinson-27225`;
  setUpList();
  for (const s of STATUSES) $('Status-pick').append(new Option(s, s));
  for (const [key, f] of Object.entries(FORMATS)) $('Format').append(new Option(f.label, key));
  fillSettings(null);

  $('WikiTree-sign-in').addEventListener('click', goSignIn);
  $('Code-form').addEventListener('submit', useCode);
  $('Sign-out').addEventListener('click', signOut);
  $('Tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); });
  $('Reload').addEventListener('click', reloadList);
  measureBars();
  $('Top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  const showTop = () => { $('Top').hidden = window.scrollY < 400; };
  window.addEventListener('scroll', showTop, { passive: true });
  showTop();
  $('Edit').addEventListener('submit', save);
  $('Close').addEventListener('click', () => { if (!pending() || confirm('Close without saving your changes?')) closeRow(); });
  $('Proof').addEventListener('click', printProof);
  $('Links').addEventListener('click', downloadLinks);
  $('Copy-link').addEventListener('click', copyLink);
  $('Draft').addEventListener('click', draftMessage);
  $('Copy').addEventListener('click', () => navigator.clipboard.writeText($('Draft-text').value).then(() => { $('Copy').textContent = 'Copied'; }));
  $('Build').addEventListener('click', build);
  $('Format').addEventListener('change', () => { showCosts(); drawCover(); });
  $('Price').addEventListener('input', showCosts);
  $('Settings').addEventListener('input', debounce(drawCover, 300));
  $('Settings').addEventListener('input', (e) => { if (e.target.type !== 'file') unsavedBook = true; });
  $('Settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('Settings-result').textContent = 'Saving…';
    try {
      const { art, ...settings } = readSettings();
      unsavedBook = false;
      await call('saveSettings', { settings });
      $('Settings-result').textContent = 'Saved. Build the book again to see changes inside it.';
    } catch (error) {
      unsavedBook = true;
      $('Settings-result').textContent = error.message;
    }
  });
  $('s-art').addEventListener('change', async () => {
    const file = $('s-art').files[0];
    try {
      coverArt = file ? (await preparePhoto(file)).data : '';
      drawCover();
    } catch (error) {
      $('Settings-result').textContent = error.message;
    }
  });
  $('Print-book').addEventListener('click', () => printAs('printing-book', 6.125, 9.25));
  $('Print-cover').addEventListener('click', () => { const size = drawCover(); if (size) printAs('printing-cover', printWidth(size.width), size.height); });
  $('Report').addEventListener('click', downloadReport);
  $('Fix-interior').addEventListener('change', () => fixSize($('Fix-interior'), 6.125, 9.25));
  $('Fix-cover').addEventListener('change', () => {
    const size = built && coverSize($('Format').value, built.plan.total);
    if (size) fixSize($('Fix-cover'), size.width, size.height);
  });
  window.addEventListener('beforeunload', (e) => { if (pending() || saving || unsavedBook) e.preventDefault(); });

  try { sessionStorage.removeItem('cookbook-editor'); } catch { /* the code kept here before 0.6.0 */ }
  if (backend.ready) begin();
  else say('The storage address is not set yet (LIVE_SCRIPT_URL in js/config.js).', 'red');
}

start();
