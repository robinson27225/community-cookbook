// Names, privacy, login, recipe checks, costs, and the page plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, displayName, ancestorLabel, siblingLabel, relationshipFor, cleanWikiTreeId, isWikiTreeId } from '../app/js/people.js';
import { classify, printableAncestor, isLiving } from '../app/js/privacy.js';
import { checkLogin, startLogin, cleanAddress, COOKIE_NAME } from '../app/js/login.js';
import { blankSubmission, problems, flags, creditName, lines, pastCap, progress, CONSENTS, TERMS_VERSION, RECIPE_CAP, startingCredit } from '../app/js/recipe.js';
import { printCost, minimumPrice, royalty } from '../app/js/cost.js';
import { coverSize, printWidth } from '../app/js/cover.js';
import { planBook, placeKey, ancestorKey, CONTENTS_ROWS, INDEX_ROWS, TIGHT_ROWS } from '../app/js/book.js';
import { permissionsCsv, csvCell } from '../app/js/report.js';
import { exactPageSize } from '../app/js/pdfsize.js';
import { photosToSend, placeOf, sizeOf, withoutBullet, isHeading } from '../app/js/recipe.js';
import { photoLink, fullPhotoPath, cropPixels, downloadPhoto } from '../app/js/photos.js';
import { adjustCrop } from '../app/js/crop.js';
import { WikiTree, AncestorReader } from '../app/js/wikitree.js';
import { countryFromPlace, countryName, countryList, flagUri, isFlagCode, currentFlag } from '../app/js/countries.js';
import { FLAGS } from '../app/js/flags.js';
import { categorize } from '../app/js/categories.js';
import { recipeBlocks, countUnits, tidyCut } from '../app/js/blocks.js';
import { entries, filterEntries, sortEntries, nextSort, setSort, keptSort, checksFound, finalCheck, proofCheck, NOTHING_TO_CHECK } from '../app/js/queue.js';
import { readGroups, READ_LABELS } from '../app/js/readbar.js';
import { thanksLines, notThanked } from '../app/js/bookview.js';
import { PEOPLE, view, answer } from '../tools/mock-wikitree.mjs';
import { fictional } from '../tools/fictional.mjs';

const YEAR = 2026;
const byName = (name) => PEOPLE.find((p) => p.Name === name);
const look = (name, viewer) => classify(view(byName(name), viewer), view(byName(name), ''), YEAR);

test('dates and names read the WikiTree way', () => {
  assert.equal(formatDate('1907-11-14'), '14 November 1907');
  assert.equal(formatDate('1907-00-00', 'guess'), 'about 1907');
  assert.equal(formatDate('1907-05-00', 'before'), 'before May 1907');
  assert.equal(formatDate('0000-00-00'), '');
  assert.equal(displayName({ FirstName: 'Mary', MiddleName: 'Jane', LastNameAtBirth: 'Smith', LastNameCurrent: 'Jones' }), 'Mary Jane (Smith) Jones');
  assert.equal(cleanWikiTreeId(' https://www.wikitree.com/wiki/Van_Dyke-3?x=1 '), 'Van_Dyke-3');
  assert.ok(isWikiTreeId('Müller-12'));
  assert.ok(!isWikiTreeId('Smith'));
});

test('relationships', () => {
  assert.equal(ancestorLabel(1, 'Female'), 'mother');
  assert.equal(ancestorLabel(3, 'Male'), 'great-grandfather');
  assert.equal(ancestorLabel(5, 'Female'), '3rd great-grandmother');
  assert.equal(siblingLabel(1, 'Female'), 'aunt');
  assert.equal(siblingLabel(3, 'Male'), '2nd great-uncle');
  const people = new Map([[1, { Id: 1, Name: 'A-1', Mother: 2 }], [2, { Id: 2, Name: 'B-1', Mother: 3 }], [3, { Id: 3, Name: 'C-1' }]]);
  assert.equal(relationshipFor(people, 'A-1', { Id: 3, Gender: 'Female' }), 'grandmother');
  assert.equal(relationshipFor(people, 'A-1', { Id: 9, Gender: 'Female', Mother: 3 }), 'aunt');
  assert.equal(relationshipFor(people, 'A-1', { Id: 9, Gender: 'Male' }), '');
});

test('adoptive and birth parents both give a relationship', () => {
  // Mother (2) is adoptive and BioMother (4) is the birth mother. A negative number is a parent hidden by privacy.
  const people = new Map([
    [1, { Id: 1, Name: 'A-1', Mother: 2, BioMother: 4, BioFather: -1 }],
    [2, { Id: 2, Name: 'B-1', Mother: 3 }], [3, { Id: 3, Name: 'C-1' }],
    [4, { Id: 4, Name: 'D-1', Father: 5 }], [5, { Id: 5, Name: 'E-1' }],
  ]);
  assert.equal(relationshipFor(people, 'A-1', { Id: 2, Gender: 'Female' }), 'mother');
  assert.equal(relationshipFor(people, 'A-1', { Id: 4, Gender: 'Female' }), 'mother');
  assert.equal(relationshipFor(people, 'A-1', { Id: 3, Gender: 'Female' }), 'grandmother');
  assert.equal(relationshipFor(people, 'A-1', { Id: 5, Gender: 'Male' }), 'grandfather');
  assert.equal(relationshipFor(people, 'A-1', { Id: 9, Gender: 'Male', BioFather: 5 }), 'uncle');
});

test('ancestors are read nearest first, never more than 100 people at a time', async () => {
  const asked = [];
  // Five generations, then a sixth of 64 and a seventh of 128.
  const size = (from) => ({ 0: 63, 6: 64, 7: 128 })[from] ?? 0;
  const fetchImpl = async (url, { body }) => {
    const p = Object.fromEntries(new URLSearchParams(body));
    const [from, to, start, limit] = [Number(p.minGeneration ?? 0), Number(p.ancestors), Number(p.start), Number(p.limit)];
    asked.push([from, to, start]);
    assert.ok(limit <= 100 && p.appId);
    const count = Math.max(0, Math.min(limit, size(from) - start));
    const people = Object.fromEntries(Array.from({ length: count }, (_, i) => [from * 1000 + start + i + 1, { Id: from * 1000 + start + i + 1 }]));
    return { ok: true, status: 200, json: async () => [{ status: '', people }] };
  };
  const reader = new AncestorReader(new WikiTree({ fetchImpl }), 'A-1', false);
  const counts = [];
  for (let i = 0; i < 9 && !reader.done; i++) { await reader.next(); counts.push(reader.people.size); }
  assert.deepEqual(asked, [[0, 5, 0], [6, 6, 0], [7, 7, 0], [7, 7, 100], [8, 8, 0]]);
  assert.deepEqual(counts, [63, 127, 227, 255, 255]);
  assert.ok(reader.done);
});

