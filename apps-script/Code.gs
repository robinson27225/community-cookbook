/**
 * WikiTree Community Cookbook: receives recipes and keeps them in the team's Drive folder.
 *
 * Setup (once): paste this file into a new Apps Script project, run `setup`, read the editor code in the log,
 * then Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone".
 *
 * Nothing is ever overwritten: every change writes a new numbered file in that recipe's folder.
 * No email addresses are collected.
 */

var FOLDER_ID = '1VJ7oTwLepaoCOWBCIdNo5gm9kRuqQY4z'; // the team folder "community-cookbook"
var SHEET_NAME = 'Cookbook submissions';
var TIME_ZONE = 'America/New_York';
var CLOSING_TIME = '17:00'; // Eastern, on the CLOSES date; the submit page says "5 PM ET" (app/js/submit.js)
var COLUMNS = ['id', 'created', 'updated', 'status', 'contributorId', 'title', 'category', 'version', 'fileId', 'folderId', 'tokenHash', 'notes', 'data'];
var STATUSES = ['new', 'needs changes', 'approved', 'excluded'];
var MAX_REQUEST = 14000000;
var MAX_PHOTO_BYTES = 5000000;
var PHOTO_PLACES = ['top-left', 'top-right', 'top', 'bottom-left', 'bottom-right', 'bottom'];
var SCRIPT_VERSION = '0.5.1';
var TERMS_VERSION = '2026-11-30.2'; // must match app/js/recipe.js; change both with app/terms.html
var PRINTABLE_TYPES = ['public', 'limited']; // relatives who have died: the only ones that can go in the book

/** Run once from the editor. Safe to run again: it keeps what already exists. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var folder = DriveApp.getFolderById(FOLDER_ID);
  if (!props.getProperty('SHEET_ID')) {
    var book = SpreadsheetApp.create(SHEET_NAME);
    book.getSheets()[0].appendRow(COLUMNS);
    DriveApp.getFileById(book.getId()).moveTo(folder);
    props.setProperty('SHEET_ID', book.getId());
  }
  if (!props.getProperty('SUBMISSIONS_ID')) props.setProperty('SUBMISSIONS_ID', folder.createFolder('submissions').getId());
  if (!props.getProperty('EXPORTS_ID')) props.setProperty('EXPORTS_ID', folder.createFolder('exports').getId());
  if (!props.getProperty('OPENS')) props.setProperty('OPENS', '2026-12-07');
  if (!props.getProperty('CLOSES')) props.setProperty('CLOSES', '2027-01-10');
  if (!props.getProperty('EDITOR_CODE')) props.setProperty('EDITOR_CODE', Utilities.getUuid().replace(/-/g, '').slice(0, 16));
  Logger.log('Editor code (keep it private): ' + props.getProperty('EDITOR_CODE'));
  Logger.log('Recipes open ' + props.getProperty('OPENS') + ' to ' + props.getProperty('CLOSES') + ' at ' + CLOSING_TIME + ' (Eastern). Change OPENS and CLOSES under Project Settings > Script properties.');
}

function doGet() {
  return reply_(publicStatus_());
}

function doPost(e) {
  try {
    var text = e && e.postData && e.postData.contents;
    if (!text) fail_('Nothing was sent.', 'empty');
    if (text.length > MAX_REQUEST) fail_('That is too much to send at once. Use smaller photos.', 'too-big');
    var body = JSON.parse(text);
    var actions = {
      status: publicStatus_,
      submit: submit_,
      mine: mine_,
      list: editor_(list_),
      photo: editor_(photo_),
      save: editor_(save_),
      settings: editor_(settings_),
      saveSettings: editor_(saveSettings_),
    };
    if (!actions.hasOwnProperty(body.action)) fail_('Unknown request.', 'unknown');
    return reply_(actions[body.action](body));
  } catch (error) {
    if (error && error.known) return reply_({ ok: false, error: error.message, code: error.code });
    console.error(error);
    return reply_({ ok: false, error: 'The cookbook storage had a problem. Please try again.', code: 'server' });
  }
}

function reply_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message, code) {
  var error = new Error(message);
  error.known = true;
  error.code = code;
  throw error;
}

function prop_(name) {
  var value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) fail_('The cookbook storage is not set up yet.', 'not-set-up');
  return value;
}

function status_() {
  var now = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm');
  var today = now.slice(0, 10);
  var opens = prop_('OPENS');
  var closes = prop_('CLOSES');
  return { ok: true, open: today >= opens && now < closes + ' ' + CLOSING_TIME, early: today < opens, opens: opens, closes: closes, version: SCRIPT_VERSION };
}

/** The status plus how many recipes count toward the goal: all but the excluded ones. Only the number is given out. */
function publicStatus_() {
  var status = status_();
  try {
    status.received = rows_().filter(function (r) { return r.id && r.status !== 'excluded'; }).length;
  } catch (error) {
    console.error(error); // the page works without the progress bar
  }
  return status;
}

