// One member's submission: its shape, its checks, and the flags editors see.
import { CATEGORIES, categorize } from './categories.js';
import { isWikiTreeId } from './people.js';
import { PRINTABLE_TYPES } from './privacy.js';

// The storage script refuses anything longer, so LIMITS in Code.gs must match (a test compares them).
export const LIMITS = { title: 70, story: 4000, yield: 60, ingredients: 60, ingredientLine: 200, directions: 6000, directionLines: 100, source: 200, caption: 90, credit: 160, relationship: 60, name: 150 };
export const CREDIT_STYLES = { full: 'My name and WikiTree ID', id: 'My WikiTree ID only', first: 'My first name only' };
/**
 * The contributor terms in terms.html: their date, with .2, .3 and so on for a later change the same day.
 * Change this with the page, and TERMS_VERSION in Code.gs.
 */
export const TERMS_VERSION = '2026-11-30.2';
export const TERMS_DATE = '30 November 2026';
/** How many recipes the first edition is planned to hold. More are still accepted and flagged for the team. */
export const RECIPE_CAP = 100;
export const CONSENTS = {
  ownWords: 'The recipe and story are in my own words, or I have the copyright owner’s permission to include them in the cookbook and its promotion. I have not copied copyrighted text from a cookbook or website without permission.',
  photoRights: 'For each photo, I own the copyright, or I have the copyright owner’s permission to include it in the cookbook and its promotion, or it is in the public domain.',
  noLiving: 'No living person except me is named, described, or pictured in my recipe, story, source note, captions, photo credits, or photos.',
  publish: 'I give WikiTree non-exclusive, worldwide, royalty-free permission to edit, reproduce, publish, distribute, sell, and promote my submission as part of the WikiTree Community Cookbook. After 22 January 2027 this permission is irrevocable, to the extent permitted by law. I keep my ownership rights, and I will not be paid.',
  terms: `I have read and agree to the contributor terms of ${TERMS_DATE}.`,
};
export const LOW_DPI = 200;

export const lines = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// Where a photo sits on its page. The side places let the words wrap around it.
export const PHOTO_PLACES = {
  'top-left': 'Top left, words wrap around',
  'top-right': 'Top right, words wrap around',
  top: 'Top, in the middle',
  'bottom-left': 'Bottom left, words wrap around',
  'bottom-right': 'Bottom right, words wrap around',
  bottom: 'Bottom, in the middle',
};
export const DEFAULT_PLACE = { story: 'top-right', dish: 'bottom-right' };
export const MIN_PHOTO_SIZE = 25;
export const placeOf = (photo) => (Object.hasOwn(PHOTO_PLACES, photo?.place) ? photo.place : DEFAULT_PLACE[photo?.slot] ?? 'top');
/** Width as a percentage of the text, or 0 for "as large as fits". */
export const sizeOf = (photo) => (Number(photo?.size) >= MIN_PHOTO_SIZE ? Math.min(100, Math.round(Number(photo.size))) : 0);

/** The photos as they are sent: never the uncropped original, and no picture data for a file already stored. */
export const photosToSend = (photos) => photos.map(({ original, crop, data, fileId, ...rest }) => (fileId ? { ...rest, fileId } : { ...rest, data }));

/** Pasted lists often bring their own bullets; the book adds its own layout. */
export const withoutBullet = (line) => line.replace(/^\s*(?:[•·▪◦‣●*]\s*|[-–]\s+)/, '').trim();
/** "For the frosting:" and "FOR THE SAUCE OR GLAZE" are small headings. */
export const isHeading = (line) => line.endsWith(':') || (line.length <= 40 && /\p{Lu}{2}/u.test(line) && !/[\p{Ll}\d]/u.test(line));

/** A line in the directions that starts with "Note:" is a note, not a step, so it gets no number. */
export const isNote = (line) => /^notes?\s*:\s*\S/i.test(line);

export function blankSubmission(edition) {
  return {
    edition,
    contributor: { wtId: '', name: '', credit: 'full', loggedInAs: '' },
    ancestor: { profileType: '', relationship: '', permission: false, wtId: '', name: '', surname: '', born: '', birthPlace: '', died: '', deathPlace: '', country: '' },
    recipe: { title: '', category: '', story: '', yield: '', ingredients: [], directions: [], source: '' },
    photos: [],
    consents: { ownWords: false, photoRights: false, noLiving: false, publish: false, terms: false },
    termsVersion: '',
    agreedAt: '', // set by the storage script when the recipe arrives
  };
}

export const chapterOf = (sub) => categorize(sub.recipe);

export function creditName(c) {
  const name = String(c?.name ?? '').trim();
  if (c?.credit === 'id' || !name) return c?.wtId ?? '';
  if (c?.credit === 'first') return name.split(/\s+/)[0];
  return c?.wtId ? `${name} (${c.wtId})` : name;
}

/** The usual photo credits, offered as buttons under each photo. A member's own name is never filled in for them. */
export const PHOTO_CREDITS = ['Family photo collection', 'Used with permission'];
/**
 * What a newly chosen picture is credited to. An uploaded one starts as a family photo. One from a link starts empty,
 * because its owner has to be named on purpose.
 */
export function startingCredit(earlier, sourceUrl) {
  const kept = String(earlier ?? '').trim();
  if (sourceUrl) return kept === PHOTO_CREDITS[0] ? '' : kept;
  return kept || PHOTO_CREDITS[0];
}

/** A picture taken from a link or a profile can't be sent until its owner is named. */
export const needsOwner = (photo) => Boolean(photo?.sourceUrl) && !String(photo.credit ?? '').trim();