test('a public deceased profile prints in full', () => {
  const info = look('Demo-Public-4', '');
  assert.equal(info.type, 'public');
  const a = printableAncestor(info, 'Demo-Public-4', { relationship: 'great-grandmother' });
  assert.equal(a.name, 'Nora (Madeup) Invented');
  assert.equal(a.surname, 'Madeup');
  assert.equal(a.born, '1884');
  assert.equal(a.wtId, 'Demo-Public-4');
});

test('a limited profile prints only what logged-out visitors see, unless permitted field by field', () => {
  const info = look('Demo-Private-3', 'Demo-Member-1');
  assert.equal(info.type, 'limited');
  assert.equal(info.screen.born, '9 June 1921');
  assert.ok(info.privateOnly.includes('born'));
  const plain = printableAncestor(info, 'Demo-Private-3', { relationship: 'grandmother', include: { born: true } });
  assert.equal(plain.born, '', 'a field tick does nothing without the permission tick');
  assert.equal(plain.birthPlace, '');
  assert.equal(plain.died, '1990s');
  assert.ok(!JSON.stringify(plain).includes('Sampleville'));
  const some = printableAncestor(info, 'Demo-Private-3', { relationship: 'grandmother', permission: true, include: { born: true } });
  assert.equal(some.born, '9 June 1921');
  assert.equal(some.birthPlace, '');
});

test('a private profile is not called public just because the member is logged out', () => {
  for (const viewer of ['', 'Demo-Visitor-2']) {
    const info = look('Demo-Private-3', viewer);
    assert.equal(info.type, 'limited');
    assert.deepEqual(info.privateOnly, []);
    const a = printableAncestor(info, 'Demo-Private-3', { relationship: 'grandmother', permission: true, include: { born: true } });
    assert.equal(a.born, '');
    assert.doesNotMatch(JSON.stringify(a), /1921|Sampleville/);
  }
});

test('a living relative is never printed, whatever is ticked', () => {
  const info = look('Demo-Living-2', 'Demo-Member-1');
  assert.equal(info.type, 'living');
  const out = printableAncestor(info, 'Demo-Living-2', { relationship: 'mother', permission: true, name: 'Marian', include: { born: true } });
  assert.deepEqual(out, { profileType: 'living', relationship: 'mother', permission: false, wtId: '', name: '', surname: '', born: '', birthPlace: '', died: '', deathPlace: '', country: '' });
  const sub = structuredClone(fictional(1)[0].submission);
  sub.ancestor = out;
  assert.ok(problems(sub).some((p) => /who has died/.test(p)));
  assert.ok(flags(sub).includes('Living relative: leave out'));
});

test('not trusted or logged out: a living profile shows and prints nothing from WikiTree', () => {
  for (const viewer of ['', 'Demo-Visitor-2']) {
    const info = look('Demo-Living-2', viewer);
    assert.equal(info.type, 'living');
    assert.equal(info.screen.name, '');
    assert.doesNotMatch(JSON.stringify(info), /Marian|1952|Exampletown/);
  }
});

test('living is presumed only for recent births with no death recorded', () => {
  assert.ok(isLiving({ BirthDate: '1950-01-01' }, YEAR));
  assert.ok(!isLiving({ BirthDate: '1850-01-01' }, YEAR));
  assert.ok(!isLiving({ BirthDate: '1950-01-01', IsLiving: 0 }, YEAR));
  assert.ok(!isLiving({ BirthDate: '1950-01-01', DeathDateDecade: '2000s' }, YEAR));
  assert.equal(classify({ FirstName: 'A', BirthPlace: 'x' }, { Id: 1, Name: 'A-1' }, YEAR).type, 'hidden', 'no sign of death: cannot be included');
  assert.equal(classify({ Id: 1, Name: 'A-1' }, { Id: 1, Name: 'A-1' }, YEAR).type, 'hidden');
  const nameOnly = { FirstName: 'A', Privacy: 60 };
  assert.equal(classify(nameOnly, nameOnly, YEAR).type, 'hidden', 'a public profile with no dates and no flag is not assumed dead');
  const old = { FirstName: 'A', Privacy: 60, BirthDate: '1850-00-00' };
  assert.equal(classify(old, old, YEAR).type, 'public');
  const unnamed = { Id: 1, Name: 'A-1', IsLiving: 0 };
  assert.equal(classify(unnamed, unnamed, YEAR).type, 'limited', 'known to have died, nothing else visible');
});

test('lookUp asks as a visitor without the login, and as the member with it', async () => {
  const asked = [];
  const wt = new WikiTree({ apiUrl: 'x', fetchImpl: async (_, o) => { asked.push(o.credentials); const params = Object.fromEntries(new URLSearchParams(o.body)); assert.ok(params.appId); return { ok: true, status: 200, json: async () => answer(params, o.credentials === 'include' ? 'Demo-Member-1' : '') }; } });
  const found = await wt.lookUp('Demo-Private-3', true);
  assert.deepEqual(asked, ['omit', 'include']);
  assert.equal(found.publicView.BirthLocation, undefined);
  assert.match(found.memberView.BirthLocation, /Sampleville/);
  asked.length = 0;
  await wt.lookUp('Demo-Private-3', false);
  assert.deepEqual(asked, ['omit'], 'logged out never sends a login');
  assert.equal((await wt.lookUp('Nobody-9', false)).found, false);
});

const fakePage = (href, cookie = '') => {
  const jar = new Map(cookie ? cookie.split('; ').map((c) => c.split('=')) : []);
  return {
    doc: { get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); }, set cookie(text) { const [pair, ...rest] = text.split('; '); const [k, v] = pair.split('='); if (rest.some((r) => r.startsWith('expires'))) jar.delete(k); else jar.set(k, v); } },
    loc: { href },
    hist: { replaced: '', replaceState(_, __, url) { this.replaced = url; } },
  };
};
const fakeWt = (reply) => ({ sent: [], async post(p) { this.sent.push(p); return reply(p); } });

test('login: the authcode is exchanged once, saved, and removed from the address', async () => {
  const env = fakePage('https://apps.wikitree.com/apps/x/?authcode=abc#test');
  const wt = fakeWt(() => ({ clientLogin: { result: 'Success', username: 'Demo-Member-1', userid: 7 } }));
  const out = await checkLogin(wt, env);
  assert.deepEqual(out.user, { name: 'Demo-Member-1', id: '7' });
  assert.equal(env.hist.replaced, 'https://apps.wikitree.com/apps/x/#test');
  assert.match(env.doc.cookie, new RegExp(`${COOKIE_NAME}=Demo-Member-1`));
});

test('login: a saved login is checked, and forgotten when it has expired', async () => {
  const saved = `${COOKIE_NAME}=Demo-Member-1; WikiTreeAPI_userId=7`;
  const live = await checkLogin(fakeWt(() => ({ clientLogin: { result: 'ok' } })), fakePage('https://a.test/', saved));
  assert.equal(live.user.name, 'Demo-Member-1');
  const env = fakePage('https://a.test/', saved);
  const gone = await checkLogin(fakeWt(() => ({ clientLogin: { result: 'error' } })), env);
  assert.deepEqual(gone, { user: null, problem: 'expired' });
  assert.equal(env.doc.cookie, '');
  assert.deepEqual(await checkLogin(fakeWt(() => ({})), fakePage('https://a.test/')), { user: null, problem: '' });
  assert.equal((await checkLogin(fakeWt(() => ({ clientLogin: { result: 'Fail' } })), fakePage('https://a.test/?authcode=bad'))).problem, 'failed');
});

