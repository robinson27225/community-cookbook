/**
 * WikiTree Community Cookbook: receives recipes and keeps them in the team's Drive folder.
 *
 * Setup (once): paste this file into a new Apps Script project, run `setup` and allow access,
 * then Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone".
 *
 * Who can open the editors' page: the WikiTree IDs in EDITORS below, once WikiTree itself confirms the sign-in.
 * To add someone without a new deployment, put their ID in a script property named EDITORS (commas between IDs).
 *
 * Who can open the proofreading page: the WikiTree IDs in the first column of the sheet's Proofreaders tab, and the
 * editors. Proofreaders see approved recipes as they will print, and can only add a check. They never get editor access.
 *
 * Nothing is ever overwritten: every change writes a new numbered file in that recipe's folder.
 * No email addresses are collected.
 */

var FOLDER_ID = '1VJ7oTwLepaoCOWBCIdNo5gm9kRuqQY4z'; // the team folder "community-cookbook"
var SHEET_NAME = 'Cookbook submissions';
var TIME_ZONE = 'America/New_York';
var CLOSING_TIME = '24:00'; // Eastern, on the CLOSES, CHANGES_CLOSE, and CHECK_CLOSES dates: midnight at the end of that day. The pages say so too (app/js/submit.js, app/check.html)
var CHANGES_CLOSE = '2027-01-06'; // last day for members to change a recipe already sent; a CHANGES_CLOSE script property replaces it. Also in app/terms.html
var COLUMNS = ['id', 'created', 'updated', 'status', 'contributorId', 'title', 'category', 'version', 'fileId', 'folderId', 'tokenHash', 'notes', 'data', 'finalCheck', 'questions'];
var CHECK_CLOSES = '2027-01-18'; // last day for a member to answer the final check of their pages; a CHECK_CLOSES script property replaces it. Also in app/check.html
var MAX_QUESTIONS = 3000; // what an editor may ask a member on the final check, one question on each line. Must match the box in app/editor.html
var READ_GROUPS = 5; // read by 0, 1, 2, 3, and 4 or more people. Must match READ_LABELS in app/js/readbar.js
var MAX_ASK = 300; // one question from a proofreader. Must match app/js/proofread.js
var MAX_ANSWERS = 20; // final check answers for each recipe; more are refused, so no one's words are dropped
var PROOFREADERS = { name: 'Proofreaders', columns: ['WikiTree ID', 'Notes (only for you)'] }; // one person on each row, kept by hand
var PROOFS = { name: 'Proofreading', columns: ['id', 'at', 'recipeId', 'title', 'version', 'proofreader', 'vote', 'notes', 'done', 'questions'] }; // one check on each row, added by this script
var VOTES = { good: 'Looks good', fix: 'Needs fixing' };
var MAX_PROOFS = 20; // checks one person can send for one recipe
var STATUSES = ['new', 'needs changes', 'approved', 'excluded'];
var MAX_REQUEST = 14000000;
var MAX_PHOTO_BYTES = 5000000;
var PHOTO_PLACES = ['top-left', 'top-right', 'top', 'bottom-left', 'bottom-right', 'bottom'];
var SCRIPT_VERSION = '0.8.8';
// The WikiTree Team, as in the Marathon Kit and the What's Happening Kit.
var EDITORS = ['Bech-2', 'Brown-8212', 'Casey-1', 'Fiscus-32', 'Harris-5439', 'Ko-31', 'Langholf-2', 'Nelson-3486', 'Robinson-27225', 'Trtnik-2', 'Weatherall-96', 'Whitten-1'];
var WT_API = 'https://api.wikitree.com/api.php';
var WT_APP = 'wikitreecookbook';
var SIGNED_IN_SECONDS = 21600; // six hours from the last request, the longest Google keeps it
var TERMS_VERSION = '2026-11-30.2'; // must match app/js/recipe.js; change both with app/terms.html
// The most each part of a recipe may hold. Must match LIMITS in app/js/recipe.js (a test compares them).
var LIMITS = { title: 70, story: 4000, yield: 60, ingredients: 60, ingredientLine: 200, directions: 6000, directionLines: 100, source: 200, caption: 90, credit: 160, relationship: 60, name: 150 };
var MAX_FIX = 2000; // what a member or a proofreader may write in one check. Must match the boxes in app/check.html and app/proofread.html
var MAX_FIXES = 4500; // all the corrections from one final check together: every line of the checklist (300 each, app/js/check.js) and the box below it. A test adds them up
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
  // Editors sign in with WikiTree, so this script has to be allowed to ask WikiTree who they are.
  var answers = 'no';
  try {
    if (askWikiTree_({ action: 'clientLogin', authcode: 'test' }).clientLogin) answers = 'yes';
  } catch (error) {
    answers = 'no (' + error.message + ')';
  }
  Logger.log('WikiTree answers this script: ' + answers);
  Logger.log('Editors: ' + editors_().join(', '));
  Logger.log('Backup editor code: ' + (props.getProperty('EDITOR_CODE') ? 'on (delete the EDITOR_CODE script property to turn it off)' : 'off'));
  Logger.log('Recipes open ' + props.getProperty('OPENS') + ' to ' + props.getProperty('CLOSES') + ' at ' + CLOSING_TIME + ' (Eastern). Members can change a recipe already sent until ' + changesClose_(props.getProperty('CLOSES')) + '. Change OPENS, CLOSES, and CHANGES_CLOSE under Project Settings > Script properties.');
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
      check: check_,
      answerCheck: answerCheck_,
      login: login_,
      logout: logout_,
      list: editor_(list_),
      photo: editor_(photo_),
      save: editor_(save_),
      settings: editor_(settings_),
      saveSettings: editor_(saveSettings_),
      proofDone: editor_(proofDone_),
      proofList: proofreader_(proofList_),
      proofOpen: proofreader_(proofOpen_),
      proofSend: proofreader_(proofSend_),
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