/** Everything still missing, in the order the form asks for it. An empty list means ready to send. */
export function problems(sub) {
  const out = [];
  const { contributor: c, ancestor: a, recipe: r, consents } = sub;
  const long = (value, max, what) => { if (String(value ?? '').length > max) out.push(`Shorten ${what} to ${max} characters.`); };
  if (!isWikiTreeId(c.wtId)) out.push('Add your WikiTree ID.');
  if (c.credit !== 'id' && !String(c.name).trim()) out.push('Add your name, or choose to be credited by WikiTree ID.');
  if (!a.profileType) out.push('Look up your ancestor or relative.');
  else if (a.profileType === 'living') out.push('Choose a relative who has died. Living people can’t be in the book.');
  else if (!PRINTABLE_TYPES.includes(a.profileType)) out.push('WikiTree doesn’t show that this relative has died. Log in, or choose another relative.');
  if (!String(a.relationship).trim()) out.push('Say how they are related to you.');
  if (!String(r.title).trim()) out.push('Give the recipe a title.');
  if (r.category && !CATEGORIES.includes(r.category)) out.push('Choose a chapter from the list.');
  if (!String(r.story).trim()) out.push('Tell the story behind the recipe.');
  if (!r.ingredients.length) out.push('List the ingredients.');
  if (r.ingredients.length > LIMITS.ingredients) out.push(`Use ${LIMITS.ingredients} ingredient lines or fewer.`);
  if (r.ingredients.some((l) => l.length > LIMITS.ingredientLine)) out.push(`Keep each ingredient line to ${LIMITS.ingredientLine} characters.`);
  if (!r.directions.length) out.push('Write the directions.');
  if (r.directions.length > LIMITS.directionLines) out.push(`Use ${LIMITS.directionLines} direction lines or fewer.`);
  long(r.title, LIMITS.title, 'the title');
  long(r.story, LIMITS.story, 'the story');
  long(r.yield, LIMITS.yield, 'the yield');
  long(r.directions.join('\n'), LIMITS.directions, 'the directions');
  long(r.source, LIMITS.source, 'the source note');
  long(a.relationship, LIMITS.relationship, 'the relationship');
  long(a.name, LIMITS.name, 'the name');
  long(c.name, LIMITS.name, 'your name');
  for (const p of sub.photos) { long(p.caption, LIMITS.caption, 'the photo caption'); long(p.credit, LIMITS.credit, 'the photo’s owner or collection'); }
  const unowned = ['story', 'dish'].filter((slot) => sub.photos.some((p) => p.slot === slot && needsOwner(p)))
    .map((slot) => `the ${slot === 'dish' ? 'recipe' : 'story'} page photo`);
  if (unowned.length) out.push(`Say who owns ${unowned.join(' and ')}: fill in “Owner or collection” under ${unowned.length > 1 ? 'each' : 'it'}.`);
  for (const key of Object.keys(CONSENTS)) if (!consents[key]) { out.push('Tick all the permission boxes.'); break; }
  return out;
}

/**
 * Notes for editors. `ancestorCounts` maps a printed ancestor ID to how many recipes name it. Approving a recipe settles
 * the notes that are an editor's call to make. The rest stay, and all of them come back if the member changes the recipe.
 */
export function flags(sub, { ancestorCounts, overCap, approved } = {}) {
  const out = [];
  const settled = approved && !sub.changedAfterReview;
  const judge = (note) => { if (!settled) out.push(note); };
  if (overCap) out.push(`Past the first ${RECIPE_CAP}`);
  if (sub.changedAfterReview) out.push('Changed by the member since your last save');
  const a = sub.ancestor;
  if (a.profileType === 'living') out.push('Living relative: leave out');
  else if (!PRINTABLE_TYPES.includes(a.profileType)) out.push('Not shown to have died: leave out');
  if (a.profileType === 'limited') { if (a.permission) judge('Private details, permission ticked'); else out.push('Limited privacy'); }
  if (a.deathUnconfirmed) judge('Check that they have died: WikiTree doesn’t show it publicly');
  const c = sub.contributor;
  if (!c.loggedInAs) judge('Sent logged out');
  else if (c.loggedInAs.toLowerCase() !== c.wtId.toLowerCase()) judge(`Logged in as ${c.loggedInAs}`);
  if (sub.photos.some((p) => p.dpi && p.dpi < LOW_DPI)) judge('Low-resolution photo');
  if (!sub.photos.length) judge('No photo');
  if (sub.photos.some((p) => p.sourceUrl)) judge('Linked photo: check permission');
  if (a.wtId && ancestorCounts?.get(a.wtId) > 1) judge('Repeat ancestor');
  if (Object.keys(CONSENTS).some((k) => !sub.consents[k])) out.push('Permission box missing');
  if (sub.termsVersion !== TERMS_VERSION) out.push(sub.termsVersion ? 'Agreed to earlier terms' : 'No terms agreement');
  return out;
}

/** What the progress bar says, and how full it is. */
export function progress(received, goal = RECIPE_CAP) {
  const left = goal - received;
  const text = left > 0 ? `${received} of ${goal} recipes so far: ${left} to go!` : `We reached our goal of ${goal}! ${received} recipes so far.`;
  return { text, percent: Math.min(100, Math.round((received / goal) * 100)) };
}

/** The IDs of recipes beyond the planned size of the edition, counting oldest first and skipping excluded ones. */
export function pastCap(rows, cap = RECIPE_CAP) {
  const counted = rows.filter((r) => r.status !== 'excluded').sort((a, b) => a.created.localeCompare(b.created));
  return new Set(counted.slice(cap).map((r) => r.id));
}