function isEditor_(code) {
  return Boolean(code) && String(code) === prop_('EDITOR_CODE');
}

function editor_(handler) {
  return function (body) {
    if (!isEditor_(body.code)) {
      Utilities.sleep(1500); // slow down guessing
      fail_('That editor code is not right.', 'bad-code');
    }
    return handler(body);
  };
}

// ---- checking what arrives ----

function text_(value, max) {
  return String(value === undefined || value === null ? '' : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max).trim();
}

function textList_(value, count, max) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, count).map(function (line) { return text_(line, max); }).filter(Boolean);
}

/** Keep only the expected fields, and drop every detail about anyone not shown to have died. */
function clean_(input) {
  var s = input || {};
  var c = s.contributor || {};
  var a = s.ancestor || {};
  var r = s.recipe || {};
  var consents = s.consents || {};
  var type = ['public', 'limited', 'living', 'hidden'].indexOf(a.profileType) >= 0 ? a.profileType : '';
  var ancestor = {
    profileType: type,
    relationship: text_(a.relationship, 60),
    permission: a.permission === true,
    wtId: text_(a.wtId, 100),
    name: text_(a.name, 90),
    surname: text_(a.surname, 60),
    born: text_(a.born, 40),
    birthPlace: text_(a.birthPlace, 200),
    died: text_(a.died, 40),
    deathPlace: text_(a.deathPlace, 200),
    country: /^[a-z]{2}(-[a-z]{3})?$/.test(a.country) ? String(a.country) : '',
  };
  if (PRINTABLE_TYPES.indexOf(type) < 0) {
    ancestor.permission = false;
    ['wtId', 'name', 'surname', 'born', 'birthPlace', 'died', 'deathPlace', 'country'].forEach(function (key) { ancestor[key] = ''; });
  }
  return {
    edition: Number(s.edition) || 0,
    contributor: {
      wtId: text_(c.wtId, 100),
      name: text_(c.name, 90),
      credit: ['full', 'id', 'first'].indexOf(c.credit) >= 0 ? c.credit : 'full',
      loggedInAs: text_(c.loggedInAs, 100),
    },
    ancestor: ancestor,
    recipe: {
      title: text_(r.title, 70),
      category: text_(r.category, 40),
      story: text_(r.story, 2000),
      yield: text_(r.yield, 60),
      ingredients: textList_(r.ingredients, 40, 120),
      directions: textList_(r.directions, 60, 600),
      source: text_(r.source, 200),
    },
    photos: [],
    consents: {
      ownWords: consents.ownWords === true,
      photoRights: consents.photoRights === true,
      noLiving: consents.noLiving === true,
      publish: consents.publish === true,
      terms: consents.terms === true,
    },
    termsVersion: /^\d{4}-\d{2}-\d{2}(\.\d)?$/.test(s.termsVersion) ? String(s.termsVersion) : '',
    agreedAt: '', // set here when the recipe arrives, never taken from the page
  };
}

