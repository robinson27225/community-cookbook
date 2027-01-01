// The editors' recipe list: what each column shows, and how the list is sorted and filtered.
import { flags, chapterOf, creditName, pastCap } from './recipe.js';
import { CATEGORIES } from './categories.js';

export const STATUSES = ['new', 'needs changes', 'approved', 'excluded'];
export const NOTHING_TO_CHECK = 'Nothing to check';
export const COLUMNS = ['recipe', 'contributor', 'relative', 'chapter', 'status', 'updated', 'check', 'proof', 'final'];
export const PROOF = ['Not checked', '1 check', '2 or more checks', 'Notes to read', 'Needs fixing'];
export const FINAL = ['No answer', 'Looks good', 'Looks good, edited since', 'Answers to read', 'Needs fixing, edited since', 'Needs fixing'];

/** Upper and lower case, accents, and the shape of an apostrophe don't matter when searching. */
const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();

/**
 * What the member said in the final check. A correction counts as open until the recipe is changed after it, and then
 * the list still says so, because the change may not have been the one they asked for.
 */
export function finalCheck(row) {
  const answers = row.answers ?? [];
  const last = answers.at(-1);
  if (!last) return 'No answer';
  const asked = String(row.questions ?? '').split('\n').map((q) => q.trim()).filter(Boolean);
  const changed = Number(row.submission.contentVersion ?? row.submission.editedVersion) || 0;
  if (answers.some((a) => !a.ok && (a.text || !a.replies) && a.version >= changed)) return 'Needs fixing';
  // Replies wait until an editor empties the questions.
  if (answers.some((a) => a.replies?.some((r) => asked.includes(r.q)))) return 'Answers to read';
  if (last.ok && last.version >= changed) return 'Looks good';
  // Changed since the last answer: was anything still being asked for?
  return !last.ok || answers.some((a) => !a.ok && a.version >= last.version) ? 'Needs fixing, edited since' : 'Looks good, edited since';
}

/** What the proofreaders said: { group (one of PROOF), text, people }. Notes count until an editor marks them done. */
export function proofCheck(row) {
  const proofs = row.proofs ?? [];
  const people = new Set(proofs.map((p) => p.by.toLowerCase())).size;
  const waiting = proofs.filter((p) => (p.text || p.questions) && !p.done);
  const group = waiting.some((p) => !p.ok) ? 'Needs fixing' : waiting.length ? 'Notes to read' : PROOF[Math.min(people, 2)];
  const count = `${people} ${people === 1 ? 'check' : 'checks'}`;
  const changed = Number(row.submission.contentVersion ?? row.submission.editedVersion) || 0;
  const edited = people && proofs.every((p) => p.version < changed) ? ', edited since' : '';
  return { group, people, text: `${!people ? group : waiting.length ? `${group} (${count})` : count}${edited}` };
}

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
      check: flags(s, { ancestorCounts: counts, overCap: late.has(row.id), approved: row.status === 'approved' }),
      proof: proofCheck(row),
      final: finalCheck(row),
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
    && (!wanted.proof || e.proof.group === wanted.proof)
    && (!wanted.final || e.final.startsWith(wanted.final)) // "Needs fixing" finds the edited ones too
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
  proof: (a, b) => PROOF.indexOf(a.proof.group) - PROOF.indexOf(b.proof.group) || a.proof.people - b.proof.people,
  final: (a, b) => FINAL.indexOf(a.final) - FINAL.indexOf(b.final),
};

/** What the two directions of each column are called: first to last, then last to first. */
export const DIRECTIONS = {
  recipe: ['A to Z', 'Z to A'],
  contributor: ['A to Z', 'Z to A'],
  relative: ['A to Z', 'Z to A'],
  chapter: ['Book order', 'Book order, reversed'],
  status: ['New first', 'Excluded first'],
  updated: ['Oldest first', 'Newest first'],
  check: ['Fewest first', 'Most first'],
  proof: ['Not checked first', 'Needs fixing first'],
  final: ['No answer first', 'Needs fixing first'],
};
export const SORT_LEVELS = 3;

/** Dates and checks start with the newest and the most. */
const startsDown = (key) => key === 'updated' || key === 'check';

/** Sorted by the first column, then the next, and so on. Whatever still ties stays in the order the recipes arrived. */
export function sortEntries(list, sorts = []) {
  const arrived = (a, b) => a.row.created.localeCompare(b.row.created);
  return [...list].sort((a, b) => {
    for (const { key, down } of sorts) {
      const order = COMPARE[key](a, b);
      if (order) return down ? -order : order;
    }
    return arrived(a, b);
  });
}

/**
 * What a click on a heading does. A column already in a sort of several is turned around where it is. Any other
 * column becomes the only one, and the third click on it ends the sort.
 */
export function nextSort(sorts, key) {
  const now = sorts.find((s) => s.key === key);
  if (!now) return [{ key, down: startsDown(key) }];
  if (sorts.length === 1 && now.down !== startsDown(key)) return [];
  return sorts.map((s) => (s === now ? { key, down: !s.down } : s));
}

/** Choose the column for one level ("then by"). An empty choice takes the level out; a column is never used twice. */
export function setSort(sorts, level, key) {
  const next = sorts.map((s, i) => (i === level || s.key === key ? null : s));
  if (key) next[level] = { key, down: startsDown(key) };
  return next.filter(Boolean);
}

/** A sort kept from an earlier visit, or nothing if it can't be read. */
export function keptSort(kept) {
  const list = (Array.isArray(kept) ? kept : [kept]).filter((s) => COLUMNS.includes(s?.key));
  return list.filter((s, i) => list.findIndex((o) => o.key === s.key) === i).slice(0, SORT_LEVELS).map((s) => ({ key: s.key, down: Boolean(s.down) }));
}

/** The checks found on any recipe, for the Check column's filter. */
export const checksFound = (list) => [...new Set(list.flatMap((e) => e.check))].sort(words);
