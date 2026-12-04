// Talks to the Google Apps Script (apps-script/Code.gs). Requests are plain-text POSTs, as in the Prize Draw, so
// the browser sends them without a preflight. Codes travel in the body, never in the address.
import { SCRIPT_URL } from './config.js';

export class BackendError extends Error {
  constructor(message, code = '') {
    super(message);
    this.code = code;
  }
}

export class Backend {
  constructor({ url = SCRIPT_URL, fetchImpl = (...a) => fetch(...a) } = {}) {
    this.url = url;
    this.fetch = fetchImpl;
  }

  get ready() { return Boolean(this.url); }

  async call(action, payload = {}) {
    if (!this.ready) throw new BackendError('The cookbook is not set up to receive recipes yet.', 'not-set-up');
    let res;
    try {
      res = await this.fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...payload, action }) });
    } catch {
      throw new BackendError('Could not reach the cookbook’s storage. Check your connection and try again.', 'offline');
    }
    let body;
    try { body = await res.json(); } catch { throw new BackendError('The cookbook’s storage sent an unreadable answer. Try again shortly.', 'unreadable'); }
    if (!body.ok) throw new BackendError(body.error || 'Something went wrong.', body.code || '');
    return body;
  }
}
