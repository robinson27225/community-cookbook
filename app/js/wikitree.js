// The WikiTree API, read-only. See https://github.com/wikitree/wikitree-api
import { API_URL, APP_ID, PHOTO_BASE } from './config.js';
import { fullPhotoPath } from './photos.js';

export const PROFILE_FIELDS = [
  'Id', 'Name', 'FirstName', 'MiddleName', 'RealName', 'Prefix', 'Suffix', 'LastNameAtBirth', 'LastNameCurrent',
  'BirthDate', 'BirthDateDecade', 'BirthLocation', 'DeathDate', 'DeathDateDecade', 'DeathLocation',
  'Gender', 'Father', 'Mother', 'BioFather', 'BioMother', 'IsLiving', 'IsMember', 'Privacy', 'DataStatus',
].join(',');
const PAGE_SIZE = 1000;
const ANCESTOR_PAGES = 5;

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

  /** Map of id -> person for the member and their ancestors, through birth parents and other parents alike. */
  async getAncestors(key, loggedIn, generations = 10) {
    const people = new Map();
    // WikiTree sends about 1,000 people at a time, and a well-connected tree has more.
    for (let page = 0; page < ANCESTOR_PAGES; page++) {
      const body = await this.post(
        {
          action: 'getPeople', keys: key, ancestors: String(generations), limit: String(PAGE_SIZE), start: String(page * PAGE_SIZE),
          fields: 'Id,Name,Father,Mother,BioFather,BioMother,Gender',
        },
        loggedIn ? 'include' : 'omit',
      );
      const hit = Array.isArray(body) ? body[0] : body;
      const found = Object.values(hit?.people ?? {});
      for (const p of found) people.set(p.Id, p);
      if (found.length < PAGE_SIZE && !/maximum number/i.test(hit?.status ?? '')) break;
    }
    return people;
  }
}
