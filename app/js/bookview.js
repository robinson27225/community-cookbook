// Turns a page plan (book.js) into pages in the document, ready for Chrome's "Save as PDF".
import { el, page, storyPage, recipePage, fitPage, imagesReady, fontsReady, printedDpi } from './layout.js';
import { EDITION, BOOK_TITLE, HELP_URL } from './config.js';

export const DEFAULT_SETTINGS = {
  title: BOOK_TITLE,
  subtitle: `Family recipes shared by WikiTree members, ${EDITION} edition`,
  publisher: '',
  welcome: '',
  thanks: '',
  back: 'Every recipe here is connected to an ancestor or relative on WikiTree, the free, collaborative family tree.\n\nScan the code beside a name to meet the person behind the dish.',
};

const NOTE_LINES = 22;

const HOW_TO = [
  'Each recipe opens on a left-hand page with the person it comes from and the story behind it. The recipe follows, usually on the facing page. A long story or recipe carries on over the page.',
  'Scan the square code beside a name to open that person’s WikiTree profile. Everyone shared about here has died, apart from the members who sent the recipes. Private details appear only with permission, so some pages say little.',
  'The recipes are printed as their families share them and have not been kitchen-tested by WikiTree. Old recipes may leave out amounts, temperatures, or food safety steps that cooks expect today. Please check them with care.',
];

/** The proofreaders to thank, one on each line, as they asked to be named. */
export const thanksLines = (text) => String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

/** Who checked a recipe but is not on that list, so nobody is forgotten. An ID counts however it was typed. */
export function notThanked(rows, text) {
  const plain = (id) => id.replace(/ /g, '_').toLowerCase();
  const isId = (line, id) => ` ${plain(line).replace(/[^\p{L}\p{N}'’.-]/gu, ' ')} `.includes(` ${plain(id).replace(/_/g, ' ')} `);
  const readers = new Map(rows.flatMap((r) => r.proofs ?? []).map((p) => [plain(p.by), p.by]));
  return [...readers.values()].filter((id) => !thanksLines(text).some((line) => isId(line, id))).sort((a, b) => a.localeCompare(b, 'en'));
}

function rowList(rows) {
  const list = el('ul', 'rows');
  for (const row of rows) {
    const li = el('li', row.group ? 'group' : '');
    li.append(el('span', 'label', row.label));
    if (row.tag) li.append(el('span', 'tag', `(${row.tag})`));
    if (row.numbers) li.append(el('span', 'dots'), el('span', 'numbers', row.numbers));
    list.append(li);
  }
  return list;
}

function textPage(p, className, heading, paragraphs, number = p.number) {
  const { section, body } = page(p.side, className, number);
  if (heading) body.append(el('h2', 'heading', heading));
  for (const text of paragraphs) body.append(el('p', '', text));
  return section;
}

export function renderPage(p, settings) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const publisher = s.publisher.trim() || '[Publisher to be confirmed]';
  switch (p.type) {
    case 'story': return storyPage(p.sub, { part: p.part, number: p.number, side: p.side });
    case 'recipe': return recipePage(p.sub, { part: p.part, number: p.number, side: p.side });
    case 'title': {
      const { section, body } = page(p.side, 'title-page', 0);
      const logo = el('img');
      logo.src = 'img/wikitree-emblem.png';
      logo.alt = 'WikiTree';
      body.append(logo, el('h1', '', s.title), el('p', 'subtitle', s.subtitle));
      return section;
    }
    case 'rights':
      return textPage(p, 'rights text', '', [
        `${s.title}, ${EDITION} edition`,
        `Published by ${publisher}`,
        'Contributors keep their ownership rights in what they send. Photographs are used with the copyright owner’s permission, or are in the public domain. No contributed work may be copied for sale without its owner’s permission.',
        'Country flags are from circle-flags by HatScripts, used under the MIT license.',
        'The recipes have not been tested by the publisher. Readers prepare them at their own risk and should follow current food safety advice.',
      ], 0);
    case 'welcome':
      return textPage(p, 'welcome text', 'Welcome', (s.welcome.trim() || '[Welcome letter goes here]').split(/\n+/));
    case 'howto': return textPage(p, 'howto text', 'How to Use This Book', HOW_TO);
    case 'contents': {
      const section = textPage(p, `contents${p.tight ? ' tight' : ''}`, 'Contents', []);
      section.querySelector('.page-body').append(rowList(p.rows));
      return section;
    }
    case 'chapter-title': {
      const { section, body } = page(p.side, 'chapter-title', p.number);
      body.append(el('h1', '', p.chapter), el('p', '', p.count === 1 ? '1 recipe' : `${p.count} recipes`));
      return section;
    }
    case 'chapter-list': {
      const section = textPage(p, 'chapter-list', `In ${p.chapter}`, []);
      section.querySelector('.page-body').append(rowList(p.rows));
      return section;
    }
    case 'index': {
      const section = textPage(p, `index${p.tight ? ' tight' : ''}`, p.continued ? `${p.title} (continued)` : p.title, []);
      section.querySelector('.page-body').append(rowList(p.rows));
      return section;
    }
    case 'thanks': {
      const section = textPage(p, 'thanks text', 'Thank You', ['These WikiTree members volunteered to proofread the recipes and stories in this book. Thank you for reading with such care.']);
      const list = el('ul', 'thanks-list');
      list.append(...thanksLines(s.thanks).map((name) => el('li', '', name)));
      section.querySelector('.page-body').append(list);
      return section;
    }
    case 'join':
      return textPage(p, 'join text', 'Add Your Family to the Next Edition', [
        'WikiTree is a free family tree that genealogists build together, with one shared profile for each person and sources for the facts.',
        'To share a recipe connected to someone in your family, join WikiTree and watch for the next call for recipes.',
        HELP_URL,
      ]);
    default: {
      const { section, body } = page(p.side, 'notes', p.number);
      const ruled = el('div', 'ruled');
      for (let i = 0; i < NOTE_LINES; i++) ruled.append(el('div'));
      body.append(el('h2', '', p.about ? `Notes: ${p.about}` : 'Notes'), ruled);
      return section;
    }
  }
}

/** Fill `container` with the whole book. Returns pages that do not fit and photos that print below 200 dpi. */
export async function renderBook(container, plan, settings) {
  container.textContent = '';
  const nodes = plan.pages.map((p) => [p, renderPage(p, settings)]);
  container.append(...nodes.map(([, node]) => node));
  await fontsReady(container);
  await imagesReady(container);
  const tooLong = [];
  const lowPhotos = [];
  for (const [p, node] of nodes) {
    if (p.type === 'story' || p.type === 'recipe') {
      const fit = fitPage(node);
      if (!fit.fits) tooLong.push({ number: p.number, title: p.sub.recipe.title, over: fit.over });
      for (const dpi of Object.values(printedDpi(node))) if (dpi < 200) lowPhotos.push({ number: p.number, title: p.sub.recipe.title, dpi });
    } else if (node.querySelector('.page-body').scrollHeight - node.querySelector('.page-body').clientHeight > 1) {
      tooLong.push({ number: p.number, title: p.type, over: 1 });
    }
  }
  return { tooLong, lowPhotos };
}

/** Set the printed sheet size (Chrome follows @page when "Margins" is "None"). */
export function setPrintSize(width, height) {
  let style = document.getElementById('print-size');
  if (!style) {
    style = el('style');
    style.id = 'print-size';
    document.head.append(style);
  }
  style.textContent = `@page { size: ${width}in ${height}in; margin: 0; }`;
}
