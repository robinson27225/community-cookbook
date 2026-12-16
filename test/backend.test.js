// apps-script/Code.gs, run against stand-in Google services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBackend } from '../tools/gas-stubs.mjs';
import { fictional } from '../tools/fictional.mjs';
import { createServer } from '../tools/serve.mjs';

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
  assert.deepEqual(early.get(), { ok: true, open: false, early: true, opens: '2026-12-07', closes: '2027-01-10', version: '0.5.1', received: 0 });
  assert.equal(send(early, recipe()).code, 'closed');
  assert.equal(send(early, recipe(), { code: 'wrong' }).code, 'closed');
  assert.ok(send(early, recipe(), { code: CODE }).ok);
  assert.ok(loadBackend({ today: '2027-01-10' }).get().open);
  assert.ok(send(loadBackend({ today: '2027-01-10 16:59' }), recipe()).ok);
  const closing = loadBackend({ today: '2027-01-10 17:00' });
  assert.equal(closing.get().open, false);
  assert.equal(closing.get().early, false);
  assert.equal(send(closing, recipe()).code, 'closed');
  assert.equal(send(loadBackend({ today: '2027-01-11' }), recipe()).code, 'closed');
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
  const save = (status) => assert.ok(backend.post({ action: 'save', code: CODE, id: first.id, version: 1, status, notes: '' }).ok);
  save('excluded');
  assert.equal(backend.get().received, 1);
  save('needs changes');
  assert.equal(backend.post({ action: 'status' }).received, 2);
  assert.deepEqual(Object.keys(backend.get()).sort(), ['closes', 'early', 'ok', 'open', 'opens', 'received', 'version']);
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
  assert.ok(backend.post({ action: 'saveSettings', code: CODE, settings: { title: 'Book', price: '12.5', art: 'x' } }).ok);
  assert.deepEqual(backend.post({ action: 'settings', code: CODE }).settings.price, 12.5);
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
