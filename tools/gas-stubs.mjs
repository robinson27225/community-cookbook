// Just enough stand-in Google services, held in memory, to run apps-script/Code.gs on this computer.
// Used by the tests and by the local server. Nothing here talks to Google.
import { readFileSync } from 'node:fs';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import vm from 'node:vm';

export function loadBackend({ today = '2026-12-10', opens = '2026-12-07', closes = '2027-01-10', changesClose = '', code = 'test-editor-code', editors = '' } = {}) {
  const files = new Map(); // id -> { name, bytes, folder }
  const folders = new Map(); // id -> { name, parent }
  const sheets = new Map(); // id -> rows
  const props = new Map();
  const cache = new Map();
  const state = { today, sleeps: 0, locked: false, errors: [], flushes: 0, asked: [], wikiTreeDown: false };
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
  const sheetHandle = (id) => ({
    appendRow: (values) => sheets.get(id).push(asStored(values)),
    getDataRange: () => ({ getValues: () => sheets.get(id).map((r) => [...r]) }),
    getRange: (line, column) => ({
      setValues: ([values]) => { sheets.get(id)[line - 1] = asStored(values); },
      setValue: (value) => { [sheets.get(id)[line - 1][column - 1]] = asStored([value]); },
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
      create: (name) => { const id = ID(); sheets.set(id, []); files.set(id, { name, bytes: Buffer.alloc(0), folder: 'root' }); return { getId: () => id, getSheets: () => [sheetHandle(id)] }; },
      openById: (id) => ({ getSheets: () => [sheetHandle(id)] }),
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

  return {
    state, files, folders, sheets, props, cache,
    post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text),
    get: () => JSON.parse(context.doGet().text),
  };
}
