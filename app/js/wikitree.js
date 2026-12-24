// The WikiTree API, read-only. See https://github.com/wikitree/wikitree-api
import { API_URL, APP_ID, PHOTO_BASE } from './config.js';
import { fullPhotoPath } from './photos.js';

export const PROFILE_FIELDS = [
  'Id', 'Name', 'FirstName', 'MiddleName', 'RealName', 'Prefix', 'Suffix', 'LastNameAtBirth', 'LastNameCurrent',
  'BirthDate', 'BirthDateDecade', 'BirthLocation', 'DeathDate', 'DeathDateDecade', 'DeathLocation',
  'Gender', 'Father', 'Mother', 'BioFather', 'BioMother', 'IsLiving', 'IsMember', 'Privacy', 'DataStatus',
].join(',');
export const MOST_AT_ONCE = 100;
export const FURTHEST_BACK = 12; // generations

export class WikiTreeError extends Error {}

export class WikiTree {
  constructor({ apiUrl = API_URL, fetchImpl = (...a) => fetch(...a) } = {}) {
    this.apiUrl = apiUrl;
    this.fetch = fetchImpl;
  }

  /** `credentials: "include"` sends the member's WikiTree login; "omit" asks as a logged-out visitor. */
  async post(params, credentials = 'include') {
    const res = await this.fetch(this.apiUrl, {
      method: 'POST',
      credentials,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ appId: APP_ID, ...params }).toString(),
    });
    if (res.status === 429) throw new WikiTreeError('WikiTree is asking us to slow down. Wait a few minutes, then try again.');
    if (!res.ok) throw new WikiTreeError(`WikiTree did not answer (HTTP ${res.status}). Try again shortly.`);
    return res.json();
  }

  /** { found, person }. A private profile can be "found" with little more than its ID. */
  async getProfile(key, credentials = 'include') {
    const body = await this.post({ action: 'getProfile', key, fields: PROFILE_FIELDS }, credentials);
    const hit = Array.isArray(body) ? body[0] : body;
    const person = hit?.profile ?? null;
    const status = String(hit?.status ?? '');
    const found = Boolean(person?.Id || person?.Name) || /permission|privacy/i.test(status);
    return { found, person };
  }

  /** Both views of a profile: the member's own (when logged in) and a logged-out visitor's. */
  async lookUp(key, loggedIn) {
    const open = await this.getProfile(key, 'omit');
    const mine = loggedIn ? await this.getProfile(key, 'include') : open;
    return { found: open.found || mine.found, memberView: mine.person, publicView: open.person };
  }

  /** The pictures attached to a profile (photos first, then source images). */
  async getPhotos(key, loggedIn) {
    const body = await this.post({ action: 'getPhotos', key, limit: '100' }, loggedIn ? 'include' : 'omit');
    const hit = Array.isArray(body) ? body[0] : body;
    return (hit?.photos ?? [])
      .filter((p) => String(p.URL_300 ?? '').startsWith('/photo.php/') && /\.(jpe?g|png|gif|webp)$/i.test(p.ImageName ?? ''))
      .map((p) => ({
        title: p.Title || p.ImageName,
        isSource: p.Type === 'source',
        width: Number(p.Width) || 0,
        height: Number(p.Height) || 0,
        thumb: `${PHOTO_BASE}${p.URL_300}`,
        full: `${PHOTO_BASE}${fullPhotoPath(p.URL_300)}`,
      }))
      .sort((a, b) => a.isSource - b.isSource);
  }

  /**
   * One group of the member's ancestors, through birth parents and other parents alike: { people: [...], more }.
   * WikiTree asks apps to load no more than 100 profiles without a click, so a group is never larger than that.
   */
  async getAncestors(key, loggedIn, { from = 0, to = 5, start = 0 } = {}) {
    const body = await this.post(
      {
        action: 'getPeople', keys: key, ancestors: String(to), limit: String(MOST_AT_ONCE), start: String(start),
        ...(from ? { minGeneration: String(from) } : {}),
        fields: 'Id,Name,Father,Mother,BioFather,BioMother,Gender',
      },
      loggedIn ? 'include' : 'omit',
    );
    const hit = Array.isArray(body) ? body[0] : body;
    const people = Object.values(hit?.people ?? {});
    return { people, more: people.length >= MOST_AT_ONCE };
  }
}

/**
 * Reads a member's ancestors a group at a time, nearest first: `next()` once for five generations, then once for
 * each click. `people` holds everyone read so far, and `done` says there is no one further back to read.
 */
export class AncestorReader {
  constructor(wt, key, loggedIn) {
    Object.assign(this, { wt, key, loggedIn, people: new Map(), from: 0, to: 5, start: 0, done: false });
  }

  async next() {
    const { people, more } = await this.wt.getAncestors(this.key, this.loggedIn, this);
    for (const p of people) this.people.set(p.Id, p);
    if (more) { this.start += people.length; return; }
    this.done = this.to >= FURTHEST_BACK || (this.from > 0 && !this.start && !people.length);
    this.from = this.to + 1;
    this.to = this.from;
    this.start = 0;
  }
}
