// Which page everything lands on. Code fixes the order, so page numbers are known without printing twice.
// Page 1 is a right-hand page. Every recipe starts on a left page, so a two-page recipe lies open at once. A longer
// one takes as many pages as it needs, and a page for notes fills any gap before the next.
import { CATEGORIES } from './categories.js';
import { chapterOf, creditName } from './recipe.js';
import { lastWholeWord } from './people.js';

export const MIN_PAGES = 24;
export const CONTENTS_ROWS = 34;
export const INDEX_ROWS = 34;
export const TIGHT_ROWS = 39; // in slightly smaller type, used only when that saves a page
export const NUMBERS_PER_ROW = 5;
export const CHAPTER_ROWS = 32;
export const MAX_PAGES_FOR_GUTTER = 700;

const byText = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** "Raton, Colfax, New Mexico, United States" -> "United States, New Mexico". */
export function placeKey(place) {
  const parts = String(place ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.reverse().slice(0, 2).join(', ');
}

/** "Ihda, Krishanna Dora (Jones)": filed under the surname at birth, with a later surname in brackets. */
export function ancestorKey(a) {
  if (!a.name) return '';
  if (!a.surname) return a.name;
  const marker = `(${a.surname})`;
  const at = a.name.indexOf(marker);
  if (at >= 0) {
    const given = a.name.slice(0, at).trim();
    const later = a.name.slice(at + marker.length).trim();
    return `${a.surname}${given ? `, ${given}` : ''}${later ? ` (${later})` : ''}`;
  }
  // Only a whole word counts, and the last one: "Grace Grace" is filed as "Grace, Grace".
  const word = lastWholeWord(a.name, a.surname);
  if (word < 0) return a.name;
  const rest = `${a.name.slice(0, word)} ${a.name.slice(word + a.surname.length)}`.replace(/\s+/g, ' ').trim();
  return rest ? `${a.surname}, ${rest}` : a.surname;
}

export const INDEXES = [
  // `tag` is shown in brackets after the name and is never cut short. Only a printable ID is ever there.
  { id: 'ancestors', title: 'Ancestors and Relatives', key: (sub) => ancestorKey(sub.ancestor), tag: (sub) => sub.ancestor.wtId },
  { id: 'contributors', title: 'Contributors', key: (sub) => creditName(sub.contributor) },
  { id: 'places', title: 'Birthplaces', key: (sub) => placeKey(sub.ancestor.birthPlace) },
  { id: 'recipes', title: 'Recipes A to Z', key: (sub) => sub.recipe.title },
];

export function groupChapters(subs) {
  return CATEGORIES
    .map((name) => ({ name, entries: subs.filter((s) => chapterOf(s) === name).sort((a, b) => byText(a.recipe.title, b.recipe.title)) }))
    .filter((c) => c.entries.length);
}

const ONE_EACH = { story: [undefined], recipe: [undefined] };

/** How many lines of a list go on a page: a few left over are pulled in with smaller type, not given a page. */
function rowsPerPage(count, usual) {
  const tight = Math.ceil(count / TIGHT_ROWS) < Math.ceil(count / usual);
  return { size: tight ? TIGHT_ROWS : usual, tight };
}

/**
 * { pages: [{ type, number, side, ... }], chapters, total }. `thanks` is true when there are proofreaders to
 * thank. `shares` maps a recipe to the words for each of its
 * pages (shareRecipe in layout.js); a recipe without an entry takes two pages.
 */
export function planBook(subs, shares = new Map(), { thanks = false } = {}) {
  const pages = [];
  const add = (type, data = {}) => {
    const number = pages.length + 1;
    const p = { type, number, side: number % 2 ? 'right' : 'left', ...data };
    pages.push(p);
    return p;
  };
  // A recipe with an odd number of pages gets a page for notes after it, with its name (without any English in brackets).
  const startOnLeft = () => {
    if ((pages.length + 1) % 2 === 0) return;
    const title = pages.at(-1)?.sub?.recipe.title;
    add('notes', title ? { about: title.replace(/\s*\([^()]*\)\s*$/, '') || title } : {});
  };

  const chapters = groupChapters(subs);
  const used = INDEXES.filter((ix) => subs.some((s) => ix.key(s)));

  add('title');
  add('rights');
  add('welcome');
  add('howto');
  const contentsRows = chapters.reduce((n, c) => n + 1 + c.entries.length, 0) + (used.length ? used.length + 1 : 0);
  const contentsFit = rowsPerPage(contentsRows, CONTENTS_ROWS);
  const contents = Array.from({ length: Math.max(1, Math.ceil(contentsRows / contentsFit.size)) }, () => add('contents', { tight: contentsFit.tight }));

  const rows = [];
  for (const chapter of chapters) {
    startOnLeft();
    const opener = add('chapter-title', { chapter: chapter.name, count: chapter.entries.length });
    const list = add('chapter-list', { chapter: chapter.name, rows: [] });
    rows.push({ group: true, label: chapter.name, numbers: String(opener.number) });
    for (const sub of chapter.entries) {
      const { story: storyParts, recipe: recipeParts } = shares.get(sub) ?? ONE_EACH;
      startOnLeft();
      const [story] = storyParts.map((part) => add('story', { sub, part }));
      for (const part of recipeParts) add('recipe', { sub, part });
      sub.__page = story.number;
      rows.push({ label: sub.recipe.title, numbers: String(story.number) });
      list.rows.push({ label: sub.recipe.title, numbers: String(story.number) });
    }
    // The chapter ends with two facing pages for notes, so the next one opens on the left, facing its list of recipes.
    startOnLeft();
    add('notes');
    add('notes');
    if (list.rows.length > CHAPTER_ROWS) {
      const left = list.rows.length - (CHAPTER_ROWS - 1);
      list.rows = [...list.rows.slice(0, CHAPTER_ROWS - 1), { label: `and ${left} more in the pages that follow`, numbers: '' }];
    }
  }

  const indexRows = [];
  for (const index of used) {
    const groups = new Map();
    for (const sub of subs) {
      const key = index.key(sub);
      if (!key) continue;
      const tag = index.tag?.(sub) ?? '';
      // Two people who share a name stay apart when their IDs differ.
      const group = `${key}\n${tag}`;
      if (!groups.has(group)) groups.set(group, { label: key, tag, numbers: [] });
      groups.get(group).numbers.push(sub.__page);
    }
    // A long list of page numbers carries on to further rows, so none is cut off in print.
    const sorted = [...groups.values()].sort((a, b) => byText(a.label, b.label) || byText(a.tag, b.tag))
      .flatMap(({ label, tag, numbers }) => chunk(numbers.sort((a, b) => a - b), NUMBERS_PER_ROW)
        .map((some, i) => ({ label: i ? '' : label, tag: i ? '' : tag, numbers: some.join(', ') })));
    let first = null;
    const { size, tight } = rowsPerPage(sorted.length, INDEX_ROWS);
    for (const part of chunk(sorted, size)) {
      const p = add('index', { title: index.title, rows: part, tight, continued: Boolean(first) });
      first ??= p;
    }
    indexRows.push({ label: index.title, numbers: String(first.number) });
  }
  if (indexRows.length) rows.push({ group: true, label: 'Indexes', numbers: '' }, ...indexRows);
  for (const sub of subs) delete sub.__page;

  if (thanks) add('thanks');
  add('join');
  while (pages.length < MIN_PAGES || pages.length % 2) add('notes');

  chunk(rows, contentsFit.size).forEach((part, i) => { if (contents[i]) contents[i].rows = part; });
  for (const p of contents) p.rows ??= [];

  return { pages, chapters: chapters.map((c) => ({ name: c.name, count: c.entries.length })), total: pages.length };
}
