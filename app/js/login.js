// The WikiTree Apps login, as in the Tree Apps (tree.js LoginManager) and Name Cloud.
// The cookie names are shared with the Tree Apps, so logging in there also logs you in here.
// See https://github.com/wikitree/wikitree-api/blob/main/authentication.md
import { API_URL, APP_ID } from './config.js';

export const COOKIE_NAME = 'WikiTreeAPI_userName';
export const COOKIE_ID = 'WikiTreeAPI_userId';

export function readCookie(doc, name) {
  for (const pair of String(doc.cookie || '').split('; ')) {
    const [key, ...rest] = pair.split('=');
    if (decodeURIComponent(key) === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

const writeCookie = (doc, name, value) => {
  const expires = value ? '' : '; expires=Thu, 01 Jan 1970 00:00:01 GMT';
  doc.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}${expires}; path=/`;
};

const forget = (doc) => { writeCookie(doc, COOKIE_NAME, ''); writeCookie(doc, COOKIE_ID, ''); };

/** The page's address without the one-time login code. */
export function cleanAddress(href) {
  const url = new URL(href);
  url.searchParams.delete('authcode');
  return url.toString();
}

/**
 * Work out who is logged in. Returns { user: {name, id} | null, problem: "" | "failed" | "expired" }.
 * `wt` is a WikiTree client (post(params, credentials)).
 */
export async function checkLogin(wt, { doc = document, loc = location, hist = history } = {}) {
  const authcode = new URL(loc.href).searchParams.get('authcode');
  if (authcode) {
    hist.replaceState(null, '', cleanAddress(loc.href));
    try {
      const data = await wt.post({ action: 'clientLogin', authcode });
      if (data?.clientLogin?.result === 'Success') {
        const user = { name: data.clientLogin.username, id: String(data.clientLogin.userid) };
        writeCookie(doc, COOKIE_NAME, user.name);
        writeCookie(doc, COOKIE_ID, user.id);
        return { user, problem: '' };
      }
    } catch { /* fall through to any saved login */ }
  }
  const name = readCookie(doc, COOKIE_NAME);
  const id = readCookie(doc, COOKIE_ID);
  if (!name || !id) return { user: null, problem: authcode ? 'failed' : '' };
  // The saved login can outlive WikiTree's own: ask before trusting it.
  try {
    const data = await wt.post({ action: 'clientLogin', checkLogin: id });
    if (data?.clientLogin?.result === 'error') {
      forget(doc);
      return { user: null, problem: 'expired' };
    }
  } catch { /* offline: keep it */ }
  return { user: { name, id }, problem: '' };
}

/** Go to WikiTree to log in, and come back to this page (in a new tab of that name, when this one holds unsaved work). */
export function startLogin({ doc = document, loc = location, apiUrl = API_URL, newTab = '' } = {}) {
  const form = doc.createElement('form');
  form.method = 'POST';
  form.action = apiUrl;
  if (newTab) form.target = newTab;
  for (const [name, value] of [['appId', APP_ID], ['action', 'clientLogin'], ['returnURL', cleanAddress(loc.href)]]) {
    const input = doc.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  doc.body.appendChild(form);
  form.submit();
}

export async function logout(wt, { doc = document, loc = location } = {}) {
  forget(doc);
  try { await wt.post({ action: 'clientLogin', doLogout: '1' }); } catch { /* already gone */ }
  loc.reload();
}

const KEY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M7 15a5 5 0 1 1 4.9-6H22v4h-2v3h-4v-3h-4.1A5 5 0 0 1 7 15zm0-7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>';

/** The header line: "Logged out" with an Apps button, or "Logged in as ID". `beforeLeave` saves work first. */
export function showLogin(box, user, wt, beforeLeave = async () => {}) {
  const doc = box.ownerDocument;
  box.textContent = '';
  const state = doc.createElement('span');
  state.className = user ? 'login-state is-in' : 'login-state';
  state.textContent = user ? `Logged in as ${user.name}` : 'Logged out';
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = user ? 'btn btn-link btn-sm login-out' : 'login-button';
  if (user) {
    button.textContent = 'Log out';
    button.addEventListener('click', () => logout(wt));
  } else {
    button.innerHTML = `${KEY_ICON} Apps`;
    button.title = 'Log in to the WikiTree Apps, to include private profiles that you are allowed to see';
    button.addEventListener('click', async () => { await beforeLeave(); startLogin(); });
  }
  box.append(state, button);
}