test('login: the button posts to WikiTree with an appId and a return address', () => {
  const inputs = {};
  let submitted = false;
  const doc = { createElement: (tag) => (tag === 'form' ? { appendChild: (i) => { inputs[i.name] = i.value; }, submit: () => { submitted = true; } } : {}), body: { appendChild: () => {} } };
  startLogin({ doc, loc: { href: 'https://a.test/x?authcode=old' }, apiUrl: 'https://api.wikitree.com/api.php' });
  assert.ok(submitted);
  assert.equal(inputs.action, 'clientLogin');
  assert.equal(inputs.appId, 'wikitreecookbook');
  assert.equal(inputs.returnURL, 'https://a.test/x');
  let form;
  startLogin({ doc: { ...doc, createElement: (tag) => { const made = doc.createElement(tag); if (tag === 'form') form = made; return made; } }, loc: { href: 'https://a.test/x' }, newTab: 'a-new-tab' });
  assert.equal(form.target, 'a-new-tab', 'a new tab, when this one holds unsaved work');
  assert.equal(cleanAddress('https://a.test/?a=1&authcode=2'), 'https://a.test/?a=1');
});

test('recipe checks and editor flags', () => {
  const sub = blankSubmission(2027);
  assert.ok(problems(sub).length >= 6);
  const good = fictional(1)[0].submission;
  assert.deepEqual(problems(good), []);
  assert.ok(problems({ ...good, consents: { ...good.consents, publish: false } }).includes('Tick all the permission boxes.'));
  assert.deepEqual(lines('a\r\n\n  b  '), ['a', 'b']);
  const odd = structuredClone(good);
  odd.ancestor = { ...odd.ancestor, profileType: 'limited', permission: true, wtId: 'X-1' };
  odd.contributor.loggedInAs = 'Other-2';
  odd.photos = [{ slot: 'dish', dpi: 90 }];
  assert.deepEqual(flags(odd, { ancestorCounts: new Map([['X-1', 2]]) }), ['Private details, permission ticked', 'Logged in as Other-2', 'Low-resolution photo', 'Repeat ancestor']);
  assert.equal(creditName({ name: 'Robin Sample', wtId: 'S-1', credit: 'first' }), 'Robin');
  assert.equal(creditName({ name: 'Robin Sample', wtId: 'S-1', credit: 'id' }), 'S-1');
});

test('costs match the plan’s table, read from KDP', () => {
  const table = [[134, 9.71, 16.19, 4.42, 8.84, 14.36, 23.94], [234, 16.21, 27.02, 6.97, 11.62, 20.86, 34.77], [334, 22.71, 37.85, 9.52, 15.87, 27.36, 45.6], [434, 29.21, 48.69, 12.07, 20.12, 33.86, 56.44]];
  for (const [pages, p, pm, s, sm, h, hm] of table) {
    assert.deepEqual([printCost('paperback-premium', pages), printCost('paperback-standard', pages), printCost('hardcover-premium', pages)], [p, s, h]);
    assert.deepEqual([minimumPrice(p), minimumPrice(s), minimumPrice(h)], [pm, sm, hm]);
  }
  assert.equal(printCost('paperback-premium', 32), 3.6);
  assert.equal(printCost('paperback-standard', 634), null);
  assert.equal(printCost('hardcover-premium', 60), null);
  assert.equal(royalty('paperback-premium', 234, 29.99), 1.78);
});

test('cover size follows KDP’s spine formula', () => {
  const c = coverSize('paperback-premium', 234);
  assert.equal(c.spine, 0.5492);
  assert.equal(c.width, 12.7992);
  assert.equal(c.height, 9.25);
  assert.ok(c.spineText);
  assert.ok(!coverSize('paperback-standard', 72).spineText);
  assert.equal(coverSize('hardcover-premium', 200), null);
});

test('every recipe spreads over a left and right page, and listed page numbers are true', () => {
  for (const count of [1, 7, 50, 100, 300]) {
    const subs = fictional(count).map((r) => r.submission);
    const plan = planBook(subs);
    assert.equal(plan.total % 2, 0);
    assert.ok(plan.total >= 24);
    plan.pages.forEach((p, i) => { assert.equal(p.number, i + 1); assert.equal(p.side, (i + 1) % 2 ? 'right' : 'left'); });
    const stories = plan.pages.filter((p) => p.type === 'story');
    assert.equal(stories.length, count);
    for (const s of stories) {
      assert.equal(s.side, 'left');
      const next = plan.pages[s.number];
      assert.equal(next.type, 'recipe');
      assert.equal(next.sub, s.sub);
    }
    for (const p of plan.pages.filter((x) => x.type === 'chapter-title')) assert.equal(p.side, 'left');
    const pageOf = new Map(stories.map((s) => [s.number, s.sub]));
    const contents = plan.pages.filter((p) => p.type === 'contents').flatMap((p) => p.rows);
    assert.ok(plan.pages.filter((p) => p.type === 'contents').every((p) => p.rows.length <= (p.tight ? TIGHT_ROWS : CONTENTS_ROWS)));
    for (const sub of subs) assert.ok(contents.some((r) => r.label === sub.recipe.title && pageOf.get(Number(r.numbers))?.recipe.title === sub.recipe.title));
    const index = plan.pages.filter((p) => p.type === 'index');
    assert.ok(index.every((p) => p.rows.length <= (p.tight ? TIGHT_ROWS : INDEX_ROWS)));
    const listed = index.filter((p) => p.title === 'Contributors').flatMap((p) => p.rows).flatMap((r) => r.numbers.split(', ').map(Number));
    assert.deepEqual(listed.sort((a, b) => a - b), [...pageOf.keys()], 'no page number is dropped');
    assert.ok(subs.every((s) => !('__page' in s)));
  }
});

test('each chapter ends with two facing notes pages, and a three-page recipe gets one of its own', () => {
  const subs = fictional(12).map((r) => r.submission);
  const long = subs[0];
  long.recipe.title = 'Sambar (Lentil Stew)';
  const { pages } = planBook(subs, new Map([[long, { story: ['a'], recipe: ['b', 'c'] }]]));
  const after = pages.findLastIndex((p) => p.sub === long) + 1;
  assert.deepEqual([pages[after].type, pages[after].side, pages[after].about], ['notes', 'right', 'Sambar']);
  assert.equal(pages.filter((p) => p.about).length, 1, 'the other notes pages are plain');
  for (const [i, p] of pages.entries()) {
    if (p.type !== 'chapter-title') continue;
    assert.deepEqual([p.side, pages[i + 1].type, pages[i + 1].side], ['left', 'chapter-list', 'right']);
    let end = i + 2;
    while (!['chapter-title', 'index'].includes(pages[end].type)) end += 1;
    assert.deepEqual(pages.slice(end - 2, end).map((x) => [x.type, x.side]), [['notes', 'left'], ['notes', 'right']]);
  }
});

