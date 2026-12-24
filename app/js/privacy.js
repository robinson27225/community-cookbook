// What may be shown, and what may be printed.
//
// The book includes no living person except the member who sends a recipe, so the relative must be someone who
// has died. On screen the member sees whatever WikiTree returns to their own login. The book is a shared copy, so
// what is printed starts from what a logged-out visitor sees. Only the printable details built here are ever sent
// to the team's Drive folder.
import { displayName, formatDate, latestBirthYear, lastWholeWord } from './people.js';
import { isFlagCode } from './countries.js';

export const FACTS = ['name', 'born', 'birthPlace', 'died', 'deathPlace'];
export const FACT_LABELS = { name: 'Name', born: 'Birth date', birthPlace: 'Birthplace', died: 'Death date', deathPlace: 'Death place' };
const PRESUMED_LIVING_YEARS = 100;

export const readable = (p) => Boolean(p && (p.FirstName || p.RealName || p.LastNameAtBirth || p.LastNameCurrent));

const yes = (v) => v === true || v === 1 || v === '1';
const no = (v) => v === false || v === 0 || v === '0';
const decadeText = (d) => (/^\d{4}s$/.test(String(d ?? '')) ? d : '');
const hasDeath = (p) => Boolean(formatDate(p?.DeathDate) || decadeText(p?.DeathDateDecade));
/** WikiTree privacy levels below 50 keep part of the profile private (50 is Public, 60 is Open). */
const restricted = (p) => Number(p?.Privacy) > 0 && Number(p.Privacy) < 50;
/** The only kinds of relative that can go in the book. */
export const PRINTABLE_TYPES = ['public', 'limited'];

/** Something positively says this person has died: the flag, a death date, or a birth 100 or more years ago. */
function saysDied(p, nowYear) {
  if (!p || yes(p.IsLiving)) return false;
  const born = latestBirthYear(p);
  return no(p.IsLiving) || hasDeath(p) || Boolean(born && nowYear - born >= PRESUMED_LIVING_YEARS);
}

/** Flagged living, or not flagged either way with no death recorded and born within the last 100 years. */
export function isLiving(p, nowYear = new Date().getFullYear()) {
  if (!p) return false;
  if (yes(p.IsLiving)) return true;
  if (no(p.IsLiving) || hasDeath(p)) return false;
  const born = latestBirthYear(p);
  return Boolean(born && nowYear - born < PRESUMED_LIVING_YEARS);
}

/** The printable facts one view of a profile holds. */
export function factsOf(p) {
  if (!readable(p)) return { name: '', born: '', birthPlace: '', died: '', deathPlace: '' };
  return {
    name: displayName(p),
    born: formatDate(p.BirthDate, p.DataStatus?.BirthDate) || decadeText(p.BirthDateDecade),
    birthPlace: p.BirthLocation || '',
    died: formatDate(p.DeathDate, p.DataStatus?.DeathDate) || decadeText(p.DeathDateDecade),
    deathPlace: p.DeathLocation || '',
  };
}

/**
 * Compare the member's view of a profile with the logged-out view.
 * type: "public" (deceased, nothing extra behind the login), "limited" (deceased, some or all details only the
 * member can see), "living", or "hidden" (nothing says whether the person has died, so they can't be included).
 */
export function classify(memberView, publicView, nowYear = new Date().getFullYear()) {
  const best = readable(memberView) ? memberView : publicView;
  const screen = factsOf(best);
  const open = factsOf(publicView);
  const privateOnly = FACTS.filter((f) => screen[f] && screen[f] !== open[f]);
  let type;
  if (isLiving(memberView, nowYear) || isLiving(publicView, nowYear)) type = 'living';
  else if (!saysDied(memberView, nowYear) && !saysDied(publicView, nowYear)) type = 'hidden';
  else if (privateOnly.length || !readable(publicView) || restricted(memberView) || restricted(publicView)) type = 'limited';
  else type = 'public';
  return {
    type, screen, open, privateOnly,
    publicReadable: readable(publicView),
    surname: best?.LastNameAtBirth || best?.LastNameCurrent || '',
    gender: best?.Gender || '',
  };
}

const empty = () => ({ wtId: '', name: '', surname: '', born: '', birthPlace: '', died: '', deathPlace: '', country: '' });

/**
 * The details that will be printed (and the only ones sent).
 * choices: { permission, include: {born: true, ...}, country } for private details of a person who has died.
 * The flag is the member's own pick, so it prints for any relative who can be in the book.
 * A living person, or one not shown to have died, yields no details at all.
 */
export function printableAncestor(info, wtId, choices = {}) {
  const permission = Boolean(choices.permission) && info.type === 'limited';
  const out = {
    profileType: info.type,
    relationship: String(choices.relationship ?? '').trim(),
    permission,
    ...empty(),
  };
  if (info.type === 'public') {
    Object.assign(out, info.screen, { wtId });
  } else if (info.type === 'limited') {
    Object.assign(out, info.open);
    if (permission) for (const f of info.privateOnly) if (choices.include?.[f]) out[f] = info.screen[f];
    if (info.publicReadable || permission) out.wtId = wtId;
  }
  if (lastWholeWord(out.name, info.surname) >= 0) out.surname = info.surname;
  if (info.type === 'public' || info.type === 'limited') out.country = isFlagCode(choices.country) ? choices.country : '';
  return out;
}
