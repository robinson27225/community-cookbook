// The editors' recipe list: what each column shows, and how the list is sorted and filtered.
import { flags, chapterOf, creditName, pastCap } from './recipe.js';
import { CATEGORIES } from './categories.js';

export const STATUSES = ['new', 'needs changes', 'approved', 'excluded'];
export const NOTHING_TO_CHECK = 'Nothing to check';
export const COLUMNS = ['recipe', 'contributor', 'relative', 'chapter', 'status', 'updated', 'check'];

/** Upper and lower case, accents, and the shape of an apostrophe don't matter when searching. */
const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();

/** One entry for each recipe: the words in each column, plus what else a search should find (IDs and full names). */
export function entries(rows) {
  const counts = new Map();
  for (const r of rows) {
    const id = r.submission.ancestor.wtId;
    if (id && r.status !== 'excluded') counts.set(id, (counts.get(id) || 0) + 1);
  }
  const late = pastCap(rows);
  return rows.map((row) => {
    const s = row.submission;
    return {
      row,
      recipe: s.recipe.title,
      contributor: creditName(s.contributor),
      contributorSearch: `${s.contributor.name} ${s.contributor.wtId}`,
      relative: s.ancestor.name || s.ancestor.relationship,
      relativeSearch: `${s.ancestor.wtId} ${s.ancestor.relationship}`,
      chapter: chapterOf(s),
      status: row.status,
      updated: row.updated || row.created,
      check: flags(s, { ancestorCounts: counts, overCap: late.has(row.id) }),
    };
  });
}

export function filterEntries(list, wanted = {}) {
  const has = (key, ...texts) => !wanted[key]?.trim() || plain(texts.join(' ')).includes(plain(wanted[key].trim()));
  return list.filter((e) => has('recipe', e.recipe)
    && has('contributor', e.contributor, e.contributorSearch)
    && has('relative', e.relative, e.relativeSearch)
    && (!wanted.chapter || e.chapter === wanted.chapter)
    && (!wanted.status || e.status === wanted.status)
    && (!wanted.check || (wanted.check === NOTHING_TO_CHECK ? !e.check.length : e.check.includes(wanted.check))));
}

const words = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
const COMPARE = {
  recipe: (a, b) => words(a.recipe, b.recipe),
  contributor: (a, b) => words(a.contributor, b.contributor),
  relative: (a, b) => words(a.relative, b.relative),
  chapter: (a, b) => CATEGORIES.indexOf(a.chapter) - CATEGORIES.indexOf(b.chapter), // the book's order
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status), // the order the work goes in
  updated: (a, b) => a.updated.localeCompare(b.updated),
  check: (a, b) => a.check.length - b.check.length,
};

/** Sorted by one column. Ties, and a list with no sort chosen, stay in the order the recipes arrived. */
export function sortEntries(list, { key = '', down = false } = {}) {
  const arrived = (a, b) => a.row.created.localeCompare(b.row.created);
  const by = COMPARE[key];
  return [...list].sort((a, b) => (by ? (down ? -by(a, b) : by(a, b)) : 0) || arrived(a, b));
}

/** What a click on a heading does. Dates and checks start with the newest and the most; the third click ends the sort. */
export function nextSort(now, key) {
  const first = key === 'updated' || key === 'check';
  if (now.key !== key) return { key, down: first };
  return now.down === first ? { key, down: !first } : { key: '', down: false };
}

/** The checks found on any recipe, for the Check column's filter. */
export const checksFound = (list) => [...new Set(list.flatMap((e) => e.check))].sort(words);