test('a list that spills over by a few lines is pulled back with smaller type', () => {
  const pagesFor = (count) => planBook(fictional(count).map((r) => r.submission)).pages.filter((p) => p.type === 'index' && p.title === 'Recipes A to Z').map((p) => [p.rows.length, p.tight]);
  assert.deepEqual(pagesFor(34), [[34, false]]);
  assert.deepEqual(pagesFor(36), [[36, true]]);
  assert.deepEqual(pagesFor(39), [[39, true]]);
  assert.deepEqual(pagesFor(40), [[34, false], [6, false]]);
});

test('the ancestors index shows each printable WikiTree ID, and keeps namesakes apart', () => {
  const subs = fictional(3).map((r) => r.submission);
  for (const [i, sub] of subs.entries()) sub.ancestor = { ...sub.ancestor, name: 'Nora Madeup', surname: 'Madeup', wtId: i < 2 ? `Madeup-${i + 1}` : '' };
  subs.push({ ...structuredClone(subs[0]), ancestor: { ...subs[0].ancestor, name: '', wtId: 'Secret-1' } });
  const rows = planBook(subs).pages.filter((p) => p.title === 'Ancestors and Relatives').flatMap((p) => p.rows);
  assert.deepEqual(rows.map((r) => [r.label, r.tag]), [['Madeup, Nora', ''], ['Madeup, Nora', 'Madeup-1'], ['Madeup, Nora', 'Madeup-2']]);
});

test('index keys leave out people who are not named', () => {
  assert.equal(placeKey('Raton, Colfax, New Mexico, United States'), 'United States, New Mexico');
  assert.equal(ancestorKey({ name: 'Nora (Madeup) Invented', surname: 'Madeup' }), 'Madeup, Nora (Invented)');
  assert.equal(ancestorKey({ name: 'Nora Anne Madeup', surname: 'Madeup' }), 'Madeup, Nora Anne');
  assert.equal(ancestorKey({ name: '', surname: '' }), '');
});

test('PDF page sizes are made exact without moving other bytes', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj <</Type /Page /MediaBox [0 0 440.88 666]>> endobj\n2 0 obj <</MediaBox [0 0 440.88 666]>>\n', 'latin1');
  const out = exactPageSize(pdf, 6.125, 9.25);
  assert.equal(out.found, 2);
  assert.equal(out.bytes.length, pdf.length);
  assert.match(Buffer.from(out.bytes).toString('latin1'), /\/MediaBox \[0 0 441 666 *\]/);
  const cover = exactPageSize(Buffer.from('<</MediaBox [0 0 922.07996 666]>>'), 12.7992, 9.25);
  assert.match(Buffer.from(cover.bytes).toString('latin1'), /0 0 921.542 666/);
  const tight = exactPageSize(Buffer.from('<</MediaBox [0 0 920.88 666]>>'), 12.7945, 9.25);
  assert.match(Buffer.from(tight.bytes).toString('latin1'), /0 0 921.2 666 *\]/, 'fewer decimals when space is short');
  assert.throws(() => exactPageSize(Buffer.from('<</MediaBox [0 0 612 792]>>'), 6.125, 9.25), /not 6.125 by 9.25/);
  assert.throws(() => exactPageSize(Buffer.from('nothing'), 6.125, 9.25), /No pages/);
});

test('the permissions list cannot run formulas', () => {
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  const csv = permissionsCsv(fictional(2));
  assert.equal(csv.split('\r\n').length, 3);
});

test('only the cropped picture is sent, never the original', () => {
  const [fresh, stored] = photosToSend([
    { slot: 'story', data: 'new', original: { data: 'whole picture' }, crop: { x: 0 }, size: 40 },
    { slot: 'dish', data: 'old', fileId: 'f1', original: { data: 'whole picture' } },
  ]);
  assert.deepEqual(fresh, { slot: 'story', size: 40, data: 'new' });
  assert.deepEqual(stored, { slot: 'dish', fileId: 'f1' });
});

test('picture links: WikiTree addresses are tidied, others must be secure', () => {
  const live = 'https://www.wikitree.com';
  const full = 'https://www.wikitree.com/photo.php/c/c7/Jones-59319-2.jpg';
  for (const input of [full, 'http://wikitree.com/photo.php/c/c7/Jones-59319-2.jpg', 'www.wikitree.com/photo.php/c/c7/Jones-59319-2.jpg', '/photo.php/thumb/c/c7/Jones-59319-2.jpg/300px-Jones-59319-2.jpg']) {
    assert.deepEqual(photoLink(input, live), { url: full }, input);
  }
  assert.equal(fullPhotoPath('/photo.php/c/c7/A.jpg'), '/photo.php/c/c7/A.jpg');
  assert.match(photoLink('https://www.wikitree.com/photo/jpg/Ihda-1', live).error, /photo\.php/);
  assert.ok(photoLink('https://www.wikitree.com/wiki/Ihda-1', live).error);
  assert.ok(photoLink('http://example.org/a.jpg', live).error);
  assert.ok(photoLink('javascript:alert(1)', live).error);
  assert.ok(photoLink('', live).error);
  assert.deepEqual(photoLink('https://example.org/a.jpg', live), { url: 'https://example.org/a.jpg' });
});

test('picture downloads send the login only to WikiTree, and explain failures', async () => {
  const sent = [];
  const blocked = async (url, o) => { sent.push(o.credentials); assert.equal(o.cache, 'no-store', 'a saved copy would be refused'); throw new TypeError('Failed to fetch'); };
  await assert.rejects(downloadPhoto('https://example.org/a.jpg', blocked), /Save it to your computer/);
  await assert.rejects(downloadPhoto('https://www.wikitree.com/photo.php/a.jpg', blocked), /Save it/);
  await assert.rejects(downloadPhoto('https://www.wikitree.com.example.org/photo.php/a.jpg', blocked), /Save it/);
  assert.deepEqual(sent, ['omit', 'include', 'omit']);
  await assert.rejects(downloadPhoto('https://example.org/a', async () => ({ ok: true, blob: async () => ({ type: 'text/html', size: 1 }) })), /not lead to a picture/);
  await assert.rejects(downloadPhoto('https://example.org/a', async () => ({ ok: false, status: 404 })), /404/);
});

test('cropping stays inside the picture', () => {
  assert.deepEqual(cropPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 1000, 800), { x: 250, y: 400, w: 500, h: 400 });
  assert.deepEqual(cropPixels({ x: 0.9, y: 0, w: 0.9, h: 2 }, 100, 100), { x: 90, y: 0, w: 10, h: 100 });
  assert.deepEqual(adjustCrop({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 'move', 1, -1), { x: 0.6, y: 0, w: 0.4, h: 0.4 });
  const smaller = adjustCrop({ x: 0, y: 0, w: 1, h: 1 }, 'nw', 2, 2);
  assert.ok(smaller.w > 0.04 && smaller.h > 0.04 && smaller.x + smaller.w <= 1.000001);
});