/** Changes never close before new recipes do. */
function changesClose_(closes) {
  var changes = PropertiesService.getScriptProperties().getProperty('CHANGES_CLOSE') || CHANGES_CLOSE;
  return changes > closes ? changes : closes;
}

function status_() {
  var now = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm');
  var today = now.slice(0, 10);
  var opens = prop_('OPENS');
  var closes = prop_('CLOSES');
  var changesClose = changesClose_(closes);
  var before = function (date) { return today >= opens && now < date + ' ' + CLOSING_TIME; };
  return { ok: true, open: before(closes), changesOpen: before(changesClose), early: today < opens, opens: opens, closes: closes, changesClose: changesClose, version: SCRIPT_VERSION };
}

/**
 * The status plus two counts, of all recipes but the excluded ones: how many there are, and how many were proofread by
 * nobody, one, two, three, and four or more people. Only the numbers are given out.
 */
function publicStatus_() {
  var status = status_();
  try {
    var counted = rows_().filter(function (r) { return r.status !== 'excluded'; });
    status.received = counted.length;
    status.reads = reads_(counted);
  } catch (error) {
    console.error(error); // the page works without the progress bars
  }
  return status;
}

// ---- who is an editor, and who is a proofreader ----

function editors_() {
  var added = PropertiesService.getScriptProperties().getProperty('EDITORS') || '';
  return EDITORS.concat(added.split(/[,;\n]+/).map(function (id) { return id.trim(); }).filter(Boolean));
}

function onList_(id) {
  return editors_().some(function (editor) { return sameId_(editor, id); });
}

/** The Proofreaders tab is read each time, so adding or removing someone works straight away. A pasted profile address works too. */
function isProofreader_(id) {
  return onList_(id) || tabRows_(PROOFREADERS).some(function (line) { return sameId_(typedId_(line[0]), id); });
}

