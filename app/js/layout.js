// The printed pages for one recipe: one for the story and one for the recipe, and more when the words need them.
// The preview on screen and the printed book use exactly this.
import { chapterOf, creditName, placeOf, sizeOf, MIN_PHOTO_SIZE } from './recipe.js';
import { storyBlocks, recipeBlocks, countUnits, cutBlocks, tidyCut } from './blocks.js';
import { isFlagCode, countryName, flagUri } from './countries.js';

export const BODY_SIZES = [10.5, 10, 9.5]; // points: text steps down a little before it counts as too long
const COMFORTABLE_PHOTO = 40; // percent: an automatic photo stays at least this wide if smaller text will allow it
const WIDEST_BESIDE_TEXT = 60; // percent: an automatic photo beside the words leaves them a readable column

export function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** A QR code drawn as SVG, so it stays sharp in print. Needs vendor/qrcode.js on the page. */
export function qrSvg(text) {
  const qr = globalThis.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `-1 -1 ${n + 2} ${n + 2}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill', '#000');
  svg.append(p);
  return svg;
}

export const profileUrl = (wtId) => `https://www.wikitree.com/wiki/${encodeURI(wtId)}`;

const capital = (s) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : '');
const shortName = (c) => (c.credit === 'id' || !c.name.trim() ? c.wtId : c.name.trim().split(/\s+/)[0]);

export function page(side, kind, number) {
  const section = el('section', `page ${side} ${kind}`);
  const body = el('div', 'page-body');
  section.append(body);
  if (number) section.append(el('div', 'folio', String(number)));
  return { section, body };
}

function photoFigure(photo) {
  const figure = el('figure', `photo ${photo.slot}-photo place-${placeOf(photo)}`);
  figure.dataset.place = placeOf(photo);
  figure.dataset.size = String(sizeOf(photo));
  const img = el('img');
  img.alt = photo.caption || '';
  // The size is stated so the page can be laid out before the picture has finished loading.
  if (photo.width && photo.height) { img.width = photo.width; img.height = photo.height; }
  img.src = photo.data;
  figure.append(img);
  const caption = [String(photo.caption ?? '').trim().replace(/[.]+$/, ''), String(photo.credit ?? '').trim() && `Photo: ${photo.credit.trim()}`].filter(Boolean).join('. ');
  if (caption) figure.append(el('figcaption', '', caption));
  return figure;
}

/** The part of a page where the words and photo share the room. Order matters: words only wrap around what comes first. */
function flowArea(parts, photo) {
  const flow = el('div', 'flow');
  const figure = photo?.data ? photoFigure(photo) : null;
  const place = figure?.dataset.place ?? '';
  if (figure && place === 'bottom') flow.append(...parts, figure);
  else if (figure && place.startsWith('bottom-')) flow.append(el('div', `spacer ${place.slice(7)}`), figure, ...parts);
  else if (figure) flow.append(figure, ...parts);
  else flow.append(...parts);
  flow.append(el('div', 'end'));
  return flow;
}

const fact = (label, date, place) => {
  const value = [String(date ?? '').replace(/^the /, ''), place].filter(Boolean).join(', ');
  return value ? el('p', 'who-fact', `${label}: ${value}`) : null;
};

/** The small heading on a page that carries on from the one before. */
const continued = (sub) => el('p', 'continued-title', `${sub.recipe.title || 'Recipe title'} (continued)`);

/** `part` is the words for this page and whether it is the first of its kind; without one, everything goes on it. */
export function storyPage(sub, { number = 0, side = 'left', part = { blocks: storyBlocks(sub), first: true } } = {}) {
  const { recipe: r, ancestor: a, contributor: c } = sub;
  const { section, body } = page(side, 'story', number);
  const story = el('div', 'story-text');
  for (const block of part.blocks) story.append(el('p', '', block.text));
  if (!part.first) {
    body.append(continued(sub), flowArea([story], null));
    return section;
  }
  body.append(el('p', 'kicker', chapterOf(sub)));
  body.append(el('h2', 'title', r.title || 'Recipe title'));
  body.append(el('p', 'by', `Shared by ${creditName(c) || '…'}`));

  const who = el('div', 'who');
  const text = el('div', 'who-text');
  const relation = a.relationship && c.wtId ? `${shortName(c)}’s ${a.relationship}` : capital(a.relationship);
  text.append(el('p', 'who-name', a.name || relation || 'Your ancestor or relative'));
  if (a.name && relation) text.append(el('p', 'who-relation', relation));
  for (const line of [fact('Born', a.born, a.birthPlace), fact('Died', a.died, a.deathPlace)]) if (line) text.append(line);
  who.append(text);
  if (isFlagCode(a.country)) {
    const flag = el('figure', 'country-flag');
    const picture = el('img');
    picture.src = flagUri(a.country);
    picture.alt = `Flag of ${countryName(a.country)}`;
    flag.append(picture, el('figcaption', '', countryName(a.country)));
    who.prepend(flag);
  }
  if (a.wtId) {
    const code = el('figure', 'qr');
    code.append(qrSvg(profileUrl(a.wtId)), el('figcaption', '', a.wtId));
    who.append(code);
  }
  body.append(who);

  body.append(flowArea([story], sub.photos.find((p) => p.slot === 'story')));
  return section;
}