function require_(sub) {
  if (!/^[^\s\/\\?#]+.*-\d+$/.test(sub.contributor.wtId)) fail_('Add your WikiTree ID.', 'invalid');
  if (!sub.recipe.title || !sub.recipe.story || !sub.recipe.ingredients.length || !sub.recipe.directions.length) fail_('The recipe needs a title, a story, ingredients, and directions.', 'invalid');
  if (!sub.ancestor.profileType || !sub.ancestor.relationship) fail_('Say who the recipe is connected to.', 'invalid');
  if (sub.ancestor.profileType === 'living') fail_('The cookbook is for relatives who have died. Living people can’t be in the book.', 'living');
  if (PRINTABLE_TYPES.indexOf(sub.ancestor.profileType) < 0) fail_('WikiTree does not show that this relative has died, so they can’t be included yet.', 'living');
  var c = sub.consents;
  if (!(c.ownWords && c.photoRights && c.noLiving && c.publish && c.terms)) fail_('Tick all the permission boxes. If a box is new, reload the page.', 'invalid');
  if (sub.termsVersion !== TERMS_VERSION) fail_('The contributor terms have changed. Reload the page, read them, and tick the box again.', 'terms');
}

/** Check each photo. New ones carry data; unchanged ones name a file this recipe already has. */
function checkPhotos_(photos, previous) {
  if (!Array.isArray(photos)) return [];
  if (photos.length > 2) fail_('Send two photos at most.', 'invalid');
  var slots = {};
  return photos.map(function (p) {
    var slot = p && p.slot;
    if ((slot !== 'story' && slot !== 'dish') || slots[slot]) fail_('A photo was not understood.', 'invalid');
    slots[slot] = true;
    var out = { slot: slot, caption: text_(p.caption, 90), credit: text_(p.credit, 60), width: Number(p.width) || 0, height: Number(p.height) || 0, dpi: Number(p.dpi) || 0 };
    // Where the photo sits, how wide it is (0 means fit the space), and the address it was copied from.
    out.place = PHOTO_PLACES.indexOf(p.place) >= 0 ? p.place : '';
    out.size = Number(p.size) >= 25 ? Math.min(100, Math.round(Number(p.size))) : 0;
    var source = text_(p.sourceUrl, 400);
    out.sourceUrl = /^https:\/\/[^\s]+$/.test(source) ? source : '';
    if (p.data) {
      var match = String(p.data).match(/^data:image\/jpeg;base64,([A-Za-z0-9+\/]+=*)$/);
      if (!match) fail_('Photos must be JPEG pictures.', 'invalid');
      var bytes = Utilities.base64Decode(match[1]);
      if (bytes.length > MAX_PHOTO_BYTES) fail_('A photo is too large.', 'too-big');
      if ((bytes[0] & 255) !== 0xff || (bytes[1] & 255) !== 0xd8 || (bytes[2] & 255) !== 0xff) fail_('Photos must be JPEG pictures.', 'invalid');
      out.bytes = bytes;
    } else {
      var known = previous.filter(function (old) { return old.fileId === p.fileId; })[0];
      if (!known) fail_('A photo is missing. Choose it again.', 'invalid');
      out.fileId = known.fileId;
    }
    return out;
  });
}

// ---- the sheet ----

function sheet_() {
  return SpreadsheetApp.openById(prop_('SHEET_ID')).getSheets()[0];
}

function rows_() {
  var values = sheet_().getDataRange().getValues();
  return values.slice(1).map(function (line, i) {
    var row = { line: i + 2 };
    COLUMNS.forEach(function (name, c) { row[name] = String(line[c]); });
    return row;
  });
}

/** A leading apostrophe makes Sheets keep the value as plain text, so nothing typed can run as a formula. */
function cell_(value) {
  return "'" + String(value);
}

function writeRow_(row) {
  var values = COLUMNS.map(function (name) { return cell_(row[name] === undefined ? '' : row[name]); });
  if (row.line) sheet_().getRange(row.line, 1, 1, COLUMNS.length).setValues([values]);
  else sheet_().appendRow(values);
}

function hash_(token) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token)));
}

function withLock_(work) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail_('Many recipes are arriving at once. Please try again in a minute.', 'busy');
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

/** Save photos and a new numbered copy of the recipe, then point the sheet row at it. */
function store_(row, sub, photos, who) {
  var folder = DriveApp.getFolderById(row.folderId);
  var version = Number(row.version || 0) + 1;
  sub.photos = photos.map(function (p) {
    var saved = { slot: p.slot, caption: p.caption, credit: p.credit, width: p.width, height: p.height, dpi: p.dpi, place: p.place, size: p.size, sourceUrl: p.sourceUrl, fileId: p.fileId };
    if (p.bytes) {
      var blob = Utilities.newBlob(p.bytes, 'image/jpeg', 'v' + version + '-' + p.slot + '.jpg');
      saved.fileId = folder.createFile(blob).getId();
    }
    return saved;
  });
  var name = (version < 10 ? 'v0' : 'v') + version + '-' + who + '.json';
  var file = folder.createFile(name, JSON.stringify(sub, null, 2), 'application/json');
  row.version = version;
  row.fileId = file.getId();
  row.updated = new Date().toISOString();
  row.contributorId = sub.contributor.wtId;
  row.title = sub.recipe.title;
  row.category = sub.recipe.category;
  row.data = JSON.stringify(sub);
  writeRow_(row);
}

function findMine_(body) {
  var row = rows_().filter(function (r) { return r.id === String(body.id); })[0];
  if (!row || !body.token || row.tokenHash !== hash_(body.token)) fail_('That recipe could not be opened from this browser. Ask the cookbook team for help.', 'not-yours');
  return row;
}

// ---- members ----