test('photo place and size fall back safely, and pasted lists are tidied', () => {
  assert.equal(placeOf({ slot: 'story' }), 'top-right');
  assert.equal(placeOf({ slot: 'dish', place: 'toString' }), 'bottom-right');
  assert.equal(placeOf({ slot: 'dish', place: 'top' }), 'top');
  assert.deepEqual([sizeOf({}), sizeOf({ size: 10 }), sizeOf({ size: '55' }), sizeOf({ size: 400 })], [0, 0, 55, 100]);
  assert.equal(withoutBullet('• Two eggs'), 'Two eggs');
  assert.equal(withoutBullet('- Two eggs'), 'Two eggs');
  assert.equal(withoutBullet('-18 degrees'), '-18 degrees');
  assert.ok(isHeading('FOR THE SAUCE OR GLAZE'));
  assert.ok(isHeading('For the frosting:'));
  assert.ok(!isHeading('2 EGGS'));
  assert.ok(!isHeading('Two eggs'));
});

test('a linked photo needs an owner, and is flagged for editors', () => {
  const sub = structuredClone(fictional(1)[0].submission);
  sub.photos = [{ slot: 'story', caption: '', credit: '', sourceUrl: 'https://www.wikitree.com/photo.php/a.jpg' }];
  assert.ok(problems(sub).includes('Say who owns the story page photo: fill in “Owner or collection” under it.'));
  assert.ok(flags(sub).includes('Linked photo: check permission'));

  sub.photos.unshift({ slot: 'dish', caption: '', credit: '  ', sourceUrl: 'https://www.wikitree.com/photo.php/b.jpg' });
  assert.ok(problems(sub).includes('Say who owns the story page photo and the recipe page photo: fill in “Owner or collection” under each.'));
  sub.photos[1].credit = 'Used with permission';
  assert.ok(problems(sub).includes('Say who owns the recipe page photo: fill in “Owner or collection” under it.'));
  sub.photos[0].sourceUrl = ''; // an uploaded picture needs no owner
  assert.ok(!problems(sub).some((p) => /who owns/.test(p)));
});

test('a photo credit starts as a family photo, never as the member, and a linked one starts empty', () => {
  assert.equal(startingCredit(undefined, ''), 'Family photo collection');
  assert.equal(startingCredit('  ', ''), 'Family photo collection');
  assert.equal(startingCredit('Used with permission', ''), 'Used with permission');
  assert.equal(startingCredit(undefined, 'https://www.wikitree.com/photo.php/a.jpg'), '');
  assert.equal(startingCredit('Family photo collection', 'https://www.wikitree.com/photo.php/a.jpg'), '', 'a new link is asked about again');
  assert.equal(startingCredit('Adams family collection', 'https://www.wikitree.com/photo.php/a.jpg'), 'Adams family collection');
});

test('profile photos are listed with full and small addresses, photos first', async () => {
  const wt = new WikiTree({ apiUrl: 'x', fetchImpl: async (_, o) => ({ ok: true, status: 200, json: async () => answer(Object.fromEntries(new URLSearchParams(o.body)), '') }) });
  const found = await wt.getPhotos('Demo-Public-4', false);
  assert.deepEqual(found.map((p) => p.isSource), [false, true]);
  assert.match(found[0].full, /\/photo\.php\/a\/ab\/Demo-family\.png$/);
  assert.match(found[0].thumb, /300px-/);
  assert.deepEqual(await wt.getPhotos('Demo-Private-3-nobody', false), []);
});

