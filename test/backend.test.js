// apps-script/Code.gs, run against stand-in Google services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBackend } from '../tools/gas-stubs.mjs';
import { fictional } from '../tools/fictional.mjs';
import { createServer } from '../tools/serve.mjs';
import { readFileSync } from 'node:fs';
import { PEOPLE } from '../tools/mock-wikitree.mjs';
import { finalCheck } from '../app/js/queue.js';
import { flags } from '../app/js/recipe.js';
import { classify, factsOf } from '../app/js/privacy.js';

const CODE = 'test-editor-code';
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 200, 0xff, 0xd9]).toString('base64')}`;
const recipe = (n = 0, change = {}) => {
  const sub = structuredClone(fictional(n + 1)[n].submission);
  return { ...sub, ...change };
};
const withPhoto = (data = JPEG) => recipe(0, { photos: [{ slot: 'dish', caption: 'c', credit: 'me', width: 10, height: 10, dpi: 300, data }] });
const send = (backend, submission, more = {}) => backend.post({ action: 'submit', submission, ...more });

test('open and closed follow the dates, and the team code can test while closed', () => {
  const early = loadBackend({ today: '2026-12-01' });
  assert.deepEqual(early.get(), { ok: true, open: false, changesOpen: false, early: true, opens: '2026-12-07', closes: '2027-01-10', changesClose: '2027-01-10', version: '0.8.8', received: 0, reads: [0, 0, 0, 0, 0] });
  assert.equal(send(early, recipe()).code, 'closed');
  assert.equal(send(early, recipe(), { code: 'wrong' }).code, 'closed');
  assert.ok(send(early, recipe(), { code: CODE }).ok);
  assert.ok(loadBackend({ today: '2027-01-10' }).get().open);
  assert.ok(send(loadBackend({ today: '2027-01-10 23:59' }), recipe()).ok);
  const closing = loadBackend({ today: '2027-01-11 00:00' });
  assert.equal(closing.get().open, false);
  assert.equal(closing.get().early, false);
  assert.equal(send(closing, recipe()).code, 'closed');
  assert.equal(send(loadBackend({ today: '2027-01-11' }), recipe()).code, 'closed');
});

test('a recipe already sent can be changed for a week after new ones close', () => {
  const backend = loadBackend({ today: '2026-12-30 23:59', closes: '2026-12-30' });
  const first = send(backend, recipe());
  assert.ok(first.ok, first.error);
  const mine = { id: first.id, token: first.token };
  for (const now of ['2026-12-31 00:00', '2027-01-06 23:59']) {
    backend.state.today = now;
    const { open, changesOpen, closes, changesClose } = backend.get();
    assert.deepEqual({ open, changesOpen, closes, changesClose }, { open: false, changesOpen: true, closes: '2026-12-30', changesClose: '2027-01-06' });
    assert.ok(send(backend, recipe(), mine).ok, now);
    assert.equal(send(backend, recipe(1)).code, 'closed', 'a new recipe');
    assert.equal(send(backend, recipe(1), { token: first.token }).code, 'closed', 'a token without an id');
    assert.equal(send(backend, recipe(1), { id: 'made-up', token: first.token }).code, 'not-yours');
    assert.equal(send(backend, recipe(1), { id: first.id, token: 'guess' }).code, 'not-yours');
    assert.equal(send(backend, recipe(1), mine).code, 'not-yours', 'another member in place of the first');
  }
  assert.equal(backend.get().received, 1);
  backend.state.today = '2027-01-07 00:00';
  assert.equal(backend.get().changesOpen, false);
  assert.equal(send(backend, recipe(), mine).code, 'closed');
  assert.ok(send(backend, recipe(), { ...mine, code: CODE }).ok);
  // A script property replaces the date, and changes never close before new recipes do.
  assert.equal(loadBackend({ closes: '2026-12-30', changesClose: '2027-01-09' }).get().changesClose, '2027-01-09');
  assert.equal(loadBackend({ closes: '2026-12-30', changesClose: '2026-12-20' }).get().changesClose, '2026-12-30');
});

test('a recipe is stored as a numbered file with its photo, and can be revised only with its token', () => {
  const backend = loadBackend();
  const first = send(backend, withPhoto());
  assert.ok(first.ok, first.error);
  const mine = backend.post({ action: 'mine', id: first.id, token: first.token });
  assert.equal(mine.submission.photos[0].data, JPEG);
  assert.equal(backend.post({ action: 'mine', id: first.id, token: 'guess' }).code, 'not-yours');

  const changed = mine.submission;
  changed.recipe.title = 'Better Bread';
  changed.photos = changed.photos.map(({ data, ...keep }) => keep);
  const before = [...backend.files.values()].map((f) => f.bytes.toString('base64'));
  assert.ok(send(backend, changed, { id: first.id, token: first.token }).ok);
  const names = [...backend.files.values()].map((f) => f.name);
  assert.ok(names.includes('v01-contributor.json') && names.includes('v02-contributor.json'));
  assert.deepEqual([...backend.files.values()].map((f) => f.bytes.toString('base64')).slice(0, before.length), before, 'earlier files are untouched');
  assert.equal(names.filter((n) => n.endsWith('.jpg')).length, 1, 'an unchanged photo is not copied');
});

test('one recipe per member, until it is excluded', () => {
  const backend = loadBackend();
  const first = send(backend, recipe());
  const again = recipe();
  again.contributor.wtId = again.contributor.wtId.toUpperCase();
  assert.equal(send(backend, again).code, 'duplicate');
  assert.ok(backend.post({ action: 'save', code: CODE, id: first.id, version: 1, status: 'excluded', notes: '' }).ok);
  assert.ok(send(backend, recipe()).ok);
  assert.equal(send(backend, recipe(), { id: first.id, token: first.token }).code, 'excluded');
});

test('the public count leaves out excluded recipes and gives away nothing else', () => {
  const backend = loadBackend();
  const first = send(backend, recipe(0));
  send(backend, recipe(1));
  assert.equal(backend.get().received, 2);
  let version = 1;
  const save = (status) => { const saved = backend.post({ action: 'save', code: CODE, id: first.id, version, status, notes: '' }); assert.ok(saved.ok); version = saved.version; };
  save('excluded');
  assert.equal(backend.get().received, 1);
  save('needs changes');
  assert.equal(backend.post({ action: 'status' }).received, 2);
  assert.deepEqual(Object.keys(backend.get()).sort(), ['changesClose', 'changesOpen', 'closes', 'early', 'ok', 'open', 'opens', 'reads', 'received', 'version']);
});

test('the public count of readings counts people, once each, and leaves out excluded recipes', () => {
  const backend = loadBackend({ editors: 'Demo-Editor-3', proofreaders: ['Demo-Proofreader-4', 'Demo-Proofreader-5'] });
  const [a, b, c] = [0, 1, 2].map((n) => send(backend, recipe(n)));
  for (const r of [a, b]) assert.ok(backend.post({ action: 'save', code: CODE, id: r.id, version: 1, status: 'approved', notes: '' }).ok);
  const read = (who, id, n) => {
    const { session } = backend.post({ action: 'login', role: 'proofreader', authcode: `code-${who}~${n}` });
    const got = backend.post({ action: 'proofSend', session, id, version: 1, proofId: `00000000-0000-4000-8000-00000000000${n}`, good: true, text: '' });
    assert.ok(got.ok, got.error);
  };
  assert.deepEqual(backend.get().reads, [3, 0, 0, 0, 0]);
  read('Demo-Proofreader-4', a.id, 1);
  read('Demo-Proofreader-4', a.id, 2);
  assert.deepEqual(backend.get().reads, [2, 1, 0, 0, 0], 'the same person again is still one');
  read('Demo-Proofreader-5', a.id, 3);
  read('Demo-Editor-3', b.id, 4);
  assert.deepEqual(backend.get().reads, [1, 1, 1, 0, 0]);
  assert.ok(backend.post({ action: 'save', code: CODE, id: c.id, version: 1, status: 'excluded', notes: '' }).ok);
  assert.deepEqual(backend.get().reads, [0, 1, 1, 0, 0]);
});

test('the chosen flag is stored for a relative who can be in the book, and cleaned or dropped otherwise', () => {
  const backend = loadBackend();
  assert.ok(send(backend, recipe(0, { ancestor: { ...recipe(0).ancestor, country: 'gb-sct' } })).ok);
  assert.ok(send(backend, recipe(1, { ancestor: { ...recipe(1).ancestor, country: '<script>' } })).ok);
  const rows = backend.post({ action: 'list', code: CODE }).rows;
  assert.equal(rows[0].submission.ancestor.country, 'gb-sct');
  assert.equal(rows[1].submission.ancestor.country, '');
  const stored = () => [...backend.files.values()].map((f) => f.bytes.toString('utf8')).join('');
  assert.doesNotMatch(stored(), /<script>/);
  const living = { profileType: 'living', relationship: 'mother', permission: false, wtId: '', name: '', surname: '', born: '', birthPlace: '', died: '', deathPlace: '', country: 'us' };
  assert.equal(send(loadBackend(), recipe(2, { ancestor: living })).code, 'living');
});

test('the server refuses a relative who is not shown to have died, and stores nothing about them', () => {
  const backend = loadBackend();
  const leak = { profileType: 'living', relationship: 'mother', permission: true, wtId: 'Real-1', name: 'Real Person', surname: 'Person', born: '4 March 1952', birthPlace: 'Somewhere', died: '', deathPlace: '' };
  for (const profileType of ['living', 'hidden']) assert.equal(send(backend, recipe(0, { ancestor: { ...leak, profileType } })).code, 'living', profileType);
  assert.equal(send(backend, recipe(0, { ancestor: { ...leak, profileType: 'made-up' } })).code, 'invalid');
  assert.deepEqual(backend.post({ action: 'list', code: CODE }).rows, []);
  const stored = () => [...backend.files.values()].map((f) => f.bytes.toString('utf8')).join('');
  assert.doesNotMatch(stored(), /Real Person|Somewhere/);

  // An editor's save drops the details too, and such a recipe can't be approved.
  const first = send(backend, recipe(1, { ancestor: { ...recipe(1).ancestor, extra: 'secret' } }));
  const row = backend.post({ action: 'list', code: CODE }).rows[0];
  assert.equal(row.submission.ancestor.extra, undefined);
  row.submission.ancestor = leak;
  const save = (status, submission, version = 1) => backend.post({ action: 'save', code: CODE, id: first.id, version, status, notes: '', submission });
  assert.equal(save('approved', row.submission).code, 'living');
  const saved = save('needs changes', row.submission);
  assert.deepEqual([saved.submission.ancestor.name, saved.submission.ancestor.wtId, saved.submission.ancestor.born, saved.submission.ancestor.permission], ['', '', '', false]);
  assert.equal(save('approved', undefined, 2).code, 'living');
  assert.ok(save('excluded', undefined, 2).ok);
  assert.doesNotMatch(stored(), /Real Person|Somewhere/);
});

test('the terms agreement is recorded by the server and kept through editing', () => {
  const backend = loadBackend();
  assert.equal(send(backend, recipe(0, { termsVersion: '2026-01-01' })).code, 'terms');
  assert.equal(send(backend, recipe(0, { termsVersion: '2026-11-30' })).code, 'terms', 'the first wording of that day');
  assert.equal(send(backend, recipe(0, { consents: { ...recipe(0).consents, terms: false } })).code, 'invalid');
  assert.equal(send(backend, recipe(0, { consents: { ownWords: true, photoRights: true, livingConsent: true, publish: true } })).code, 'invalid', 'the earlier page is told to reload');
  const first = send(backend, recipe(0, { agreedAt: '1999-01-01T00:00:00.000Z' }));
  assert.ok(first.ok, first.error);
  const row = backend.post({ action: 'list', code: CODE }).rows[0];
  const { termsVersion, agreedAt, consents } = row.submission;
  assert.equal(termsVersion, '2026-11-30.2');
  assert.ok(agreedAt > '2026-01-01', 'the time is the server’s, not the page’s');
  const edited = { ...row.submission, termsVersion: '', agreedAt: '', consents: {} };
  const saved = backend.post({ action: 'save', code: CODE, id: first.id, version: 1, status: 'approved', notes: '', submission: edited });
  assert.deepEqual([saved.submission.termsVersion, saved.submission.agreedAt, saved.submission.consents], [termsVersion, agreedAt, consents]);
});

test('bad requests are refused', () => {
  const backend = loadBackend();
  assert.equal(send(backend, recipe(), { trap: 'spam' }).code, 'invalid');
  assert.equal(send(backend, recipe(0, { consents: { publish: true } })).code, 'invalid');
  assert.equal(send(backend, withPhoto('data:image/png;base64,iVBORw0KGgo=')).code, 'invalid');
  assert.equal(send(backend, withPhoto(`data:image/jpeg;base64,${Buffer.from('not a jpeg').toString('base64')}`)).code, 'invalid');
  assert.equal(send(backend, recipe(0, { photos: [{ slot: 'dish', fileId: 'someone-elses' }] })).code, 'invalid');
  assert.equal(backend.post({ action: 'toString' }).code, 'unknown');
  assert.equal(backend.post('not json').code, 'server');
  assert.equal(backend.post('x'.repeat(14000001)).code, 'too-big');
  backend.state.locked = true;
  assert.equal(send(backend, recipe()).code, 'busy');
});

test('typed text cannot become a spreadsheet formula', () => {
  const backend = loadBackend(); // the stand-in sheet throws if a value starting with "=" is written unprotected
  const sub = recipe();
  sub.recipe.title = '=HYPERLINK("http://example.invalid")';
  assert.ok(send(backend, sub).ok);
  assert.equal(backend.post({ action: 'list', code: CODE }).rows[0].submission.recipe.title, sub.recipe.title);
});

test('editor actions need the code; saves make new versions and notice clashes', () => {
  const backend = loadBackend();
  const first = send(backend, withPhoto());
  for (const action of ['list', 'photo', 'save', 'settings', 'saveSettings']) assert.equal(backend.post({ action, code: 'nope' }).code, 'bad-code', action);
  assert.equal(backend.state.sleeps, 5);
  const row = backend.post({ action: 'list', code: CODE }).rows[0];
  assert.equal(backend.post({ action: 'photo', code: CODE, fileId: row.submission.photos[0].fileId }).data, JPEG);
  assert.equal(backend.post({ action: 'photo', code: CODE, fileId: backend.props.get('SHEET_ID') }).code, 'not-found');
  row.submission.recipe.title = 'Edited';
  const saved = backend.post({ action: 'save', code: CODE, id: first.id, version: 1, status: 'approved', notes: 'checked', submission: row.submission });
  assert.equal(saved.version, 2);
  assert.ok([...backend.files.values()].some((f) => f.name === 'v02-editor.json'));
  assert.equal(backend.post({ action: 'save', code: CODE, id: first.id, version: 1, status: 'approved', notes: '' }).code, 'conflict');
  assert.equal(backend.post({ action: 'settings', code: CODE }).settings, null);
  assert.ok(backend.post({ action: 'saveSettings', code: CODE, settings: { title: 'Book', price: '12.5', art: 'x', thanks: 'Ann Reader\nBo-2' } }).ok);
  assert.equal(backend.post({ action: 'settings', code: CODE }).settings.thanks, 'Ann Reader\nBo-2');
  assert.deepEqual(backend.post({ action: 'settings', code: CODE }).settings.price, 12.5);
});

const ACTIONS = ['list', 'photo', 'save', 'settings', 'saveSettings', 'proofDone'];
const PROOF_ACTIONS = ['proofList', 'proofOpen', 'proofSend'];
const enterProof = (backend, id, more = '') => backend.post({ action: 'login', role: 'proofreader', authcode: `code-${id}${more}` });
const enter = (backend, id, more = '') => backend.post({ action: 'login', authcode: `code-${id}${more}` });

test('editors sign in with WikiTree, which says who they are', () => {
  const backend = loadBackend();
  const first = send(backend, recipe());
  const got = enter(backend, 'Robinson-27225');
  assert.equal(got.id, 'Robinson-27225');
  const asked = backend.state.asked.at(-1);
  assert.deepEqual({ url: asked.url, action: asked.action, appId: asked.appId }, { url: 'https://api.wikitree.com/api.php', action: 'clientLogin', appId: 'wikitreecookbook' });
  const { session } = got;
  assert.equal(backend.post({ action: 'list', session }).rows.length, 1);
  assert.equal(backend.post({ action: 'save', session, id: first.id, version: 1, status: 'approved', notes: '' }).version, 2);
  assert.equal(enter(backend, 'Robinson-27225').code, 'login', 'a one-time code works once');
  assert.ok(backend.post({ action: 'logout', session }).ok);
  for (const action of ACTIONS) assert.equal(backend.post({ action, session }).code, 'signed-out', action);
});

test('nobody else gets in: other members, made-up sign-ins, or a claimed ID', () => {
  const backend = loadBackend();
  const other = enter(backend, 'Someone-1');
  assert.equal(other.code, 'not-editor');
  assert.match(other.error, /Someone-1/);
  assert.equal(other.session, undefined);
  assert.equal(backend.cache.size, 0);
  assert.equal(enter(backend, 'Robinson-272250').code, 'not-editor');
  assert.equal(backend.post({ action: 'login', id: 'Robinson-27225' }).code, 'login');
  assert.equal(backend.post({ action: 'login', authcode: 'made-up' }).code, 'login');
  for (const action of ACTIONS) {
    assert.equal(backend.post({ action, session: 'x'.repeat(72) }).code, 'signed-out', action);
    assert.equal(backend.post({ action, session: 'Robinson-27225' }).code, 'signed-out', action);
    assert.equal(backend.post({ action, session: { a: 1 } }).code, 'signed-out', action);
    assert.equal(backend.post({ action, id: 'Robinson-27225' }).code, 'bad-code', action);
  }
  backend.state.wikiTreeDown = true;
  assert.match(enter(backend, 'Whitten-1').error, /didn’t answer/);
});

test('editors can be added by a script property, and lose access as soon as they are taken off', () => {
  const backend = loadBackend({ editors: 'Demo-Editor-3, De La Demo-4' });
  const { session } = enter(backend, 'demo-editor-3');
  assert.ok(enter(backend, 'De_La_Demo-4').ok, 'spaces and underscores are the same');
  assert.ok(backend.post({ action: 'list', session }).ok);
  backend.props.delete('EDITORS');
  assert.equal(backend.post({ action: 'list', session }).code, 'signed-out');
  assert.ok(enter(backend, 'Whitten-1').ok, 'the team list stays');
});

test('without an EDITOR_CODE property the backup code is off, and setup does not bring it back', () => {
  const backend = loadBackend({ code: '' });
  assert.equal(backend.props.has('EDITOR_CODE'), false);
  for (const code of ['', 'null', 'undefined', CODE, null]) assert.equal(backend.post({ action: 'list', code }).code, 'bad-code');
  assert.ok(send(backend, recipe()).ok, 'members can still send');
  assert.ok(enter(backend, 'Whitten-1').ok);
});

test('the local server serves the app and stand-ins, and nothing outside it', async () => {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/%2e%2e%2fpackage.json`)).status, 403);
    assert.equal((await (await fetch(`${base}/mock/backend`, { method: 'POST', body: '{"action":"status"}' })).json()).open, true);
  } finally {
    server.close();
  }
});

