// Names, dates, and relationship words for WikiTree people. No network, no page: safe to test on its own.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const isWikiTreeId = (s) => /^'?\p{L}[\p{L}\p{M}\p{N}_'’. -]*-\d+$/u.test(String(s ?? '').trim());

/** Accepts "Smith-1", "Smith-1 " or a full profile address and returns the ID with underscores for spaces. */
export function cleanWikiTreeId(input) {
  let s = String(input ?? '').trim();
  const fromUrl = s.match(/wikitree\.com\/wiki\/([^?#]+)/i);
  if (fromUrl) {
    try { s = decodeURIComponent(fromUrl[1]); } catch { s = fromUrl[1]; }
  }
  s = s.replace(/ /g, '_').replace(/\/+$/, '').replace(/^[’‘]/, "'"); // "'t_Hart-1" starts with a plain apostrophe
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : '';
}

/** WikiTree style: "Mary Jane (Smith) Jones", or "Mary Jane Smith" when the surname did not change. */
export function displayName(p) {
  if (!p) return '';
  const given = [p.FirstName || p.RealName, p.MiddleName].filter(Boolean).join(' ');
  const birth = known(p.LastNameAtBirth);
  const now = known(p.LastNameCurrent);
  const surname = birth && now && birth !== now ? `(${birth}) ${now}` : birth || now;
  return [p.Prefix, given, surname, p.Suffix].filter(Boolean).join(' ').trim();
}

const known = (s) => (s && s !== 'Unknown' ? s : '');

const parts = (d) => {
  const m = String(d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m && m[1] !== '0000' ? { y: m[1], m: Number(m[2]), d: Number(m[3]) } : null;
};

/** "1907-11-14" -> "14 November 1907", keeping WikiTree's "about", "before", and "after". */
export function formatDate(date, status = '') {
  const p = parts(date);
  if (!p) return '';
  const text = !p.m ? p.y : p.d ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : `${MONTHS[p.m - 1]} ${p.y}`;
  const word = { guess: 'about', before: 'before', after: 'after' }[status];
  return word ? `${word} ${text}` : text;
}

export function birthYear(p) {
  const d = parts(p?.BirthDate);
  if (d) return Number(d.y);
  const m = String(p?.BirthDateDecade ?? '').match(/^(\d{4})s$/);
  return m ? Number(m[1]) : null;
}

/** The latest year someone may have been born: "1920s" could be 1929. */
export function latestBirthYear(p) {
  const year = birthYear(p);
  return year && !parts(p?.BirthDate) ? year + 9 : year;
}

/** Where `word` last stands in `text` as a whole word or words (never inside a longer one), or -1. */
export function lastWholeWord(text, word) {
  if (!word) return -1;
  const letter = /[\p{L}\p{M}\p{N}]/u;
  for (let at = text.lastIndexOf(word); at >= 0; at = at ? text.lastIndexOf(word, at - 1) : -1) {
    if (!letter.test(text[at - 1] ?? '') && !letter.test(text[at + word.length] ?? '')) return at;
  }
  return -1;
}

/** "the 1940s", or "" when WikiTree gives no year or decade. */
export function birthDecade(p) {
  const y = birthYear(p);
  return y ? `the ${Math.floor(y / 10) * 10}s` : '';
}

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const greats = (n) => (n <= 0 ? '' : n === 1 ? 'great-' : `${ordinal(n)} great-`);

/** A direct ancestor: "mother", "grandfather", "great-grandmother", "2nd great-grandmother"... */
export function ancestorLabel(generation, gender) {
  const base = gender === 'Female' ? 'mother' : gender === 'Male' ? 'father' : 'parent';
  if (generation <= 0) return '';
  if (generation === 1) return base;
  return `${greats(generation - 2)}grand${base}`;
}

/** A sibling of an ancestor (generation 0 is the member's own sibling): "aunt", "great-uncle"... */
export function siblingLabel(generation, gender) {
  if (generation === 0) return gender === 'Female' ? 'sister' : gender === 'Male' ? 'brother' : 'sibling';
  const base = gender === 'Female' ? 'aunt' : gender === 'Male' ? 'uncle' : 'aunt or uncle';
  return `${greats(generation - 1)}${base}`;
}

/**
 * Everyone WikiTree attaches as a parent. Father and Mother may be adoptive, step, or foster parents, and then
 * BioFather and BioMother name the birth parents. Zero and negative numbers (hidden by privacy) are left out.
 */
const parentsOf = (p) => [p?.Father, p?.Mother, p?.BioFather, p?.BioMother].filter((id) => id > 0);

/**
 * How `target` is related to the member, from the member's ancestor tree.
 * `people` is a Map of numeric id -> person (Id, Name, Gender, and the parent fields). Returns "" when unsure.
 * Every kind of parent gets the same word ("mother", not "adoptive mother"): the member adds more if they wish.
 */
export function relationshipFor(people, memberId, target) {
  if (!people?.size || !target) return '';
  const root = [...people.values()].find((p) => p.Name === memberId);
  if (!root) return '';
  const generation = new Map([[root.Id, 0]]);
  const queue = [root.Id];
  while (queue.length) {
    const id = queue.shift();
    const person = people.get(id);
    for (const parent of parentsOf(person)) {
      if (people.has(parent) && !generation.has(parent)) {
        generation.set(parent, generation.get(id) + 1);
        queue.push(parent);
      }
    }
  }
  if (target.Id && generation.has(target.Id)) return ancestorLabel(generation.get(target.Id), target.Gender);
  const parentGenerations = parentsOf(target).map((id) => generation.get(id)).filter((g) => g !== undefined);
  if (!parentGenerations.length) return '';
  const g = Math.min(...parentGenerations);
  if (g === 0) return target.Gender === 'Female' ? 'daughter' : target.Gender === 'Male' ? 'son' : 'child';
  return siblingLabel(g - 1, target.Gender);
}