test('terms are agreed by version, and recipes past the planned size are flagged', () => {
  const sub = structuredClone(fictional(1)[0].submission);
  sub.consents.terms = false;
  assert.ok(problems(sub).includes('Tick all the permission boxes.'));
  sub.termsVersion = '2026-01-01';
  assert.ok(flags(sub).includes('Agreed to earlier terms'));
  sub.termsVersion = '';
  assert.ok(flags(sub).includes('No terms agreement'));
  assert.deepEqual(Object.keys(CONSENTS), Object.keys(blankSubmission(2027).consents));
  const csv = permissionsCsv(fictional(1));
  assert.match(csv, /"Terms version","Agreed on"/);
  assert.ok(csv.includes(`"${TERMS_VERSION}","2026-12-07"`));

  const rows = Array.from({ length: RECIPE_CAP + 3 }, (_, i) => ({ id: `r${i}`, status: i === 0 ? 'excluded' : 'new', created: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
  assert.deepEqual([...pastCap(rows.toReversed())], [`r${RECIPE_CAP + 1}`, `r${RECIPE_CAP + 2}`]);
  assert.ok(flags(sub, { overCap: true }).includes(`Past the first ${RECIPE_CAP}`));
});

test('the terms page, the app, and the storage script name the same terms', async () => {
  const { readFile } = await import('node:fs/promises');
  const [page, script] = await Promise.all(['../app/terms.html', '../apps-script/Code.gs'].map((f) => readFile(new URL(f, import.meta.url), 'utf8')));
  assert.ok(script.includes(`var TERMS_VERSION = '${TERMS_VERSION}'`));
  const shown = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${TERMS_VERSION.slice(0, 10)}T12:00:00Z`));
  assert.ok(page.includes(`Version of ${shown}`));
  assert.ok(CONSENTS.terms.includes(shown));
});

test('a flag comes from the last words of a place, with England, Scotland, Wales, and Northern Ireland kept apart', () => {
  assert.equal(countryFromPlace('County Clare, Ireland'), 'ie');
  assert.equal(countryFromPlace('Boston, Suffolk, Massachusetts, United States'), 'us');
  assert.equal(countryFromPlace('Newark, New Jersey, USA'), 'us');
  assert.equal(countryFromPlace('Kirkwall, Orkney, Scotland, United Kingdom'), 'gb-sct');
  assert.equal(countryFromPlace('Belfast, County Antrim, Northern Ireland'), 'gb-nir');
  assert.equal(countryFromPlace('Santa Fe, New Mexico, United States'), 'us'); // not Mexico
  assert.equal(countryFromPlace('Atlanta, Georgia, United States'), 'us'); // not Georgia the country
  assert.equal(countryFromPlace('Savannah, Georgia'), '', 'the state or the country: no guess');
  assert.equal(countryFromPlace('Abidjan, Côte d’Ivoire'), 'ci');
  assert.equal(countryFromPlace('Somewhere, Ohio'), '');
  assert.equal(countryFromPlace(''), '');
  assert.equal(countryName('gb-eng'), 'England');
  assert.equal(countryName('us'), 'United States');
  assert.equal(countryName('nope'), '');
  assert.ok(countryList().length > 250 && countryList().every((c) => c.name && isFlagCode(c.code)));
});

test('every flag is a small safe picture', () => {
  for (const [code, svg] of Object.entries(FLAGS)) {
    assert.match(svg, /^<svg [^>]*viewBox="0 0 512 512"/, code);
    assert.doesNotMatch(svg, /<script|<image|<foreignObject|href=|on\w+=/i, code);
    assert.ok(svg.length < 5000, code);
  }
  assert.match(flagUri('ie'), /^data:image\/svg\+xml/);
  assert.equal(flagUri('<script>'), '');
});

test('the flag is the member’s own pick and prints only for a relative who can be in the book', () => {
  const pub = printableAncestor(look('Demo-Public-4', ''), 'Demo-Public-4', { relationship: 'great-grandmother', country: 'ie' });
  assert.equal(pub.country, 'ie');
  assert.equal(printableAncestor(look('Demo-Public-4', ''), 'Demo-Public-4', { relationship: 'x', country: '<b>' }).country, '');
  assert.equal(printableAncestor(look('Demo-Private-3', ''), 'Demo-Private-3', { relationship: 'grandmother', country: 'us' }).country, 'us');
  assert.equal(printableAncestor(look('Demo-Living-2', 'Demo-Member-1'), 'Demo-Living-2', { relationship: 'mother', country: 'us' }).country, '');
});

test('the progress bar counts toward the goal and never overfills', () => {
  assert.deepEqual(progress(0), { text: `0 of ${RECIPE_CAP} recipes so far: ${RECIPE_CAP} to go!`, percent: 0 });
  assert.deepEqual(progress(37, 100), { text: '37 of 100 recipes so far: 63 to go!', percent: 37 });
  assert.deepEqual(progress(104, 100), { text: 'We reached our goal of 100! 104 recipes so far.', percent: 100 });
});

test('the proofreading bar puts each recipe in one group, and the storage script has the same groups', async () => {
  const { readFile } = await import('node:fs/promises');
  const script = await readFile(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  assert.deepEqual(readGroups([]), [0, 0, 0, 0, 0]);
  assert.deepEqual(readGroups([0, 0, 1, 2, 3, 4, 9]), [2, 1, 1, 1, 2]);
  assert.equal(Number(script.match(/READ_GROUPS = (\d+)/)[1]), READ_LABELS.length);
});

test('a place that only shares a country’s name gives no flag', () => {
  for (const place of ['Scotland, Windham, Connecticut', 'Savannah, Georgia, British Colonial America', 'Lebanon, Pennsylvania', 'Mexico, Oswego, New York', 'Belgrade, Yugoslavia']) assert.equal(countryFromPlace(place), '', place);
  assert.equal(countryFromPlace('Mexico, Oswego, New York, United States'), 'us');
  assert.equal(countryFromPlace('Belgrade, Serbia'), 'rs');
  assert.equal(countryFromPlace('Narbonne, Aude, Occitanie, France'), 'fr');
  assert.equal(countryFromPlace('Leeds, Yorkshire, United Kingdom'), 'gb');
  assert.equal(countryFromPlace('Kappeln, Schleswig-Holstein, Deutschland'), 'de');
});

test('each country is listed once, and retired codes give today’s flag', () => {
  const all = countryList().map((c) => c.name);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(['yu', 'fx', 'uk', 'su', 'an'].map(currentFlag), ['rs', 'fr', 'gb', 'ru', 'cw']);
  assert.equal(flagUri('yu'), flagUri('rs'));
  assert.equal(countryName('fx'), 'France');
  assert.equal(currentFlag('toString'), '');
});

test('someone known only by a decade may be younger than its first year', () => {
  assert.ok(isLiving({ BirthDateDecade: '1920s' }, 2026), 'could be 1929');
  assert.ok(!isLiving({ BirthDateDecade: '1910s' }, 2026));
  assert.ok(!isLiving({ BirthDate: '1920-01-01' }, 2026));
  const p = { FirstName: 'A', Privacy: 60, BirthDateDecade: '1920s' };
  assert.equal(classify(p, p, 2026).type, 'living');
  assert.equal(classify({ ...p, IsLiving: 0 }, p, 2026).type, 'living', 'either view is enough to refuse');
  const died = { ...p, DeathDateDecade: '2000s' };
  assert.equal(classify(died, died, 2026).type, 'public');
});

test('IDs may start with an apostrophe', () => {
  assert.ok(isWikiTreeId("'t_Hart-1"));
  assert.equal(cleanWikiTreeId('’t Hart-1'), "'t_Hart-1");
  assert.equal(cleanWikiTreeId('https://www.wikitree.com/wiki/%27t_Hart-1'), "'t_Hart-1");
  assert.ok(!isWikiTreeId("'-1"));
});

test('the index files people under a surname only when it stands on its own in the printed name', () => {
  assert.equal(ancestorKey({ name: 'Nora Secretan', surname: 'Secret' }), 'Nora Secretan');
  assert.equal(ancestorKey({ name: 'Grace Grace', surname: 'Grace' }), 'Grace, Grace');
  assert.equal(ancestorKey({ name: 'Ann Lee Leeson', surname: 'Lee' }), 'Lee, Ann Leeson');
  assert.equal(ancestorKey({ name: 'Rosa Del Canto Canabes', surname: 'Del Canto Canabes' }), 'Del Canto Canabes, Rosa');
  const info = { type: 'public', screen: { name: 'Nora Secretan' }, open: {}, privateOnly: [], surname: 'Secret' };
  assert.equal(printableAncestor(info, 'X-1').surname, '');
});

test('everyday titles land in the right chapter', () => {
  const chapter = (title) => categorize({ title, ingredients: [] });
  const want = {
    'Cookies & Candy': ['Peanut Butter Fudge', 'Peanut Butter Cookies', 'Butter Tea Cookies'],
    'Main Dishes': ['Butter Chicken', 'Jambalaya'],
    'Preserves, Sauces & Drinks': ['Strawberry Jam', 'Apple Butter', 'Pumpkin Butter Recipe', 'Honey Butter', 'Iced Tea', 'Hot Cider'],
    'Cakes, Pies & Desserts': ['Peanut Butter Pie', 'Tea Cake', 'Apple Butter Cake'],
    'Breads & Breakfast': ['Cider Doughnuts', 'Butter Rolls'],
  };
  for (const [name, titles] of Object.entries(want)) for (const title of titles) assert.equal(chapter(title), name, title);
});

test('words are cut between blocks or sentences, never lost, and never just after a heading', () => {
  const sub = structuredClone(fictional(1)[0].submission);
  const sentence = 'Stir it well and wait. ';
  sub.recipe.directions = ['For the cake:', 'Mix.', sentence.repeat(60).trim(), 'For the icing:', 'Beat.'];
  sub.recipe.source = 'A card.';
  const blocks = recipeBlocks(sub);
  const words = (list) => list.map((b) => b.text).join(' ').split(/\s+/).join(' ');
  for (let units = 1; units < countUnits(blocks); units++) {
    const [here, later] = tidyCut(blocks, units);
    assert.ok(here.length, String(units));
    assert.equal(words([...here, ...later]), words(blocks), String(units));
    assert.ok(countUnits(here) <= units);
    if (here.length > 1) assert.ok(here.at(-1).kind !== 'heading' && !here.at(-1).subhead, String(units));
    if (later[0]?.carried && here.length > 1) assert.match(here.at(-1).text, /\.$/);
  }
  assert.deepEqual(blocks.filter((b) => b.kind === 'step').map((b) => b.number ?? 0), [0, 1, 2, 0, 3]);
});

test('a longer recipe takes more pages, and the next one still starts on a left page', () => {
  const subs = fictional(5).map((r) => r.submission);
  const part = (name) => ({ blocks: [], first: true, name });
  const shares = new Map([[subs[0], { story: [part('a')], recipe: [part('b'), part('c')] }], [subs[1], { story: [part('a'), part('d')], recipe: [part('b'), part('c')] }]]);
  const plan = planBook(subs, shares);
  const of = (sub) => plan.pages.filter((p) => p.sub === sub);
  assert.deepEqual(of(subs[0]).map((p) => [p.type, p.part.name]), [['story', 'a'], ['recipe', 'b'], ['recipe', 'c']]);
  assert.equal(of(subs[1]).length, 4);
  for (const sub of subs) {
    const mine = of(sub);
    assert.equal(mine[0].side, 'left');
    mine.forEach((p, i) => assert.equal(p.number, mine[0].number + i));
    assert.ok(plan.pages.some((p) => p.type === 'contents' && p.rows.some((r) => r.label === sub.recipe.title && r.numbers === String(mine[0].number))));
  }
});

test('a cover of any page count can be given its exact size', () => {
  for (let pages = 24; pages <= 828; pages++) {
    const { width } = coverSize('paperback-premium', pages);
    const print = printWidth(width);
    assert.ok(print >= width - 1e-6);
    // Chrome writes whole pixels (3/4 point) in steps of 0.24 point.
    const points = Math.round(Math.round((print * 96 * 0.75) / 0.24) * 24) / 100;
    assert.ok(!Number.isInteger(points), `${pages} pages`);
    const out = exactPageSize(Buffer.from(`<</MediaBox [0 0 ${points} 666]>>`), width, 9.25);
    const wrote = Number(Buffer.from(out.bytes).toString('latin1').match(/0 0 ([\d.]+)/)[1]);
    assert.ok(Math.abs(wrote - width * 72) <= 0.051, `${pages} pages: ${wrote}`);
  }
});

test('the editors’ list sorts and filters by column', () => {
  const make = (id, title, name, wtId, status, day, change = {}) => {
    const submission = structuredClone(fictional(1)[0].submission);
    Object.assign(submission.recipe, { title, category: change.category ?? 'Other' });
    Object.assign(submission.contributor, { name, wtId, loggedInAs: wtId, credit: 'first' });
    Object.assign(submission.ancestor, { name: change.relative ?? 'Nora Madeup', wtId: `Old-${id}` });
    submission.photos = change.photo ? [{ slot: 'dish', dpi: 300 }] : [];
    return { id, status, created: `2026-12-0${id}T00:00:00Z`, updated: `2026-12-${day}T00:00:00Z`, submission };
  };
  const list = entries([
    make('1', 'Pagach', 'Zoë Vale', 'Vale-1', 'approved', '20', { category: 'Main Dishes', photo: true }),
    make('2', 'apple Cake', 'Ann Lee', 'Lee-22', 'new', '24', { category: 'Cakes, Pies & Desserts', relative: 'Linnéa O’Dell' }),
    make('3', 'Bread', 'Bo Lee', 'Lee-3', 'needs changes', '22', { category: 'Breads & Breakfast' }),
  ]);
  const ids = (l) => l.map((e) => e.row.id).join('');
  const sorted = (key, down) => ids(sortEntries(list, key ? [{ key, down }] : []));
  assert.equal(sorted('', false), '123');
  assert.equal(sorted('recipe', false), '231');
  assert.equal(sorted('recipe', true), '132');
  assert.equal(sorted('chapter', false), '312', 'the book’s order');
  assert.equal(sorted('status', false), '231', 'the order the work goes in');
  assert.equal(sorted('updated', true), '231');
  assert.equal(sorted('check', true), '231', 'ties stay in the order they arrived');
  const found = (wanted) => ids(filterEntries(list, wanted));
  assert.equal(found({}), '123');
  assert.equal(found({ contributor: 'zoe' }), '1');
  assert.equal(found({ contributor: 'LEE-' }), '23', 'an ID is found even when only a first name is shown');
  assert.equal(found({ relative: "linnea o'dell" }), '2');
  assert.equal(found({ contributor: 'lee', status: 'new' }), '2');
  assert.equal(found({ check: 'No photo' }), '23');
  assert.equal(found({ check: NOTHING_TO_CHECK }), '1');
  assert.equal(found({ recipe: '  ' }), '123');
  assert.deepEqual(checksFound(list), ['No photo']);
  let now = nextSort([], 'recipe'); assert.deepEqual(now, [{ key: 'recipe', down: false }]);
  now = nextSort(now, 'recipe'); assert.deepEqual(now, [{ key: 'recipe', down: true }]);
  now = nextSort(now, 'recipe'); assert.deepEqual(now, []);
  assert.deepEqual(nextSort(now, 'updated'), [{ key: 'updated', down: true }], 'newest first');
});

test('the editors’ list sorts by one column, then by the next', () => {
  const make = (id, title, status) => { const r = structuredClone(fictional(1)[0]); r.submission.recipe.title = title; return { ...r, id, status, created: `2026-12-0${id}T00:00:00Z` }; };
  const list = entries([make('1', 'Pie', 'approved'), make('2', 'Stew', 'new'), make('3', 'Bread', 'approved'), make('4', 'Cake', 'new')]);
  const ids = (sorts) => sortEntries(list, sorts).map((e) => e.row.id).join('');
  const status = { key: 'status', down: false };
  assert.equal(ids([status]), '2413');
  assert.equal(ids([status, { key: 'recipe', down: false }]), '4231');
  assert.equal(ids([status, { key: 'recipe', down: true }]), '2413');
  assert.equal(ids([{ key: 'status', down: true }, { key: 'recipe', down: false }]), '3142');

  const two = setSort(setSort([], 0, 'status'), 1, 'recipe');
  assert.deepEqual(two.map((s) => s.key), ['status', 'recipe']);
  assert.deepEqual(nextSort(two, 'recipe'), [status, { key: 'recipe', down: true }], 'a heading in the sort is turned around in place');
  assert.deepEqual(nextSort(two, 'chapter').map((s) => s.key), ['chapter']);
  assert.deepEqual(setSort(two, 0, 'recipe').map((s) => s.key), ['recipe'], 'a column is never used twice');
  assert.deepEqual(setSort(two, 2, 'status').map((s) => s.key), ['recipe', 'status']);
  assert.deepEqual(setSort(two, 0, '').map((s) => s.key), ['recipe']);

  assert.deepEqual(keptSort({ key: 'recipe', down: true }), [{ key: 'recipe', down: true }], 'kept by 0.6.1');
  assert.deepEqual(keptSort([status, status, { key: 'gone' }, null]), [status]);
  assert.deepEqual(keptSort(undefined), []);
});

test('a "Note:" in the directions is not a step', () => {
  const sub = structuredClone(fictional(1)[0].submission);
  sub.recipe.directions = ['Mix.', 'Note: use a big bowl.', '2. NOTE: it is sticky.', 'Bake.', 'Notes:', 'Notice the color.', 'NOTE: DO NOT STIR'];
  const steps = recipeBlocks(sub).filter((b) => b.kind === 'step');
  assert.deepEqual(steps.map((b) => b.number ?? (b.note ? 'note' : 'heading')), [1, 'note', 'note', 2, 'heading', 3, 'note']);
  assert.equal(steps[2].text, 'NOTE: it is sticky.');
});

test('the editors’ list shows what each member said in the final check, and never loses a correction', () => {
  const fix = (version) => ({ ok: false, version });
  const good = (version) => ({ ok: true, version });
  const row = (id, answers, contentVersion) => { const r = structuredClone(fictional(1)[0]); return { ...r, id, created: `2026-12-1${id}T00:00:00Z`, answers, submission: { ...r.submission, contentVersion } }; };
  const rows = [
    row('1', undefined, 2), row('2', [fix(2), good(3)], 3), row('3', [fix(3)], 3), row('4', [good(3)], 4),
    row('5', [fix(3), good(3)], 3), row('6', [fix(3), good(3)], 4), row('7', [fix(3)], 4),
  ];
  assert.deepEqual(rows.map(finalCheck), ['No answer', 'Looks good', 'Needs fixing', 'Looks good, edited since', 'Needs fixing', 'Needs fixing, edited since', 'Needs fixing, edited since']);
  const asked = (questions, ...answers) => ({ ...row('8', answers, 3), questions });
  const reply = (ok, text = '') => ({ ok, text, version: 3, replies: [{ q: 'How big?', a: '9 inches' }] });
  assert.equal(finalCheck(asked('How big?', reply(true))), 'Answers to read');
  assert.equal(finalCheck(asked('How big?', reply(false))), 'Answers to read');
  assert.equal(finalCheck(asked('How big?', reply(false, 'And it is 3 cups.'))), 'Needs fixing');
  assert.equal(finalCheck(asked('', reply(true))), 'Looks good');
  const list = entries(rows);
  assert.deepEqual(filterEntries(list, { final: 'Needs fixing' }).map((e) => e.row.id), ['3', '5', '6', '7']);
  assert.deepEqual(sortEntries(list, [{ key: 'final', down: true }]).map((e) => e.row.id), ['3', '5', '6', '7', '4', '2', '1']);
});

test('the editors’ list counts the proofreaders of each recipe, and notes wait until they are marked done', () => {
  const say = (by, version, ok = true, text = '', done = '') => ({ id: by, by, version, ok, text, done });
  const row = (id, proofs) => ({ id, status: 'approved', created: `2026-12-0${id}T00:00:00Z`, proofs, submission: { ...fictional(1)[0].submission, contentVersion: 3 } });
  const rows = [
    row('1', undefined), row('2', [say('A-1', 3)]), row('3', [say('A-1', 3), say('a-1', 3), say('B-2', 3)]), row('4', [say('A-1', 2)]),
    row('5', [say('A-1', 3, true, 'a thought')]), row('6', [say('A-1', 3, false, 'fix it'), say('B-2', 3)]), row('7', [say('A-1', 2, false, 'fix it', '2027-01-09')]),
  ];
  assert.deepEqual(rows.map((r) => proofCheck(r).text), ['Not checked', '1 check', '2 checks', '1 check, edited since', 'Notes to read (1 check)', 'Needs fixing (2 checks)', '1 check, edited since']);
  const list = entries(rows);
  assert.deepEqual(filterEntries(list, { proof: '1 check' }).map((e) => e.row.id), ['2', '4', '7']);
  assert.deepEqual(sortEntries(list, [{ key: 'proof', down: true }]).map((e) => e.row.id), ['6', '5', '3', '2', '4', '7', '1']);
});

test('approving a recipe settles the notes that are an editor\u2019s call, and only those', () => {
  const sub = structuredClone(fictional(1)[0].submission);
  Object.assign(sub.ancestor, { profileType: 'limited', permission: true, wtId: 'X-1' });
  sub.contributor.loggedInAs = '';
  sub.photos = [{ slot: 'dish', dpi: 90, sourceUrl: 'https://example.com/a.jpg' }];
  const more = { ancestorCounts: new Map([['X-1', 2]]) };
  const open = ['Private details, permission ticked', 'Sent logged out', 'Low-resolution photo', 'Linked photo: check permission', 'Repeat ancestor'];
  assert.deepEqual(flags(sub, more), open);
  assert.deepEqual(flags(sub, { ...more, approved: true }), []);
  assert.deepEqual(flags({ ...sub, photos: [] }, { approved: true }), []);
  assert.deepEqual(flags({ ...sub, contributor: { ...sub.contributor, loggedInAs: 'Other-2' } }, { approved: true }), []);
  assert.deepEqual(flags({ ...sub, changedAfterReview: true }, { ...more, approved: true }), ['Changed by the member since your last save', ...open]);
  const serious = structuredClone(sub);
  serious.ancestor.permission = false;
  serious.consents = {};
  serious.termsVersion = '';
  assert.deepEqual(flags(serious, { approved: true, overCap: true }), [`Past the first ${RECIPE_CAP}`, 'Limited privacy', 'Permission box missing', 'No terms agreement']);
  serious.ancestor.profileType = 'living';
  assert.ok(flags(serious, { approved: true }).includes('Living relative: leave out'));
  const shown = (status) => entries([{ id: '1', status, created: '2026-12-01T00:00:00Z', submission: sub }])[0].check;
  assert.deepEqual(shown('approved'), []);
  for (const status of ['new', 'needs changes']) assert.ok(shown(status).includes('Low-resolution photo'), status);
});

test('the thank-you page is there only with names, and nobody who proofread is forgotten', () => {
  const subs = fictional(12).map((r) => r.submission);
  const types = (options) => planBook(subs, new Map(), options).pages.map((p) => p.type);
  assert.ok(!types().includes('thanks'));
  const pages = types({ thanks: true });
  assert.equal(pages[pages.indexOf('thanks') + 1], 'join');
  assert.equal(pages.length % 2, 0);
  assert.deepEqual(thanksLines(' Ann (Reader-1)\n\n Bo \n'), ['Ann (Reader-1)', 'Bo']);
  const rows = [{ proofs: [{ by: 'Reader-1' }, { by: 'De_La_Cook-3' }] }, { proofs: [{ by: 'Reader-12' }, { by: 'Reader-1' }] }, {}];
  assert.deepEqual(notThanked(rows, 'Ann (reader-1)\nJo, De La Cook-3'), ['Reader-12']);
  assert.deepEqual(notThanked(rows, 'Ann (Reader-12)'), ['De_La_Cook-3', 'Reader-1']);
});