function typedId_(text) {
  if (text.indexOf('/wiki/') < 0) return text;
  var end = text.replace(/^.*\/wiki\//, '').replace(/[?#].*$/, '');
  try {
    return decodeURIComponent(end); // a copied address spells ü as %C3%BC
  } catch (error) {
    return end;
  }
}

/** The two kinds of sign-in are kept apart, so a proofreader's never opens anything of the editors'. */
var ROLES = {
  editor: { allowed: onList_, code: 'not-editor', refusal: 'which is not on the cookbook’s list of editors' },
  proofreader: { allowed: isProofreader_, code: 'not-proofreader', refusal: 'which is not on the cookbook’s list of proofreaders' },
};

function askWikiTree_(params) {
  params.appId = WT_APP;
  var res = UrlFetchApp.fetch(WT_API, { method: 'post', payload: params, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('WikiTree answered ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

/** The page passes on the one-time code WikiTree gave the browser, and WikiTree itself says whose it is. */
function login_(body) {
  var authcode = String(body.authcode || '');
  var role = body.role === 'proofreader' ? 'proofreader' : 'editor';
  var again = 'The WikiTree sign-in didn’t work. Please try again.';
  if (!/^[\w.~%+\/=-]{4,500}$/.test(authcode)) fail_(again, 'login');
  var answer;
  try {
    answer = askWikiTree_({ action: 'clientLogin', authcode: authcode }).clientLogin || {};
  } catch (error) {
    console.error(error);
    fail_('WikiTree didn’t answer. Please try signing in again in a minute.', 'login');
  }
  if (!/^success$/i.test(String(answer.result)) || !answer.username) fail_(again, 'login');
  var id = String(answer.username);
  if (!ROLES[role].allowed(id)) fail_('You are signed in to WikiTree as ' + id + ', ' + ROLES[role].refusal + '. If it should be, ask Azure Robinson (Robinson-27225) to add you.', ROLES[role].code);
  var session = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(role + ':' + session, id, SIGNED_IN_SECONDS);
  return { ok: true, session: session, id: id };
}

function sessionKey_(body, role) {
  return /^[\w-]{20,100}$/.test(String(body.session || '')) ? role + ':' + body.session : '';
}

function logout_(body) {
  Object.keys(ROLES).forEach(function (role) {
    var key = sessionKey_(body, role);
    if (key) CacheService.getScriptCache().remove(key);
  });
  return { ok: true };
}

/** Whose sign-in this is. The list is read each time, so taking someone off it works straight away. */
function signedIn_(body, role) {
  var key = sessionKey_(body, role);
  var cache = CacheService.getScriptCache();
  var id = key ? cache.get(key) : null;
  if (!id || !ROLES[role].allowed(id)) fail_('Your sign-in has ended. Please sign in again.', 'signed-out');
  cache.put(key, id, SIGNED_IN_SECONDS);
  return id;
}

/** The backup way in, and the team test on the submit page. Off when there is no EDITOR_CODE script property. */
function isEditor_(code) {
  var right = PropertiesService.getScriptProperties().getProperty('EDITOR_CODE');
  return Boolean(code) && Boolean(right) && String(code) === right;
}

function editor_(handler) {
  return function (body) {
    if (body.session) {
      signedIn_(body, 'editor');
    } else if (!isEditor_(body.code)) {
      Utilities.sleep(1500); // slow down guessing
      fail_('That editor code is not right.', 'bad-code');
    }
    return handler(body);
  };
}

/** The handler is told who is asking: the ID WikiTree confirmed, never one the page sends. */
function proofreader_(handler) {
  return function (body) { return handler(body, signedIn_(body, 'proofreader')); };
}

// ---- checking what arrives ----

function text_(value, max) {
  return String(value === undefined || value === null ? '' : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max).trim();
}

/** Text a person typed: too much is refused, never cut short, so nobody's words go missing without a word. */
function typed_(value, max, what) {
  var text = text_(value, Infinity);
  if (text.length > max) fail_('Shorten ' + what + ' to ' + max + ' characters.', 'too-long');
  return text;
}

function typedList_(value, count, max, what) {
  if (!Array.isArray(value)) return [];
  var list = value.map(function (line) { return typed_(line, max, 'each line of ' + what); }).filter(Boolean);
  if (list.length > count) fail_('Use ' + count + ' lines or fewer for ' + what + '.', 'too-long');
  return list;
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
    relationship: typed_(a.relationship, LIMITS.relationship, 'the relationship'),
    permission: a.permission === true,
    wtId: text_(a.wtId, 100),
    name: typed_(a.name, LIMITS.name, 'the relative’s name'),
    surname: text_(a.surname, 60),
    born: text_(a.born, 40),
    birthPlace: text_(a.birthPlace, 300),
    died: text_(a.died, 40),
    deathPlace: text_(a.deathPlace, 300),
    country: /^[a-z]{2}(-[a-z]{3})?$/.test(a.country) ? String(a.country) : '',
  };
  if (PRINTABLE_TYPES.indexOf(type) < 0) {
    ancestor.permission = false;
    ['wtId', 'name', 'surname', 'born', 'birthPlace', 'died', 'deathPlace', 'country'].forEach(function (key) { ancestor[key] = ''; });
  }
  var directions = typedList_(r.directions, LIMITS.directionLines, LIMITS.directions, 'the directions');
  typed_(directions.join('\n'), LIMITS.directions, 'the directions');
  return {
    edition: Number(s.edition) || 0,
    contributor: {
      wtId: text_(c.wtId, 100),
      name: typed_(c.name, LIMITS.name, 'your name'),
      credit: ['full', 'id', 'first'].indexOf(c.credit) >= 0 ? c.credit : 'full',
      loggedInAs: text_(c.loggedInAs, 100),
    },
    ancestor: ancestor,
    recipe: {
      title: typed_(r.title, LIMITS.title, 'the title'),
      category: text_(r.category, 40),
      story: typed_(r.story, LIMITS.story, 'the story'),
      yield: typed_(r.yield, LIMITS.yield, 'the yield'),
      ingredients: typedList_(r.ingredients, LIMITS.ingredients, LIMITS.ingredientLine, 'the ingredients'),
      directions: directions,
      source: typed_(r.source, LIMITS.source, 'the source note'),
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
    var out = { slot: slot, caption: typed_(p.caption, LIMITS.caption, 'the photo caption'), credit: typed_(p.credit, LIMITS.credit, 'the photo’s owner or collection'), width: Number(p.width) || 0, height: Number(p.height) || 0, dpi: Number(p.dpi) || 0 };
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

// ---- what WikiTree says about the relative ----
// The page works out what to print, but anyone can send a request without the page. So this script asks WikiTree too,
// as a logged-out visitor, and prints what WikiTree says. The five functions below match app/js/people.js and
// app/js/privacy.js, and a test compares them.

var PROFILE_FIELDS = 'Id,Name,FirstName,MiddleName,RealName,Prefix,Suffix,LastNameAtBirth,LastNameCurrent,BirthDate,BirthDateDecade,BirthLocation,DeathDate,DeathDateDecade,DeathLocation,IsLiving,Privacy,DataStatus';
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function profileDate_(date, status, decade) {
  var d = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!d || d[1] === '0000') return /^\d{4}s$/.test(String(decade || '')) ? decade : '';
  var month = MONTHS[Number(d[2]) - 1];
  var text = !month ? d[1] : Number(d[3]) ? Number(d[3]) + ' ' + month + ' ' + d[1] : month + ' ' + d[1];
  var word = { guess: 'about', before: 'before', after: 'after' }[status];
  return word ? word + ' ' + text : text;
}

function profileName_(p) {
  var known = function (s) { return s && s !== 'Unknown' ? s : ''; };
  var birth = known(p.LastNameAtBirth);
  var now = known(p.LastNameCurrent);
  var surname = birth && now && birth !== now ? '(' + birth + ') ' + now : birth || now;
  return [p.Prefix, p.FirstName || p.RealName, p.MiddleName, surname, p.Suffix].filter(Boolean).join(' ').trim();
}

function profileReadable_(p) {
  return Boolean(p.FirstName || p.RealName || p.LastNameAtBirth || p.LastNameCurrent);
}

function profileFacts_(p) {
  if (!profileReadable_(p)) return { name: '', born: '', birthPlace: '', died: '', deathPlace: '' };
  var status = p.DataStatus || {};
  return {
    name: profileName_(p),
    born: profileDate_(p.BirthDate, status.BirthDate, p.BirthDateDecade),
    birthPlace: p.BirthLocation || '',
    died: profileDate_(p.DeathDate, status.DeathDate, p.DeathDateDecade),
    deathPlace: p.DeathLocation || '',
  };
}

/** 'living', 'died', or '' when a logged-out visitor can't tell. */
function profileLife_(p) {
  if (/^(1|true)$/.test(String(p.IsLiving))) return 'living';
  if (/^(0|false)$/.test(String(p.IsLiving)) || profileDate_(p.DeathDate, '', p.DeathDateDecade)) return 'died';
  var exact = profileDate_(p.BirthDate, '', '');
  var born = exact ? Number(String(p.BirthDate).slice(0, 4)) : Number(String(profileDate_('', '', p.BirthDateDecade)).slice(0, 4)) + 9;
  if (born < 1000) return '';
  return new Date().getFullYear() - born >= 100 ? 'died' : 'living';
}

/** The profile as a logged-out visitor sees it. A private one can be there with little more than its ID. */
function publicProfile_(id) {
  var answer;
  try {
    answer = askWikiTree_({ action: 'getProfile', key: id, fields: PROFILE_FIELDS });
  } catch (error) {
    console.error(error);
    fail_('WikiTree didn’t answer, so your relative’s profile couldn’t be checked. Please send your recipe again in a minute.', 'profile');
  }
  var hit = (Array.isArray(answer) ? answer[0] : answer) || {};
  var p = hit.profile || {};
  if (!p.Id && !p.Name && !/permission|privacy/i.test(String(hit.status))) fail_('WikiTree has no profile for ' + id + '. Look up your relative again in step 2, then send your recipe.', 'profile');
  return p;
}

/**
 * Put WikiTree's own public details in place of the ones that were sent. The only details kept as sent are private ones
 * that the member ticked the extra permission for: a logged-out visitor can't see those, so the editors get a note.
 */
function verifyRelative_(sub, profileId) {
  var a = sub.ancestor;
  var id = a.wtId || text_(profileId, 100);
  if (!/^[^\s\/\\?#]+.*-\d+$/.test(id)) fail_('Reload the page, look up your relative again in step 2, then send your recipe.', 'profile');
  var p = publicProfile_(id);
  var life = profileLife_(p);
  if (life === 'living') fail_('The cookbook is for relatives who have died, and WikiTree lists ' + id + ' as living. Living people can’t be in the book.', 'living');
  var readable = profileReadable_(p);
  var open = readable && life === 'died' && !(Number(p.Privacy) > 0 && Number(p.Privacy) < 50);
  if (a.profileType === 'public' && !open) fail_('WikiTree doesn’t show all of ' + id + ' to the public. Look up your relative again in step 2, then send your recipe.', 'profile');
  if (open) {
    a.profileType = 'public';
    a.permission = false;
  }
  a.wtId = readable || a.permission ? id : '';
  if (!a.permission) {
    var facts = profileFacts_(p);
    Object.keys(facts).forEach(function (key) { a[key] = text_(facts[key], key === 'name' ? LIMITS.name : key === 'born' || key === 'died' ? 40 : 300); });
    if ([p.LastNameAtBirth, p.LastNameCurrent].indexOf(a.surname) < 0 || a.name.indexOf(a.surname) < 0) a.surname = '';
  }
  if (life !== 'died') a.deathUnconfirmed = true;
}

// ---- the sheet ----

function sheet_() {
  return SpreadsheetApp.openById(prop_('SHEET_ID')).getSheets()[0];
}

/** The lines of one of the other tabs, as text, the heading too: sorting the sheet can move it anywhere. A tab that isn't there yet has none. */
function tabRows_(tab) {
  var sheet = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(tab.name);
  return sheet ? sheet.getDataRange().getValues().map(function (line) { return tab.columns.map(function (_, c) { return String(line[c] === undefined ? '' : line[c]).trim(); }); }) : [];
}

/** Call inside withLock_. A new tab goes last: the recipes must stay on the first one. */
function tab_(tab) {
  var book = SpreadsheetApp.openById(prop_('SHEET_ID'));
  var sheet = book.getSheetByName(tab.name);
  if (!sheet) sheet = book.insertSheet(tab.name, book.getSheets().length);
  if (!sheet.getLastRow()) {
    sheet.appendRow(tab.columns);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function rows_() {
  var values = sheet_().getDataRange().getValues();
  return values.slice(1).map(function (line, i) {
    var row = { line: i + 2 };
    COLUMNS.forEach(function (name, c) { row[name] = String(line[c] === undefined ? '' : line[c]); }); // a sheet from before 0.7.0 has no finalCheck column
    return row;
  }).filter(function (row) { return row.id; }); // a blank line someone left in the sheet is not a recipe
}

/** The recipe a row holds, or null when its data was damaged by hand, so one bad row never stops the rest. */
function read_(row) {
  try {
    var sub = JSON.parse(row.data);
    return sub && sub.recipe && sub.ancestor && sub.contributor && Array.isArray(sub.photos) ? sub : null;
  } catch (error) {
    return null;
  }
}

function mustRead_(row) {
  return read_(row) || fail_('This recipe’s row in the sheet is damaged. Its numbered files in Drive are safe: ask the cookbook team for help.', 'damaged');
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
    SpreadsheetApp.flush(); // finish writing before the next request may read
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
  sub.contentVersion = version; // the last change to the recipe itself, by anyone; a new status or note is not one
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

/** Same member, however the ID was typed. */
function sameId_(a, b) {
  var plain = function (id) { return String(id).trim().replace(/ /g, '_').toLowerCase(); };
  return plain(a) === plain(b);
}

/**
 * A new recipe, or a member's change to their own. The browser makes the token and keeps it before sending, so when
 * our answer is lost on the way, sending again finds the recipe that arrived instead of being refused as a second one.
 */
function submit_(body) {
  if (body.trap) fail_('That could not be sent.', 'invalid');
  var teamTest = isEditor_(body.code);
  var now = status_();
  // A change needs the id and the token of a recipe already here (findMine_ below), so it can't let a new one in.
  if (!(body.id ? now.changesOpen : now.open) && !teamTest) fail_(body.id ? 'Changes are not being accepted right now.' : 'Recipes are not being accepted right now.', 'closed');
  var sub = clean_(body.submission);
  require_(sub);
  if (body.id) findMine_(body); // so only the member's own browser makes this script ask WikiTree
  verifyRelative_(sub, body.profileId); // before the lock: WikiTree can be slow, and others are waiting
  sub.agreedAt = new Date().toISOString();
  return withLock_(function () {
    var rows = rows_();
    var ownToken = /^[A-Za-z0-9-]{32,64}$/.test(body.token) ? String(body.token) : '';
    var row = body.id ? findMine_(body) : null;
    var again = false;
    if (!row && ownToken) {
      row = rows.filter(function (r) { return r.tokenHash === hash_(ownToken); })[0] || null;
      again = Boolean(row);
    }
    if (row && row.status === 'excluded') fail_('That recipe was set aside. Ask the cookbook team for help.', 'excluded');
    if (row && !sameId_(row.contributorId, sub.contributor.wtId)) fail_('That recipe was sent by ' + row.contributorId + ', so it can’t be changed to another member’s. Choose “Start over” to send your own, or message the cookbook team.', 'not-yours');
    var other = rows.filter(function (r) {
      return r.status !== 'excluded' && sameId_(r.contributorId, sub.contributor.wtId) && (!row || r.id !== row.id);
    })[0];
    if (other) fail_('A recipe from ' + sub.contributor.wtId + ' is already in: each member sends one. To change it, use the browser it was sent from, or message the cookbook team.', 'duplicate');
    var before = row ? mustRead_(row) : null;
    if (before) {
      // An editor's changes are never replaced by a copy the member loaded before they were made. (Pages from before
      // 0.5.3 don't say which version they loaded: those are let through, and the editors are told.)
      var edited = Number(before.editedVersion) || 0;
      if (edited && (again || (body.version !== undefined && Number(body.version) < edited))) fail_('The cookbook team has edited this recipe since you opened it. Copy anything you want to keep, then choose “Load it to make changes” and make your changes again.', 'changed');
      sub.editedVersion = edited;
      sub.changedAfterReview = before.changedAfterReview === true || edited > 0 || row.status !== 'new';
    }
    var photos = checkPhotos_(body.submission.photos, before ? before.photos : []);
    var token = row ? body.token : ownToken || Utilities.getUuid();
    if (!row) {
      var id = Utilities.getUuid().slice(0, 8);
      var parent = DriveApp.getFolderById(prop_('SUBMISSIONS_ID'));
      var safeName = sub.contributor.wtId.replace(/[^\wÀ-ɏ-]/g, '_');
      row = { id: id, created: new Date().toISOString(), version: 0, folderId: parent.createFolder(safeName + ' ' + id).getId(), tokenHash: hash_(token), notes: '' };
    }
    row.status = 'new';
    store_(row, sub, photos, 'contributor');
    return { ok: true, id: row.id, token: token, version: Number(row.version) };
  });
}

function photoData_(fileId) {
  return 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes());
}

function mine_(body) {
  var row = findMine_(body);
  var sub = mustRead_(row);
  sub.photos.forEach(function (p) { p.data = photoData_(p.fileId); });
  return { ok: true, status: row.status, version: Number(row.version), submission: sub };
}

// ---- the final check ----
// Before the book is printed, each member gets a private link to their finished pages. The key in it is worked out
// from the recipe's id and a secret kept in the script properties, so no key is stored anywhere. Deleting the
// CHECK_SECRET script property ends every link. An answer never changes the recipe or its status.

function checkKey_(id, secret) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(id), secret)).replace(/=+$/, '');
}

/** Made the first time an editor opens the list. */
function checkSecret_() {
  var props = PropertiesService.getScriptProperties();
  return props.getProperty('CHECK_SECRET') || withLock_(function () {
    if (!props.getProperty('CHECK_SECRET')) props.setProperty('CHECK_SECRET', Utilities.getUuid() + Utilities.getUuid());
    return props.getProperty('CHECK_SECRET');
  });
}

function checkClosed_() {
  var last = PropertiesService.getScriptProperties().getProperty('CHECK_CLOSES') || CHECK_CLOSES;
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm') >= last + ' ' + CLOSING_TIME;
}

function findByKey_(body) {
  var secret = PropertiesService.getScriptProperties().getProperty('CHECK_SECRET');
  var id = String(body.id || '');
  var right = Boolean(secret) && Boolean(id) && String(body.key || '') === checkKey_(id, secret);
  var row = right ? rows_().filter(function (r) { return r.id === id; })[0] : null;
  if (!row || row.status === 'excluded') fail_('This link doesn’t open a recipe. Check that you copied all of it, or reply to our email for help.', 'bad-link');
  return row;
}

/** Every answer a member has sent, oldest first. */
function answers_(row) {
  try {
    var list = JSON.parse(row.finalCheck || '[]');
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

/** What an editor wants to ask the member, and the member's latest reply to each. Shown only behind the private link and to editors. */
function questions_(row) {
  var given = {};
  answers_(row).forEach(function (a) { (a.replies || []).forEach(function (r) { given['q' + r.q] = r.a; }); });
  return lines_(row.questions).map(function (q) { return { text: q, reply: given['q' + q] || '' }; });
}

/** The contributor as credited in the book: a name or ID they chose not to print is left out. */
function printedContributor_(c) {
  var name = c.credit === 'id' ? '' : c.credit === 'first' ? c.name.split(/\s+/)[0] : c.name;
  return { wtId: c.credit === 'first' && name ? 'not printed' : c.wtId, name: name, credit: c.credit };
}

/** Only what is printed, for members and proofreaders. */
function printed_(sub) {
  var photos = sub.photos.map(function (p) {
    return { slot: p.slot, caption: p.caption, credit: p.credit, width: p.width, height: p.height, dpi: p.dpi, place: p.place, size: p.size, data: photoData_(p.fileId) };
  });
  var ancestor = {};
  ['relationship', 'wtId', 'name', 'surname', 'born', 'birthPlace', 'died', 'deathPlace', 'country'].forEach(function (key) { ancestor[key] = sub.ancestor[key]; });
  return { edition: sub.edition, contributor: printedContributor_(sub.contributor), ancestor: ancestor, recipe: sub.recipe, photos: photos };
}

/** The recipe as it will print, for the page behind the private link. */
function check_(body) {
  var row = findByKey_(body);
  var sub = mustRead_(row);
  var last = answers_(row).pop();
  return {
    ok: true,
    version: Number(row.version),
    closed: checkClosed_(),
    answer: last ? { at: last.at, ok: last.ok, text: last.text } : null,
    questions: questions_(row),
    submission: printed_(sub),
  };
}

function answerCheck_(body) {
  if (checkClosed_()) fail_('The final check has closed. Please reply to our email instead.', 'closed');
  var good = body.good === true;
  var text = good ? '' : typed_(body.text, MAX_FIXES, 'your message');
  var replies = (Array.isArray(body.replies) ? body.replies : []).map(function (r) {
    return { q: text_(r && r.q, MAX_QUESTIONS), a: typed_(r && r.a, MAX_FIX, 'your answer') };
  }).filter(function (r) { return r.q && r.a; });
  if (!good && !text && !replies.length) fail_('Tell us what needs fixing.', 'invalid');
  return withLock_(function () {
    var row = findByKey_(body);
    var asked = questions_(row).map(function (q) { return q.text; });
    if (replies.some(function (r) { return asked.indexOf(r.q) < 0; })) fail_('Our questions have changed since you opened this page. Copy your answers, reload the page, then send them again.', 'invalid');
    // Which version they were looking at, so the editors can see if the recipe was edited since.
    var seen = Math.floor(Number(body.version));
    if (!(seen >= 1 && seen <= Number(row.version))) fail_('Reload this page, then send your answer again.', 'invalid');
    // Kept as the version of the recipe itself, so a new status or note between two answers makes no difference.
    var content = Number(mustRead_(row).contentVersion) || seen;
    var answer = { at: new Date().toISOString(), ok: good, text: text, version: Math.min(seen, content) };
    if (replies.length) answer.replies = replies;
    var all = answers_(row).concat([answer]);
    if (all.length > MAX_ANSWERS || JSON.stringify(all).length > 45000) fail_('That is more than this page can keep. Please reply to our email instead.', 'full');
    row.finalCheck = JSON.stringify(all);
    sheet_().getRange(1, COLUMNS.indexOf('finalCheck') + 1).setValue('finalCheck'); // the heading, for a sheet from before 0.7.0
    writeRow_(row);
    return { ok: true, answer: { at: answer.at, ok: answer.ok, text: answer.text } };
  });
}

// ---- proofreading ----
// Volunteers read the approved recipes as they will print. Each check is a new line in the Proofreading tab, so several
// people can check a recipe, and one person can check it again. A check never changes the recipe or its status.

/** Every check, oldest first, however the tab was sorted. */
function proofs_() {
  return tabRows_(PROOFS).map(function (line) {
    return { id: line[0], at: line[1], recipeId: line[2], version: Number(line[4]) || 0, by: line[5], ok: line[6] !== VOTES.fix, text: line[7], done: line[8], questions: line[9] };
  }).filter(function (p) { return p.id && p.id !== PROOFS.columns[0] && p.recipeId && p.by; }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
}

/** How many of these recipes were read by 0, 1, 2, 3, and 4 or more people. */
function reads_(rows) {
  var people = {};
  proofs_().forEach(function (p) { (people[p.recipeId] = people[p.recipeId] || {})[p.by.toLowerCase()] = true; });
  var groups = [];
  for (var i = 0; i < READ_GROUPS; i += 1) groups.push(0);
  rows.forEach(function (r) { groups[Math.min(Object.keys(people[r.id] || {}).length, READ_GROUPS - 1)] += 1; });
  return groups;
}

/** The version of the recipe itself, which a new status or note doesn't change. */
function contentVersion_(sub, row) {
  return Number(sub.contentVersion) || Number(row.version); // a recipe stored before 0.7.0 has none: save_ gives it the same number
}

/** Proofreaders see a recipe once an editor has approved it, and not while it is being changed. */
function findApproved_(body) {
  var row = rows_().filter(function (r) { return r.id === String(body.id) && r.status === 'approved'; })[0];
  if (!row) fail_('This recipe isn’t ready for proofreading right now. An editor may be working on it.', 'not-found');
  return row;
}

function shownProof_(p) {
  return { at: p.at, by: p.by, ok: p.ok, text: p.text, questions: p.questions, version: p.version };
}

function proofList_(body, id) {
  var proofs = proofs_();
  var recipes = [];
  rows_().forEach(function (r) {
    var sub = r.status === 'approved' ? read_(r) : null;
    if (!sub) return;
    var here = proofs.filter(function (p) { return p.recipeId === r.id; });
    var people = {};
    here.forEach(function (p) { people[p.by.toLowerCase()] = true; });
    var mine = here.filter(function (p) { return sameId_(p.by, id); }).pop();
    recipes.push({ id: r.id, title: sub.recipe.title, contributor: printedContributor_(sub.contributor), version: contentVersion_(sub, r), people: Object.keys(people).length, mine: mine ? shownProof_(mine) : null });
  });
  return { ok: true, id: id, recipes: recipes };
}

/** What others said is given out only after your own check, so that every pass is a fresh pair of eyes. */
function proofChecks_(row, id) {
  var here = proofs_().filter(function (p) { return p.recipeId === row.id; });
  return here.some(function (p) { return sameId_(p.by, id); }) ? here.map(shownProof_) : [];
}

function proofOpen_(body, id) {
  var row = findApproved_(body);
  var sub = mustRead_(row);
  return { ok: true, version: contentVersion_(sub, row), checks: proofChecks_(row, id), submission: printed_(sub) };
}

function proofSend_(body, id) {
  var good = body.good === true;
  var text = typed_(body.text, MAX_FIX, 'your notes');
  var asks = typedList_(body.questions, 20, MAX_ASK + 40, 'your questions').map(function (q) { return q.replace(/\s+/g, ' '); });
  if (!good && !text && !asks.length) fail_('Say what needs fixing.', 'invalid');
  return withLock_(function () {
    var row = findApproved_(body);
    var version = contentVersion_(mustRead_(row), row);
    // The pages they read may have been edited since: their check then counts for the version they saw.
    var seen = Math.floor(Number(body.version));
    if (!(seen >= 1 && seen <= version)) fail_('Reload this page, then send your check again.', 'invalid');
    var mine = proofs_().filter(function (p) { return p.recipeId === row.id && sameId_(p.by, id); });
    // When our answer is lost on the way, the page sends the same check again, with the same id.
    var proofId = /^[\w-]{36}$/.test(String(body.proofId || '')) ? String(body.proofId) : Utilities.getUuid();
    var arrived = mine.filter(function (p) { return p.id === proofId && p.ok === good && p.text === text && p.questions === asks.join('\n'); })[0];
    if (arrived) return { ok: true, edited: seen < version, version: version, checks: proofChecks_(row, id) };
    if (proofs_().some(function (p) { return p.id === proofId; })) proofId = Utilities.getUuid();
    if (mine.length >= MAX_PROOFS) fail_('You have sent as many checks of this recipe as we can keep. Please message the cookbook team instead.', 'full');
    if (asks.length) ask_(row, asks);
    var sheet = tab_(PROOFS);
    if (asks.length) sheet.getRange(1, PROOFS.columns.length).setValue('questions'); // the heading, for a tab from before 0.8.6
    sheet.appendRow([proofId, new Date().toISOString(), row.id, row.title, seen, id, good ? VOTES.good : VOTES.fix, text, '', asks.join('\n')].map(cell_));
    SpreadsheetApp.flush();
    return { ok: true, edited: seen < version, version: version, checks: proofChecks_(row, id) };
  });
}

/** Put a proofreader's questions on the member's list, after the ones there. Call inside withLock_. */
function ask_(row, asks) {
  var there = lines_(row.questions);
  var all = there.concat(asks.filter(function (q, i) { return there.indexOf(q) < 0 && asks.indexOf(q) === i; })).join('\n');
  if (all.length > MAX_QUESTIONS) fail_('This recipe already has as many questions as the member’s page can hold. Put yours in the notes for the editors instead.', 'full');
  row.questions = all;
  writeQuestions_(row);
}

/** Only this cell, so a question never counts as a change to the recipe or stops a save that is under way. */
function writeQuestions_(row) {
  var column = COLUMNS.indexOf('questions') + 1;
  sheet_().getRange(1, column).setValue('questions'); // the heading, for a sheet from before 0.8.5
  sheet_().getRange(row.line, column).setValue(cell_(row.questions));
}

function lines_(text) {
  return String(text || '').split('\n').map(function (q) { return q.trim(); }).filter(Boolean);
}

/** An editor has dealt with a proofreader's notes, or wants them back on the list. */
function proofDone_(body) {
  return withLock_(function () {
    var sheet = tab_(PROOFS);
    var wanted = String(body.proofId || 'none');
    var line = tabRows_(PROOFS).map(function (l) { return l[0]; }).indexOf(wanted);
    if (line < 0 || wanted === PROOFS.columns[0]) fail_('That check was not found. Reload the list.', 'not-found');
    var done = body.done === true ? new Date().toISOString() : '';
    sheet.getRange(line + 1, PROOFS.columns.indexOf('done') + 1).setValue(cell_(done));
    return { ok: true, done: done };
  });
}

// ---- editors ----

/** Made the first time an editor opens the list, so there is somewhere to type the proofreaders' IDs. */
function makeTabs_() {
  var book = SpreadsheetApp.openById(prop_('SHEET_ID'));
  if (book.getSheetByName(PROOFREADERS.name) && book.getSheetByName(PROOFS.name)) return;
  withLock_(function () { tab_(PROOFREADERS); tab_(PROOFS); });
}

function list_() {
  var good = [];
  var damaged = [];
  var secret = checkSecret_();
  makeTabs_();
  var proofs = proofs_();
  rows_().forEach(function (r) {
    var sub = read_(r);
    if (sub) good.push({ id: r.id, created: r.created, updated: r.updated, status: r.status, version: Number(r.version), notes: r.notes, questions: r.questions, answers: answers_(r), proofs: proofs.filter(function (p) { return p.recipeId === r.id; }), checkKey: r.status === 'excluded' ? '' : checkKey_(r.id, secret), submission: sub });
    else damaged.push({ line: r.line, id: r.id, title: r.title, contributorId: r.contributorId });
  });
  return { ok: true, rows: good, damaged: damaged };
}

function photo_(body) {
  var wanted = String(body.fileId);
  var known = rows_().some(function (r) {
    var sub = read_(r);
    return Boolean(sub) && sub.photos.some(function (p) { return p.fileId === wanted; });
  });
  if (!known) fail_('That photo is not part of the cookbook.', 'not-found');
  return { ok: true, data: photoData_(wanted) };
}

function save_(body) {
  if (STATUSES.indexOf(body.status) < 0) fail_('Choose a status.', 'invalid');
  var secret = checkSecret_(); // before the lock, which it may need itself
  return withLock_(function () {
    var row = rows_().filter(function (r) { return r.id === String(body.id); })[0];
    if (!row) fail_('That recipe was not found.', 'not-found');
    if (Number(body.version) !== Number(row.version)) fail_('Someone else changed this recipe. Reload the list, then make your change again.', 'conflict');
    var before = mustRead_(row);
    var sub = body.submission ? clean_(body.submission) : null;
    var type = (sub || before).ancestor.profileType;
    if (body.status === 'approved' && PRINTABLE_TYPES.indexOf(type) < 0) fail_('This relative is not shown to have died, so the recipe can’t be approved. Choose “needs changes” or “excluded”.', 'living');
    row.status = body.status;
    row.notes = text_(body.notes, 2000);
    if (body.questions !== undefined) { // a page from before 0.8.5 sends none, and must not empty them
      // A proofreader may have asked something while this page was open: keep what the editor has not seen.
      var seen = body.questionsSeen === undefined ? lines_(row.questions) : lines_(body.questionsSeen);
      var kept = lines_(row.questions).filter(function (q) { return seen.indexOf(q) < 0; });
      row.questions = typed_(lines_(body.questions).concat(kept).join('\n'), MAX_QUESTIONS, 'the questions');
      sheet_().getRange(1, COLUMNS.indexOf('questions') + 1).setValue('questions'); // the heading, for a sheet from before 0.8.5
    }
    if (sub) {
      // What the member agreed to is theirs: an editor's save never changes it.
      sub.consents = before.consents;
      sub.termsVersion = before.termsVersion || '';
      sub.agreedAt = before.agreedAt || '';
      if (before.ancestor.deathUnconfirmed) sub.ancestor.deathUnconfirmed = true;
      sub.editedVersion = Number(row.version) + 1;
      store_(row, sub, checkPhotos_(body.submission.photos, before.photos), 'editor');
    } else {
      // A new status or note counts as a new version too, so two editors can't replace each other's.
      delete before.changedAfterReview;
      if (!before.contentVersion) before.contentVersion = Number(row.version); // a recipe stored before 0.7.0
      row.data = JSON.stringify(before);
      row.version = Number(row.version) + 1;
      row.updated = new Date().toISOString();
      writeRow_(row);
    }
    return { ok: true, version: Number(row.version), questions: row.questions, checkKey: row.status === 'excluded' ? '' : checkKey_(row.id, secret), submission: JSON.parse(row.data) };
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
    thanks: text_(s.thanks, 5000),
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