test('photo place, size, and source are kept, and only sensible values', () => {
  const backend = loadBackend();
  const photo = { slot: 'story', caption: '', credit: 'me', width: 10, height: 10, dpi: 300, data: JPEG };
  assert.ok(send(backend, recipe(0, { photos: [{ ...photo, place: 'top-left', size: 45, sourceUrl: 'https://www.wikitree.com/photo.php/a.jpg', original: { data: 'whole' } }] })).ok);
  assert.ok(send(backend, recipe(1, { photos: [{ ...photo, place: 'sideways', size: 900, sourceUrl: 'javascript:alert(1)' }] })).ok);
  const [kept, cleaned] = backend.post({ action: 'list', code: CODE }).rows.map((r) => r.submission.photos[0]);
  assert.deepEqual([kept.place, kept.size, kept.sourceUrl, kept.original], ['top-left', 45, 'https://www.wikitree.com/photo.php/a.jpg', undefined]);
  assert.deepEqual([cleaned.place, cleaned.size, cleaned.sourceUrl], ['', 100, '']);
});

const TOKEN = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const list = (backend) => backend.post({ action: 'list', code: CODE });
const edit = (backend, more) => backend.post({ action: 'save', code: CODE, status: 'new', notes: '', ...more });

test('long text is kept whole, and text over the limit is refused, never cut short', () => {
  const backend = loadBackend();
  const long = recipe();
  const step = 'Stir the pot slowly. '.repeat(100).trim(); // about 2,100 characters, over the old cut of 600
  long.recipe.directions = [step, ...Array(70).fill('Stir again.')];
  long.recipe.story = 'x'.repeat(4000);
  assert.ok(send(backend, long).ok);
  const stored = list(backend).rows[0].submission.recipe;
  assert.equal(stored.directions[0], step);
  assert.equal(stored.directions.length, 71);
  assert.equal(stored.story.length, 4000);
  const tooLong = (change) => { const sub = recipe(1); change(sub); return send(backend, sub); };
  for (const change of [
    (s) => { s.recipe.story = 'x'.repeat(4001); },
    (s) => { s.recipe.directions = ['x'.repeat(3500), 'y'.repeat(3500)]; },
    (s) => { s.recipe.directions = Array(101).fill('Stir.'); },
    (s) => { s.recipe.ingredients = ['x'.repeat(201)]; },
    (s) => { s.recipe.title = 'x'.repeat(71); },
    (s) => { s.photos = [{ slot: 'dish', data: JPEG, credit: 'x'.repeat(161) }]; },
  ]) assert.equal(tooLong(change).code, 'too-long', String(change));
  assert.equal(list(backend).rows.length, 1, 'a refused recipe leaves nothing behind');
  const row = list(backend).rows[0];
  row.submission.recipe.story += 'x';
  assert.equal(edit(backend, { id: row.id, version: 1, submission: row.submission }).code, 'too-long', 'editors too');
});

