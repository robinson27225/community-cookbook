// Just enough stand-in Google services, held in memory, to run apps-script/Code.gs on this computer.
// Used by the tests and by the local server. Nothing here talks to Google.
import { readFileSync } from 'node:fs';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { answer } from './mock-wikitree.mjs';
import { fictional } from './fictional.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const asDate = (text) => { const [year, month, day] = String(text).split(' ').reverse(); return `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${String(day ?? 0).padStart(2, '0')}`; };
/** The public profiles of the fictional recipes' relatives. */
const RELATIVES = new Map(fictional(100).map(({ submission: { ancestor: a } }) => [a.wtId, a]).filter(([id]) => id).map(([id, a]) => [id, {
  Id: 1000, Name: id, FirstName: a.name.slice(0, -a.surname.length - 1), LastNameAtBirth: a.surname, LastNameCurrent: a.surname, IsLiving: 0, Privacy: 60, DataStatus: {},
  BirthDate: asDate(a.born), BirthLocation: a.birthPlace, DeathDate: asDate(a.died), DeathLocation: a.deathPlace,
}]));

export function loadBackend({ today = '2026-12-10', opens = '2026-12-07', closes = '2027-01-10', changesClose = '', code = 'test-editor-code', editors = '', proofreaders = [] } = {}) {
  const files = new Map(); // id -> { name, bytes, folder }
  const folders = new Map(); // id -> { name, parent }
  const sheets = new Map(); // id -> rows
  const props = new Map();
  const cache = new Map();
  const state = { today, sleeps: 0, locked: false, errors: [], flushes: 0, asked: [], wikiTreeDown: false, profiles: {} };
  const ID = () => randomUUID();

  const blobOf = (file) => ({
    getBytes: () => [...file.bytes].map((b) => (b > 127 ? b - 256 : b)),
    getDataAsString: () => file.bytes.toString('utf8'),
  });
  const fileHandle = (id) => {
    const file = files.get(id);
    if (!file) throw new Error(`No file ${id}`);
    return { getId: () => id, getName: () => file.name, getBlob: () => blobOf(file), moveTo: (folder) => { file.folder = folder.getId(); } };
  };
  const folderHandle = (id) => ({
    getId: () => id,
    createFolder: (name) => { const child = ID(); folders.set(child, { name, parent: id }); return folderHandle(child); },
    createFile: (a, content) => {
      const fileId = ID();
      if (typeof a === 'string') files.set(fileId, { name: a, bytes: Buffer.from(content, 'utf8'), folder: id });
      else files.set(fileId, { name: a.name, bytes: Buffer.from(a.bytes.map((b) => b & 255)), folder: id });
      return fileHandle(fileId);
    },
  });

  // Sheets keeps a value that starts with an apostrophe as text and does not return the apostrophe.
  const asStored = (values) => values.map((v) => {
    if (typeof v !== 'string') return v;
    if (v.startsWith('=')) throw new Error(`A formula reached the sheet: ${v}`);
    return v.startsWith("'") ? v.slice(1) : v;
  });
  const tabs = new Map(); // "sheet id/tab name" -> rows, for every tab but the first, whose rows are under the id alone
  const book = (id) => ({
    getId: () => id,
    getSheets: () => [sheetHandle(id), ...[...tabs.keys()].filter((k) => k.startsWith(`${id}/`)).map((k) => sheetHandle(k, tabs))],
    getSheetByName: (name) => (tabs.has(`${id}/${name}`) ? sheetHandle(`${id}/${name}`, tabs) : null),
    insertSheet: (name, at) => {
      if (!state.locked) throw new Error('a tab was added without the lock');
      if (at < 1) throw new Error('a new tab would take the place of the recipes');
      if (tabs.has(`${id}/${name}`)) throw new Error('that tab is already there');
      tabs.set(`${id}/${name}`, []);
      return sheetHandle(`${id}/${name}`, tabs);
    },
  });
  const sheetHandle = (id, all = sheets) => ({
    appendRow: (values) => all.get(id).push(asStored(values)),
    getDataRange: () => ({ getValues: () => all.get(id).map((r) => [...r]) }),
    getLastRow: () => all.get(id).length,
    setFrozenRows: () => {},
    getRange: (line, column) => ({
      setValues: ([values]) => { all.get(id)[line - 1] = asStored(values); },
      setValue: (value) => { [all.get(id)[line - 1][column - 1]] = asStored([value]); },
    }),
  });

  const context = vm.createContext({
    console: { log: () => {}, error: (error) => state.errors.push(String(error)) },
    Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)) }) },
    DriveApp: {
      getFolderById: (id) => { if (!folders.has(id)) folders.set(id, { name: 'community-cookbook' }); return folderHandle(id); },
      getFileById: fileHandle,
    },
    SpreadsheetApp: {
      flush: () => { if (!state.locked) throw new Error('flush after the lock was released'); state.flushes += 1; },
      create: (name) => { const id = ID(); sheets.set(id, []); files.set(id, { name, bytes: Buffer.alloc(0), folder: 'root' }); return book(id); },
      openById: book,
    },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (state.locked) return false; state.locked = true; return true; }, releaseLock: () => { state.locked = false; } }) },
    Utilities: {
      getUuid: () => randomUUID(),
      sleep: () => { state.sleeps += 1; },
      formatDate: () => (state.today.length > 10 ? state.today : `${state.today} 12:00`), // 'yyyy-MM-dd HH:mm'; noon unless the test gives a time
      base64Decode: (text) => [...Buffer.from(text, 'base64')].map((b) => (b > 127 ? b - 256 : b)),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64'),
      computeDigest: (_, text) => [...createHash('sha256').update(text).digest()],
      computeHmacSha256Signature: (text, key) => [...createHmac('sha256', key).update(text).digest()],
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      DigestAlgorithm: { SHA_256: 'sha256' },
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v, seconds) => { if (seconds > 21600) throw new Error('kept too long'); cache.set(k, v); }, remove: (k) => cache.delete(k) }) },
    // The stand-in WikiTree: a one-time code is "code-" and the ID it belongs to, then "~" and a number to make another. Each works once.
    UrlFetchApp: {
      fetch: (url, { payload }) => {
        state.asked.push({ url, ...payload });
        if (payload.action === 'getProfile') {
          const known = state.profiles[payload.key] ?? RELATIVES.get(payload.key);
          const said = known ? [{ page_name: payload.key, profile: known, status: 0 }] : answer(payload, '');
          return { getResponseCode: () => (state.wikiTreeDown ? 503 : 200), getContentText: () => JSON.stringify(said) };
        }
        const id = String(payload.authcode).match(/^code-(.+?)(~\d+)?$/)?.[1];
        const used = state.asked.filter((a) => a.authcode === payload.authcode).length > 1;
        const clientLogin = id && !used ? { result: 'Success', username: id, userid: '1' } : { result: 'Illegal' };
        return { getResponseCode: () => (state.wikiTreeDown ? 503 : 200), getContentText: () => JSON.stringify({ clientLogin }) };
      },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), context, { filename: 'Code.gs' });

  props.set('OPENS', opens);
  props.set('CLOSES', closes);
  if (changesClose) props.set('CHANGES_CLOSE', changesClose);
  if (code) props.set('EDITOR_CODE', code);
  if (editors) props.set('EDITORS', editors);
  context.setup();
  if (proofreaders.length) tabs.set(`${props.get('SHEET_ID')}/Proofreaders`, [['WikiTree ID', 'Notes (only for you)'], ...proofreaders.map((id) => [id, ''])]);

  return {
    state, files, folders, sheets, tabs, props, cache,
    /** A function of the script, to try on its own. */
    run: (name, ...args) => JSON.parse(JSON.stringify(context[name](...args))),
    isProofreader: (id) => context.isProofreader_(id),
    /** The rows of another tab, by its name. */
    tab: (name) => tabs.get(`${props.get('SHEET_ID')}/${name}`),
    post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text),
    get: () => JSON.parse(context.doGet().text),
  };
}