/** Blocks in a row of the same kind make one list. A page that starts part way through carries on the numbering. */
function recipeParts(blocks, columns) {
  const parts = [];
  let list = null;
  for (const block of blocks) {
    if (block.kind === 'heading') { parts.push(el('h4', '', block.text)); list = null; continue; }
    if (block.kind === 'source') { parts.push(el('p', 'source', block.text)); list = null; continue; }
    if (list?.kind !== block.kind) {
      const steps = block.kind === 'step';
      list = { kind: block.kind, node: el(steps ? 'ol' : 'ul', steps ? 'directions' : columns ? 'ingredients columns' : 'ingredients') };
      if (steps) {
        const next = blocks.slice(blocks.indexOf(block)).find((b) => b.kind === 'step' && b.number && !b.carried);
        if (next) list.node.style.counterReset = `step ${next.number - 1}`;
      }
      parts.push(list.node);
    }
    list.node.append(el('li', block.subhead ? 'subhead' : block.note ? 'note' : block.carried ? 'carried' : '', block.text));
  }
  return parts;
}

export function recipePage(sub, { number = 0, side = 'right', part = { blocks: recipeBlocks(sub), first: true } } = {}) {
  const r = sub.recipe;
  const { section, body } = page(side, 'recipe', number);
  const photo = part.first ? sub.photos.find((p) => p.slot === 'dish') : null;
  if (part.first) {
    body.append(el('h3', 'recipe-title', r.title || 'Recipe title'));
    if (r.yield) body.append(el('p', 'yield', `Makes: ${r.yield}`));
  } else {
    body.append(continued(sub));
  }
  const beside = photo?.data && /left|right/.test(placeOf(photo));
  const columns = !beside && r.ingredients.length >= 8 && r.ingredients.every((l) => l.length <= 30);
  body.append(flowArea(recipeParts(part.blocks, columns), photo));
  return section;
}

/** How far down the flow area the words and photo reach. */
function usedHeight(flow) {
  const end = flow.querySelector(':scope > .end');
  return end.offsetTop + end.offsetHeight;
}

/** Give the photo a width (percent), keep it no taller than its room, and push "bottom" photos down. */
function arrange(flow, figure, percent) {
  const spacer = flow.querySelector(':scope > .spacer');
  if (spacer) spacer.style.height = '0px';
  figure.style.marginTop = '';
  figure.style.width = `${percent}%`;
  const room = flow.clientHeight;
  if (room > 0 && figure.offsetHeight > room - 10) {
    figure.style.width = `${Math.max(10, Math.floor((percent * (room - 24)) / figure.offsetHeight))}%`;
  }
  if (spacer) {
    const margin = parseFloat(getComputedStyle(figure).marginTop) || 0;
    spacer.style.height = `${Math.max(0, Math.floor(flow.clientHeight - figure.offsetHeight - margin - 1))}px`;
  } else if (figure.dataset.place === 'bottom') {
    const free = flow.clientHeight - usedHeight(flow);
    if (free > 1) figure.style.marginTop = `${(parseFloat(getComputedStyle(figure).marginTop) || 0) + free - 1}px`;
  }
}

/**
 * A bottom photo may grow past the beside-the-words limit while all the words stay above it. Returns that width,
 * or 0 when the words need to wrap.
 */
function widestBelowWords(flow, figure) {
  const last = flow.querySelector(':scope > .end').previousElementSibling;
  if (!figure.dataset.place.startsWith('bottom-') || !last || last === figure) return 0;
  for (let percent = 100; percent > WIDEST_BESIDE_TEXT; percent -= 2) {
    arrange(flow, figure, percent);
    const clear = last.offsetTop + last.offsetHeight <= figure.offsetTop;
    if (clear && usedHeight(flow) - flow.clientHeight <= 1) return percent;
  }
  return 0;
}

/**
 * Settle the text size, and an automatic photo's size, on a page that is in the document. Returns
 * { fits, size, photoSize, over }, where `over` is roughly how many lines too long the page is at the smallest.
 */