test('the page and the storage script allow the same lengths', async () => {
  const { readFile } = await import('node:fs/promises');
  const { LIMITS } = await import('../app/js/recipe.js');
  const script = await readFile(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  assert.deepEqual(new Function(`return ${script.match(/var LIMITS = (\{.*\});/)[1]}`)(), LIMITS);
});

test('sending again after a lost answer finds the same recipe', () => {
  const backend = loadBackend();
  const first = send(backend, recipe(), { token: TOKEN });
  assert.equal(first.token, TOKEN);
  const again = send(backend, recipe(), { token: TOKEN });
  assert.deepEqual([again.ok, again.id], [true, first.id]);
  assert.equal(list(backend).rows.length, 1);
  assert.equal(send(backend, recipe(), { token: 'short' }).code, 'duplicate', 'a weak token is not accepted as a key');
  const other = send(backend, recipe(1), { token: 'short' });
  assert.ok(other.ok && other.token.length >= 32);
  // Once an editor has worked on it, sending blind can't replace their work.
  const row = list(backend).rows[0];
  assert.ok(edit(backend, { id: row.id, version: row.version, submission: row.submission }).ok);
  assert.equal(send(backend, recipe(), { token: TOKEN }).code, 'changed');
});

test('a recipe can’t be turned into another member’s', () => {
  const backend = loadBackend();
  const { id, token } = send(backend, recipe(0), { token: TOKEN });
  assert.equal(send(backend, recipe(1), { id, token }).code, 'not-yours');
  assert.equal(send(backend, recipe(1), { token: TOKEN }).code, 'not-yours');
  const same = recipe(0);
  same.contributor.wtId = same.contributor.wtId.toLowerCase();
  assert.ok(send(backend, same, { id, token }).ok);
});

test('a member’s change never silently replaces an editor’s', () => {
  const backend = loadBackend();
  const { id, token } = send(backend, recipe());
  assert.equal(backend.post({ action: 'mine', id, token }).version, 1);
  const row = list(backend).rows[0];
  row.submission.recipe.title = 'Tidied';
  assert.equal(edit(backend, { id, version: 1, submission: row.submission }).version, 2);
  assert.equal(send(backend, recipe(), { id, token, version: 1 }).code, 'changed');
  assert.equal(list(backend).rows[0].submission.recipe.title, 'Tidied');
  assert.ok(send(backend, recipe(), { id, token, version: 2 }).ok);
  assert.equal(list(backend).rows[0].submission.changedAfterReview, true);
  // Any save by an editor clears the note. A status change alone never blocks the member.
  assert.equal(edit(backend, { id, version: 3, status: 'approved' }).version, 4);
  assert.equal(list(backend).rows[0].submission.changedAfterReview, undefined);
  assert.ok(send(backend, recipe(), { id, token, version: 3 }).ok);
  assert.equal(list(backend).rows[0].submission.changedAfterReview, true, 'it was approved before');
  // The page from before 0.5.3 names no version: let through, and flagged.
  assert.ok(send(backend, recipe(), { id, token }).ok);
});

test('two editors can’t replace each other’s status or notes', () => {
  const backend = loadBackend();
  const { id } = send(backend, recipe());
  assert.equal(edit(backend, { id, version: 1, notes: 'first' }).version, 2);
  assert.equal(edit(backend, { id, version: 1, notes: 'second' }).code, 'conflict');
  assert.equal(list(backend).rows[0].notes, 'first');
});

test('a blank or damaged row never stops the others, and every write is finished before the lock opens', () => {
  const backend = loadBackend();
  send(backend, withPhoto());
  send(backend, recipe(1));
  assert.equal(backend.state.flushes, 2);
  const sheet = backend.sheets.get(backend.props.get('SHEET_ID'));
  sheet.push(Array(13).fill(''));
  sheet[2][12] = '{"cut off';
  const { rows, damaged } = list(backend);
  assert.equal(rows.length, 1);
  assert.deepEqual(damaged.map((d) => [d.line, d.id]), [[3, sheet[2][0]]]);
  assert.equal(backend.post({ action: 'photo', code: CODE, fileId: rows[0].submission.photos[0].fileId }).data, JPEG);
  assert.equal(edit(backend, { id: sheet[2][0], version: 1 }).code, 'damaged');
  assert.equal(backend.get().received, 2);
  assert.ok(send(backend, recipe(2)).ok);
});

test('the final check: a private link shows the pages and takes an answer, without touching the recipe', () => {
  const backend = loadBackend({ today: '2027-01-11' });
  backend.props.set('CLOSES', '2027-01-12');
  const sent = send(backend, withPhoto());
  const other = send(backend, recipe(1));
  assert.ok(sent.ok && other.ok);
  assert.equal(backend.post({ action: 'check', id: sent.id, key: '' }).code, 'bad-link', 'before any link was made');
  const getKeys = () => Object.fromEntries(backend.post({ action: 'list', code: CODE }).rows.map((r) => [r.id, r.checkKey]));
  const keys = getKeys();
  assert.deepEqual(getKeys(), keys, 'the links stay the same');
  assert.notEqual(keys[sent.id], keys[other.id]);
  assert.match(keys[sent.id], /^[\w-]{43}$/);
  const link = { id: sent.id, key: keys[sent.id] };

  const seen = backend.post({ action: 'check', ...link });
  assert.ok(seen.ok, seen.error);
  assert.equal(seen.submission.photos[0].data, JPEG);
  assert.equal(seen.answer, null);
  assert.equal(seen.closed, false);
  assert.deepEqual(Object.keys(seen.submission).sort(), ['ancestor', 'contributor', 'edition', 'photos', 'recipe']);
  assert.ok(!('loggedInAs' in seen.submission.contributor) && !('fileId' in seen.submission.photos[0]) && !('notes' in seen) && !('permission' in seen.submission.ancestor));
  for (const wrong of [{ ...link, key: 'guess' }, { id: sent.id, key: keys[other.id] }, { id: 'nope', key: link.key }, {}]) {
    assert.equal(backend.post({ action: 'check', ...wrong }).code, 'bad-link');
    assert.equal(backend.post({ action: 'answerCheck', ...wrong, version: 1, good: true }).code, 'bad-link');
  }

  const row = () => backend.post({ action: 'list', code: CODE }).rows.find((r) => r.id === sent.id);
  const before = row();
  assert.equal(backend.post({ action: 'answerCheck', ...link, version: 1, good: false, text: '  ' }).code, 'invalid');
  assert.equal(backend.post({ action: 'answerCheck', ...link, version: 1, good: false, text: 'x'.repeat(4501) }).code, 'too-long');
  assert.equal(backend.post({ action: 'answerCheck', ...link, version: 9, good: true }).code, 'invalid');
  assert.ok(backend.post({ action: 'answerCheck', ...link, version: 1, good: false, text: '=2 cups, not 3' }).ok);
  assert.ok(backend.post({ action: 'answerCheck', ...link, version: 1, good: true }).ok);
  const { answers, ...after } = row();
  assert.deepEqual(after, (({ answers: _, ...rest }) => rest)(before), 'the recipe, status, and version are as they were');
  assert.deepEqual(answers.map((a) => [a.ok, a.text, a.version]), [[false, '=2 cups, not 3', 1], [true, '', 1]]);
  assert.equal(backend.post({ action: 'check', ...link }).answer.ok, true);

  // An editor's save keeps the answers, and approval never waits for one.
  assert.ok(backend.post({ action: 'save', code: CODE, id: sent.id, version: 1, status: 'approved', notes: '' }).ok);
  assert.equal(row().answers.length, 2);
  assert.ok(backend.post({ action: 'save', code: CODE, id: other.id, version: 1, status: 'approved', notes: '' }).ok);

  assert.equal(row().submission.contentVersion, 1, 'approval is not a change to the recipe');
  for (let i = 0; i < 17; i += 1) assert.ok(backend.post({ action: 'answerCheck', ...link, version: 2, good: false, text: `n${i}` }).ok);

  backend.state.today = '2027-01-18 23:59';
  assert.ok(backend.post({ action: 'answerCheck', ...link, version: 2, good: true }).ok);
  assert.equal(backend.post({ action: 'answerCheck', ...link, version: 2, good: true }).code, 'full');
  assert.equal(row().answers[0].text, '=2 cups, not 3', 'the first words are still there');
  backend.state.today = '2027-01-19 00:00';
  assert.equal(backend.post({ action: 'answerCheck', ...link, version: 2, good: true }).code, 'closed');
  assert.equal(backend.post({ action: 'check', ...link }).closed, true, 'the pages still open');

  assert.ok(backend.post({ action: 'save', code: CODE, id: sent.id, version: 2, status: 'excluded', notes: '' }).ok);
  assert.equal(backend.post({ action: 'check', ...link }).code, 'bad-link', 'a withdrawn recipe');
  backend.props.delete('CHECK_SECRET');
  assert.equal(backend.post({ action: 'check', id: other.id, key: keys[other.id] }).code, 'bad-link', 'every link ends with the secret');
});

test('questions for the member go out on the final check, and the replies come back with them', () => {
  const backend = loadBackend();
  const sent = send(backend, recipe());
  const rows = [...backend.sheets.values()][0];
  for (const line of rows) line.length = 14; // as 0.8.4 left it
  const row = () => backend.post({ action: 'list', code: CODE }).rows[0];
  assert.equal(row().questions, '');
  const link = { id: sent.id, key: row().checkKey };
  const save = (more) => backend.post({ action: 'save', code: CODE, id: sent.id, version: row().version, status: 'approved', notes: 'private', ...more });
  assert.ok(save({ questions: 'How big is the can?\n\n  =Who baked it?  ' }).ok);
  assert.equal(rows[0][14], 'questions');
  assert.equal(row().submission.contentVersion, 1, 'a question is not a change to the recipe');
  assert.deepEqual(backend.post({ action: 'check', ...link }).questions, [{ text: 'How big is the can?', reply: '' }, { text: '=Who baked it?', reply: '' }]);
  assert.equal(finalCheck(row()), 'No answer');

  const version = row().version;
  const answer = (more) => backend.post({ action: 'answerCheck', ...link, version, ...more });
  assert.equal(answer({ good: true, replies: [{ q: 'Something else?', a: 'yes' }] }).code, 'invalid');
  assert.equal(answer({ good: true, replies: [{ q: 'How big is the can?', a: 'x'.repeat(2001) }] }).code, 'too-long');
  assert.ok(answer({ good: false, text: '', replies: [{ q: 'How big is the can?', a: '12 ounces' }] }).ok, 'a reply alone is enough');
  assert.ok(answer({ good: true, replies: [{ q: '=Who baked it?', a: 'Gran' }] }).ok);
  assert.deepEqual(backend.post({ action: 'check', ...link }).questions.map((q) => q.reply), ['12 ounces', 'Gran']);
  assert.ok(save({}).ok);
  assert.equal(row().questions, 'How big is the can?\n=Who baked it?', 'an older page leaves the questions alone');
  assert.ok(save({ questions: '' }).ok);
  assert.deepEqual(backend.post({ action: 'check', ...link }).questions, []);
  assert.equal(row().answers[0].replies[0].a, '12 ounces', 'the replies are kept');
  assert.equal(save({ questions: 'x'.repeat(3001) }).code, 'too-long');
});

test('a proofreader’s questions go on the member’s list, and an editor’s save never loses them', () => {
  const backend = loadBackend({ proofreaders: ['Demo-Proofreader-4'] });
  const sent = send(backend, recipe());
  const row = () => backend.post({ action: 'list', code: CODE }).rows[0];
  const save = (more) => backend.post({ action: 'save', code: CODE, id: sent.id, version: row().version, status: 'approved', notes: '', ...more });
  assert.ok(save({ questions: 'Mine?' }).ok);
  const session = backend.post({ action: 'login', authcode: 'code-Demo-Proofreader-4~1', role: 'proofreader' }).session;
  assert.ok(session);
  const before = row();
  const check = (more) => backend.post({ action: 'proofSend', session, id: sent.id, version: 1, good: true, text: '', ...more });
  assert.equal(check({ questions: ['x'.repeat(341)] }).code, 'too-long');
  const sentCheck = check({ good: false, questions: ['Photos: who is\n this?', 'Mine?', ' '] });
  assert.ok(sentCheck.ok, sentCheck.error);
  assert.equal(row().questions, 'Mine?\nPhotos: who is this?');
  assert.equal(row().version, before.version, 'a save that is under way still works');
  assert.equal(row().proofs[0].questions, 'Photos: who is this?\nMine?');
  // The editor's page was opened before the question came in.
  const saved = save({ questions: 'Mine, reworded?', questionsSeen: 'Mine?' });
  assert.equal(saved.questions, 'Mine, reworded?\nPhotos: who is this?');
  assert.equal(save({ questions: '', questionsSeen: saved.questions }).questions, '');
  assert.ok(backend.post({ action: 'proofDone', code: CODE, proofId: row().proofs[0].id, done: true }).done);
  assert.equal(row().proofs[0].questions, 'Photos: who is this?\nMine?');
  assert.ok(save({ questions: 'y'.repeat(2990), questionsSeen: '' }).ok);
  assert.equal(check({ questions: ['Amounts: how much?'] }).code, 'full');
});

test('a sheet from before the final check keeps working', () => {
  const backend = loadBackend();
  const sent = send(backend, recipe());
  const rows = [...backend.sheets.values()][0];
  for (const line of rows) line.length = 13; // as 0.6.0 left it
  assert.deepEqual(backend.post({ action: 'list', code: CODE }).rows[0].answers, []);
  const key = backend.post({ action: 'list', code: CODE }).rows[0].checkKey;
  assert.ok(backend.post({ action: 'answerCheck', id: sent.id, key, version: 1, good: true }).ok);
  assert.equal(rows[0][13], 'finalCheck');
  assert.equal(backend.post({ action: 'list', code: CODE }).rows[0].answers.length, 1);
});

test('the private link gives out no more of a name than the member chose to print', () => {
  for (const [credit, name] of [['full', 'Ann Lee'], ['first', 'Ann'], ['id', '']]) {
    const backend = loadBackend();
    const sub = recipe();
    const { id } = send(backend, { ...sub, contributor: { ...sub.contributor, name: 'Ann Lee', credit } });
    const { checkKey } = backend.post({ action: 'list', code: CODE }).rows[0];
    const shown = backend.post({ action: 'check', id, key: checkKey }).submission.contributor;
    assert.equal(shown.name, name);
    assert.equal(shown.wtId, credit === 'first' ? 'not printed' : sub.contributor.wtId);
  }
});

test('a correction in the final check stays open through a status change, and the link follows the status', () => {
  const backend = loadBackend({ today: '2027-01-11' });
  backend.props.set('CLOSES', '2027-01-12');
  const { id } = send(backend, recipe());
  const row = () => backend.post({ action: 'list', code: CODE }).rows[0];
  const link = { id, key: row().checkKey };
  const save = (status, submission) => backend.post({ action: 'save', code: CODE, id, version: row().version, status, notes: '', submission });
  assert.ok(backend.post({ action: 'answerCheck', ...link, version: 1, good: false, text: 'It is 3 cups.' }).ok);
  assert.ok(save('needs changes').ok);
  assert.ok(backend.post({ action: 'answerCheck', ...link, version: 2, good: true }).ok);
  assert.deepEqual(row().answers.map((a) => a.version), [1, 1]);
  assert.equal(finalCheck(row()), 'Needs fixing');
  const edited = structuredClone(row().submission);
  edited.recipe.story += ' More.';
  assert.ok(save('needs changes', edited).ok);
  assert.equal(finalCheck(row()), 'Needs fixing, edited since');
  assert.equal(save('excluded').checkKey, '');
  assert.equal(save('new').checkKey, link.key);

  const nameless = structuredClone(row().submission);
  Object.assign(nameless.contributor, { name: '', credit: 'first' });
  assert.ok(save('new', nameless).ok);
  assert.equal(backend.post({ action: 'check', ...link }).submission.contributor.wtId, nameless.contributor.wtId);
});

// WikiTree's one-time codes have no accents in them, so ask the script itself.
const sameTyped = (backend, id) => backend.isProofreader(id);

test('proofreaders come from the sheet’s own tab, and their sign-in opens nothing of the editors’', () => {
  const backend = loadBackend({ proofreaders: ['Reader-1', 'https://www.wikitree.com/wiki/De_La_Reader-2', '', 'https://www.wikitree.com/wiki/M%C3%BCller-12#Biography', 'https://www.wikitree.com/wiki/%E0%A4%A'] });
  const { session, id } = enterProof(backend, 'Reader-1');
  assert.equal(id, 'Reader-1');
  assert.ok(enterProof(backend, 'De_La_Reader-2').ok, 'a pasted profile address works');
  assert.ok(sameTyped(backend, 'Müller-12'), 'and one with accents');
  assert.ok(enterProof(backend, 'Whitten-1').ok, 'editors can proofread');
  assert.equal(enterProof(backend, 'Someone-1').code, 'not-proofreader');
  assert.equal(enter(backend, 'Reader-1', '~2').code, 'not-editor');
  for (const action of ACTIONS) assert.equal(backend.post({ action, session }).code, 'signed-out', action);
  const editor = enter(backend, 'Whitten-1', '~2').session;
  for (const action of PROOF_ACTIONS) {
    assert.equal(backend.post({ action, session: editor }).code, 'signed-out', 'each page has its own sign-in');
    assert.equal(backend.post({ action, code: CODE }).code, 'signed-out', action);
    assert.equal(backend.post({ action, id: 'Reader-1' }).code, 'signed-out', action);
  }
  backend.tab('Proofreaders').splice(1, 1);
  assert.equal(backend.post({ action: 'proofList', session }).code, 'signed-out', 'taken off the list');
  assert.equal(enterProof(loadBackend(), 'Reader-1').code, 'not-proofreader', 'before the tab is there');
  const other = enterProof(backend, 'De_La_Reader-2', '~2').session;
  assert.ok(backend.post({ action: 'proofList', session: other }).ok);
  backend.post({ action: 'logout', session: other });
  assert.equal(backend.post({ action: 'proofList', session: other }).code, 'signed-out');
});

test('several people check a recipe, each with fresh eyes, and nothing about the recipe changes', () => {
  const backend = loadBackend({ proofreaders: ['Reader-1', 'Reader-2'] });
  const sub = recipe(0, { photos: withPhoto().photos });
  sub.contributor.credit = 'first';
  const first = send(backend, sub);
  send(backend, recipe(1));
  const list = () => backend.post({ action: 'list', code: CODE }).rows;
  const save = (more) => { const r = list()[0]; return backend.post({ action: 'save', code: CODE, id: r.id, version: r.version, status: r.status, notes: 'a private note', ...more }); };
  const one = enterProof(backend, 'Reader-1').session;
  const two = enterProof(backend, 'Reader-2').session;
  assert.deepEqual(backend.post({ action: 'proofList', session: one }).recipes, [], 'only approved recipes');
  assert.equal(backend.post({ action: 'proofOpen', session: one, id: first.id }).code, 'not-found');
  save({ status: 'approved' });
  const before = [...backend.sheets.get(backend.props.get('SHEET_ID'))[1]];

  const opened = backend.post({ action: 'proofOpen', session: one, id: first.id });
  assert.equal(opened.submission.photos[0].data, JPEG);
  const seen = JSON.stringify([opened, backend.post({ action: 'proofList', session: one })]);
  for (const hidden of ['a private note', sub.contributor.wtId, sub.contributor.name, 'loggedInAs', 'consents', 'profileType', 'fileId', 'tokenHash', 'checkKey']) assert.ok(!seen.includes(hidden), hidden);
  const check = (session, more) => backend.post({ action: 'proofSend', session, id: first.id, version: 1, ...more });
  assert.equal(check(one, { good: false, text: ' ' }).code, 'invalid');
  assert.equal(check(one, { good: false, text: 'x'.repeat(2001) }).code, 'too-long');
  assert.equal(check(one, { good: true, version: 9 }).code, 'invalid');
  assert.equal(check(one, { good: true, version: 'x' }).code, 'invalid');
  const sent = check(one, { good: false, text: '=SUM(1)\nshould be 3 cups', id: first.id, by: 'Whitten-1', proofreader: 'Whitten-1' });
  assert.equal(sent.ok, true, sent.error);
  assert.deepEqual(sent.checks.map((c) => [c.by, c.ok, c.text]), [['Reader-1', false, '=SUM(1)\nshould be 3 cups']]);
  assert.deepEqual(backend.post({ action: 'proofOpen', session: two, id: first.id }).checks, [], 'not before your own check');
  assert.equal(backend.post({ action: 'proofList', session: two }).recipes[0].people, 1);
  // The answer to a check is lost, and the page sends it again.
  const twice = { good: true, text: 'Lovely story', proofId: 'a'.repeat(36) };
  assert.equal(check(two, twice).checks.length, 2);
  assert.equal(check(two, twice).checks.length, 2, 'kept once');
  assert.deepEqual([...backend.sheets.get(backend.props.get('SHEET_ID'))[1]], before, 'the recipe’s own row is untouched');
  assert.deepEqual([...backend.tab('Proofreading')[0]], ['id', 'at', 'recipeId', 'title', 'version', 'proofreader', 'vote', 'notes', 'done', 'questions']);

  const [{ proofs }] = list();
  assert.deepEqual(proofs.map((p) => [p.by, p.ok, p.version, p.done]), [['Reader-1', false, 1, ''], ['Reader-2', true, 1, '']]);
  assert.ok(backend.post({ action: 'proofDone', code: CODE, proofId: proofs[1].id, done: true }).done);
  assert.deepEqual(list()[0].proofs.map((p) => Boolean(p.done)), [false, true]);
  assert.equal(backend.post({ action: 'proofDone', code: CODE, proofId: proofs[1].id, done: false }).done, '');
  for (const proofId of ['', 'id', 'made-up', undefined]) assert.equal(backend.post({ action: 'proofDone', code: CODE, proofId, done: true }).code, 'not-found');

  const row = list()[0];
  row.submission.recipe.title = 'Edited';
  save({ submission: row.submission });
  const mine = backend.post({ action: 'proofList', session: one }).recipes[0];
  assert.ok(mine.mine.version < mine.version, 'edited since they checked it');
  assert.equal(check(one, { good: true }).edited, true);
  assert.equal(check(one, { good: true, version: mine.version }).edited, false);
  for (let i = 0; i < 17; i += 1) assert.ok(check(one, { good: true }).ok);
  assert.equal(check(one, { good: true }).code, 'full');
  save({ status: 'needs changes' });
  assert.equal(check(two, { good: true }).code, 'not-found');
});

test('checks survive a sorted tab, a missing heading, and a recipe from before 0.7.0', () => {
  const backend = loadBackend({ proofreaders: ['Reader-1'] });
  const first = send(backend, recipe());
  const row = backend.sheets.get(backend.props.get('SHEET_ID'))[1];
  const old = JSON.parse(row[12]);
  delete old.contentVersion;
  Object.assign(row, { 3: 'approved', 7: '2', 12: JSON.stringify(old) });
  const { session } = enterProof(backend, 'Reader-1');
  const list = () => backend.post({ action: 'list', code: CODE }).rows[0];
  list();
  backend.tab('Proofreading').length = 0; // the tab was made, but its heading never arrived
  const check = (more) => backend.post({ action: 'proofSend', session, id: first.id, version: 2, ...more });
  assert.equal(check({ good: false, text: 'one' }).checks.length, 1);
  backend.tab('Proofreading')[1][1] = '2026-12-01T00:00:00.000Z';
  assert.equal(check({ good: true, text: 'two' }).checks.length, 2);
  backend.tab('Proofreading').reverse(); // newest first, with the heading at the bottom
  assert.deepEqual(list().proofs.map((p) => p.text), ['one', 'two']);
  assert.equal(backend.post({ action: 'proofList', session }).recipes[0].mine.text, 'two');
  assert.ok(backend.post({ action: 'proofDone', code: CODE, proofId: list().proofs[0].id, done: true }).ok);
  assert.deepEqual(list().proofs.map((p) => Boolean(p.done)), [true, false]);
  backend.post({ action: 'save', code: CODE, id: first.id, version: 2, status: 'approved', notes: 'only a note' });
  const { mine, version } = backend.post({ action: 'proofList', session }).recipes[0];
  assert.equal(mine.version, version, 'a note is not an edit');
});

test('the editors’ list makes the two tabs once, after the recipes', () => {
  const backend = loadBackend();
  send(backend, recipe());
  for (let i = 0; i < 2; i += 1) assert.equal(backend.post({ action: 'list', code: CODE }).rows.length, 1);
  assert.deepEqual(backend.tab('Proofreaders').map((r) => [...r]), [['WikiTree ID', 'Notes (only for you)']]);
  assert.equal(backend.tab('Proofreading').length, 1);
});

test('everything the final check page lets a member type fits in one answer', () => {
  const page = readFileSync(new URL('../app/check.html', import.meta.url), 'utf8');
  const script = readFileSync(new URL('../app/js/check.js', import.meta.url), 'utf8');
  const line = Number(script.match(/makeChecklist\(.*max: (\d+)/)[1]);
  const box = Number(page.match(/id="Fix-text"[^>]*maxlength="(\d+)"/)[1]);
  const topics = [...page.matchAll(/data-topic="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(topics.length >= 7);
  const text = [...topics.map((t) => `${t}: ${'x'.repeat(line)}`), 'y'.repeat(box)].join('\n');
  const backend = loadBackend();
  const sent = send(backend, recipe());
  const [row] = backend.post({ action: 'list', code: CODE }).rows;
  const answered = backend.post({ action: 'answerCheck', id: sent.id, key: row.checkKey, version: row.version, good: false, text });
  assert.ok(answered.ok, answered.error);
  assert.equal(answered.answer.text, text);
});

const person = (change = {}) => ({ Id: 7, Name: 'Real-7', FirstName: 'Ann', LastNameAtBirth: 'Real', LastNameCurrent: 'Married', IsLiving: 0, Privacy: 60, DataStatus: { BirthDate: 'guess' }, BirthDate: '1880-00-00', BirthLocation: 'Ohio', DeathDate: '1950-02-03', DeathLocation: 'Maine', ...change });
const claim = (change = {}) => recipe(0, { ancestor: { profileType: 'public', relationship: 'aunt', permission: false, wtId: 'Real-7', name: 'Forged Name', surname: 'Name', born: '1 May 1990', birthPlace: 'Secret', died: '', deathPlace: 'Secret', country: 'us', ...change } });

test('WikiTree, not the page, says who the relative is', () => {
  const stored = (profile, sub, more) => {
    const backend = loadBackend();
    if (profile) backend.state.profiles['Real-7'] = profile;
    const answer = send(backend, sub, more);
    const row = answer.ok ? backend.post({ action: 'list', code: CODE }).rows[0] : null;
    assert.equal(backend.get().received, answer.ok ? 1 : 0);
    return { code: answer.code, a: row?.submission.ancestor, row, backend };
  };
  const real = stored(person(), claim());
  assert.deepEqual([real.a.name, real.a.surname, real.a.born, real.a.birthPlace, real.a.died, real.a.deathPlace, real.a.relationship], ['Ann (Real) Married', '', 'about 1880', 'Ohio', '3 February 1950', 'Maine', 'aunt']);
  const asked = real.backend.state.asked.at(-1);
  assert.deepEqual([asked.action, asked.key, asked.appId], ['getProfile', 'Real-7', 'wikitreecookbook']);

  assert.equal(stored(null, claim()).code, 'profile', 'no such profile');
  assert.equal(stored(person({ IsLiving: 1 }), claim()).code, 'living');
  assert.equal(stored(person({ IsLiving: 1 }), claim({ profileType: 'limited', permission: true })).code, 'living');
  assert.equal(stored(person({ Privacy: 30 }), claim()).code, 'profile', 'not public');
  assert.equal(stored(person(), claim({ profileType: 'limited', permission: true })).a.name, 'Ann (Real) Married', 'nothing private about an open profile');

  // A private profile: only the ID and a decade are public.
  const closed = { Id: 7, Name: 'Real-7', IsLiving: 0, DeathDateDecade: '1950s', Privacy: 20 };
  const without = stored(closed, claim({ profileType: 'limited', wtId: '' }), { profileId: 'Real-7' });
  assert.deepEqual([without.a.wtId, without.a.name, without.a.surname, without.a.born, without.a.birthPlace], ['', '', '', '', ''], 'no permission, no details');
  assert.ok(!JSON.stringify(without.row).includes('Real-7'), 'an ID that is only for checking is not kept');
  assert.equal(stored(closed, claim({ profileType: 'limited', wtId: '' })).code, 'profile', 'nothing to check');
  const ticked = stored(closed, claim({ profileType: 'limited', permission: true }));
  assert.deepEqual([ticked.a.wtId, ticked.a.name, ticked.a.deathUnconfirmed], ['Real-7', 'Forged Name', undefined]);

  // Nothing public says they have died: kept for the editors to check, and an editor's save doesn't lose the note.
  const silent = stored({ Id: 7, Name: 'Real-7', Privacy: 20 }, claim({ profileType: 'limited', permission: true }));
  const died = (row) => flags(row.submission).some((f) => f.startsWith('Check that they have died'));
  assert.ok(died(silent.row));
  const saved = silent.backend.post({ action: 'save', code: CODE, id: silent.row.id, version: 1, status: 'new', notes: '', submission: silent.row.submission });
  assert.ok(died(saved), saved.error);
});

test('nothing is stored while WikiTree is not answering, and a stranger can’t make the script ask it', () => {
  const backend = loadBackend();
  const first = send(backend, recipe());
  const count = backend.state.asked.length;
  assert.equal(send(backend, recipe(), { id: first.id, token: 'guess' }).code, 'not-yours');
  assert.equal(backend.state.asked.length, count);
  backend.state.wikiTreeDown = true;
  assert.equal(send(backend, recipe(), { id: first.id, token: first.token }).code, 'profile');
  assert.equal(backend.post({ action: 'list', code: CODE }).rows[0].version, 1);
});

test('the script reads a profile the same way the page does', () => {
  const backend = loadBackend();
  const samples = [...PEOPLE, person(), person({ Prefix: 'Dr', MiddleName: 'B', Suffix: 'Jr', LastNameCurrent: 'Real' }), person({ LastNameAtBirth: 'Unknown', DataStatus: { DeathDate: 'before' } }),
    person({ FirstName: '', RealName: 'Annie', BirthDate: '0000-00-00', BirthDateDecade: '1870s', DeathDate: '1950-02-00' }), { Id: 1, Name: 'X-1' }, { Id: 1, Name: 'X-1', FirstName: 'A', BirthDateDecade: '1890s' }, { Id: 1, Name: 'X-1', FirstName: 'A', BirthDate: '1990-00-00' },
    { Id: 1, FirstName: 'A', IsLiving: '1' }, { Id: 1, FirstName: 'A', BirthDate: '1700-01-01' }, { Id: 1, FirstName: 'A', BirthDateDecade: 'unknown', DeathDate: '1999-12-31' }];
  for (const p of samples) {
    const label = JSON.stringify(p);
    assert.deepEqual(backend.run('profileFacts_', p), factsOf(p), label);
    const type = classify(p, p).type;
    assert.equal(backend.run('profileLife_', p), type === 'living' ? 'living' : type === 'hidden' ? '' : 'died', label);
  }
});