function submit_(body) {
  if (body.trap) fail_('That could not be sent.', 'invalid');
  var teamTest = isEditor_(body.code);
  if (!status_().open && !teamTest) fail_('Recipes are not being accepted right now.', 'closed');
  var sub = clean_(body.submission);
  require_(sub);
  sub.agreedAt = new Date().toISOString();
  return withLock_(function () {
    var rows = rows_();
    var row = body.id ? findMine_(body) : null;
    if (row && row.status === 'excluded') fail_('That recipe was set aside. Ask the cookbook team for help.', 'excluded');
    var wanted = sub.contributor.wtId.toLowerCase();
    var other = rows.filter(function (r) {
      return r.status !== 'excluded' && r.contributorId.toLowerCase() === wanted && (!row || r.id !== row.id);
    })[0];
    if (other) fail_('A recipe from ' + sub.contributor.wtId + ' is already in: each member sends one. To change it, use the browser it was sent from, or message the cookbook team.', 'duplicate');
    var previous = row ? JSON.parse(row.data).photos : [];
    var photos = checkPhotos_(body.submission.photos, previous);
    var token = body.token;
    if (!row) {
      token = Utilities.getUuid();
      var id = Utilities.getUuid().slice(0, 8);
      var parent = DriveApp.getFolderById(prop_('SUBMISSIONS_ID'));
      var safeName = sub.contributor.wtId.replace(/[^\wÀ-ɏ-]/g, '_');
      row = { id: id, created: new Date().toISOString(), version: 0, folderId: parent.createFolder(safeName + ' ' + id).getId(), tokenHash: hash_(token), notes: '' };
    }
    row.status = 'new';
    store_(row, sub, photos, 'contributor');
    return { ok: true, id: row.id, token: token };
  });
}

function photoData_(fileId) {
  return 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes());
}

function mine_(body) {
  var row = findMine_(body);
  var sub = JSON.parse(row.data);
  sub.photos.forEach(function (p) { p.data = photoData_(p.fileId); });
  return { ok: true, status: row.status, submission: sub };
}

// ---- editors ----

function list_() {
  return {
    ok: true,
    rows: rows_().map(function (r) {
      return { id: r.id, created: r.created, updated: r.updated, status: r.status, version: Number(r.version), notes: r.notes, submission: JSON.parse(r.data) };
    }),
  };
}

function photo_(body) {
  var wanted = String(body.fileId);
  var known = rows_().some(function (r) {
    return JSON.parse(r.data).photos.some(function (p) { return p.fileId === wanted; });
  });
  if (!known) fail_('That photo is not part of the cookbook.', 'not-found');
  return { ok: true, data: photoData_(wanted) };
}

function save_(body) {
  if (STATUSES.indexOf(body.status) < 0) fail_('Choose a status.', 'invalid');
  return withLock_(function () {
    var row = rows_().filter(function (r) { return r.id === String(body.id); })[0];
    if (!row) fail_('That recipe was not found.', 'not-found');
    if (Number(body.version) !== Number(row.version)) fail_('Someone else changed this recipe. Reload the list, then make your change again.', 'conflict');
    var before = JSON.parse(row.data);
    var sub = body.submission ? clean_(body.submission) : null;
    var type = (sub || before).ancestor.profileType;
    if (body.status === 'approved' && PRINTABLE_TYPES.indexOf(type) < 0) fail_('This relative is not shown to have died, so the recipe can’t be approved. Choose “needs changes” or “excluded”.', 'living');
    row.status = body.status;
    row.notes = text_(body.notes, 2000);
    if (sub) {
      // What the member agreed to is theirs: an editor's save never changes it.
      sub.consents = before.consents;
      sub.termsVersion = before.termsVersion || '';
      sub.agreedAt = before.agreedAt || '';
      store_(row, sub, checkPhotos_(body.submission.photos, before.photos), 'editor');
    } else {
      row.updated = new Date().toISOString();
      writeRow_(row);
    }
    return { ok: true, version: Number(row.version), submission: JSON.parse(row.data) };
  });
}

function settings_() {
  var id = PropertiesService.getScriptProperties().getProperty('SETTINGS_ID');
  return { ok: true, settings: id ? JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString()) : null };
}

function saveSettings_(body) {
  var s = body.settings || {};
  var clean = {
    title: text_(s.title, 80),
    subtitle: text_(s.subtitle, 160),
    publisher: text_(s.publisher, 120),
    welcome: text_(s.welcome, 3000),
    back: text_(s.back, 1500),
    format: text_(s.format, 40),
    price: Number(s.price) || 0,
  };
  return withLock_(function () {
    var name = 'book-settings ' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    var file = DriveApp.getFolderById(prop_('EXPORTS_ID')).createFile(name, JSON.stringify(clean, null, 2), 'application/json');
    PropertiesService.getScriptProperties().setProperty('SETTINGS_ID', file.getId());
    return { ok: true, settings: clean };
  });
}