export function fitPage(section) {
  const body = section.querySelector('.page-body');
  const flow = section.querySelector('.flow');
  const figure = flow?.querySelector(':scope > .photo');
  const overflow = () => Math.max(body.scrollHeight - body.clientHeight, flow ? usedHeight(flow) - flow.clientHeight : 0);
  const chosen = figure ? Number(figure.dataset.size) : 0;
  const automatic = Boolean(figure) && !chosen;
  const widest = figure && /left|right/.test(figure.dataset.place) ? WIDEST_BESIDE_TEXT : 100;
  let extra = 0;
  for (const floor of automatic ? [COMFORTABLE_PHOTO, MIN_PHOTO_SIZE] : [chosen]) {
    for (const size of BODY_SIZES) {
      section.style.setProperty('--body-size', `${size}pt`);
      if (figure) arrange(flow, figure, floor);
      extra = overflow();
      if (extra > 1) continue;
      if (!automatic) return { fits: true, size, photoSize: chosen, over: 0 };
      const below = widestBelowWords(flow, figure);
      if (below) {
        // Use the width actually drawn: a tall photo is narrowed to stay on the page.
        return { fits: true, size, photoSize: Math.round(parseFloat(figure.style.width)), over: 0 };
      }
      let low = floor;
      let high = widest;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        arrange(flow, figure, middle);
        if (overflow() <= 1) low = middle;
        else high = middle - 1;
      }
      arrange(flow, figure, low);
      return { fits: true, size, photoSize: low, over: 0 };
    }
  }
  const lineHeight = (BODY_SIZES.at(-1) * 1.35 * 96) / 72;
  return { fits: false, size: BODY_SIZES.at(-1), photoSize: chosen || MIN_PHOTO_SIZE, over: Math.max(1, Math.ceil(extra / lineHeight)) };
}

export const imagesReady = (root) => Promise.all([...root.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));

/** Load every Roboto face the text needs (including accented and non-Latin letters) before measuring or printing. */
export async function fontsReady(root) {
  const text = `${root.textContent} ABCabc123`;
  const faces = ['400', 'italic 400', '500', '700', 'italic 700'];
  await Promise.all(faces.map((face) => document.fonts.load(`${face} 10pt Roboto`, text).catch(() => {})));
  await document.fonts.ready;
}

/** Does this page hold its words at full text size, with an automatic photo no smaller than is comfortable? */
function fitsComfortably(section) {
  const body = section.querySelector('.page-body');
  const flow = section.querySelector('.flow');
  const figure = flow.querySelector(':scope > .photo');
  section.style.setProperty('--body-size', `${BODY_SIZES[0]}pt`);
  if (figure) arrange(flow, figure, Number(figure.dataset.size) || COMFORTABLE_PHOTO);
  return Math.max(body.scrollHeight - body.clientHeight, usedHeight(flow) - flow.clientHeight) <= 1;
}

/**
 * Share the story, or the recipe, over as many pages as it needs. One page is always tried first, with smaller text
 * and a smaller automatic photo. Only when that is not enough do the words carry on to further pages, at full size.
 */
async function sharePages(stage, sub, make, blocks) {
  const trial = (part) => { const section = make(sub, { part }); stage.append(section); return section; };
  const whole = trial({ blocks, first: true });
  await fontsReady(whole);
  await imagesReady(whole);
  const { fits } = fitPage(whole);
  const hasPhoto = Boolean(whole.querySelector('.photo'));
  whole.remove();
  if (fits) return [{ blocks, first: true }];

  const parts = [];
  let rest = blocks;
  while (rest.length) {
    const first = !parts.length;
    const holds = (units) => {
      const section = trial({ blocks: cutBlocks(rest, units)[0], first });
      const ok = fitsComfortably(section);
      section.remove();
      return ok;
    };
    let low = 0;
    let high = countUnits(rest);
    if (holds(high)) { parts.push({ blocks: rest, first }); break; }
    while (low < high - 1) {
      const middle = Math.floor((low + high) / 2);
      if (holds(middle)) low = middle;
      else high = middle;
    }
    // A big photo may fill the first page. Otherwise at least one word goes on each page, so this always ends.
    const [here, later] = low ? tidyCut(rest, low) : first && hasPhoto ? [[], rest] : cutBlocks(rest, 1);
    parts.push({ blocks: here, first });
    rest = later;
  }
  return parts;
}

/** The words for each page of a recipe: { story: [part, ...], recipe: [part, ...] }. `stage` must be laid out (not hidden). */
export async function shareRecipe(stage, sub) {
  return {
    story: await sharePages(stage, sub, storyPage, storyBlocks(sub)),
    recipe: await sharePages(stage, sub, recipePage, recipeBlocks(sub)),
  };
}

/** One recipe's finished pages, starting on a left page: [{ kind, section, fit }]. They are left in `stage`. */
export async function recipePages(stage, sub) {
  const { story, recipe } = await shareRecipe(stage, sub);
  const list = [...story.map((part) => ({ kind: 'story', part })), ...recipe.map((part) => ({ kind: 'recipe', part }))];
  const pages = list.map(({ kind, part }, i) => ({ kind, section: (kind === 'story' ? storyPage : recipePage)(sub, { part, side: i % 2 ? 'right' : 'left' }) }));
  stage.append(...pages.map((p) => p.section));
  await fontsReady(stage);
  await imagesReady(stage);
  for (const p of pages) p.fit = fitPage(p.section);
  return pages;
}

/** Dots per inch each photo on a page will print at, keyed by slot. */
export function printedDpi(section) {
  const out = {};
  for (const slot of ['story', 'dish']) {
    const img = section.querySelector(`.${slot}-photo img`);
    if (!img?.naturalWidth || !img.clientWidth) continue;
    out[slot] = Math.round((img.naturalWidth * 96) / img.clientWidth);
  }
  return out;
}
