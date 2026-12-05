// The two printed pages for one recipe. The preview on screen and the printed book use exactly this.
import { chapterOf, creditName, placeOf, sizeOf, withoutBullet, isHeading, MIN_PHOTO_SIZE } from './recipe.js';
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

export function storyPage(sub, { number = 0, side = 'left' } = {}) {
  const { recipe: r, ancestor: a, contributor: c } = sub;
  const { section, body } = page(side, 'story', number);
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

  const story = el('div', 'story-text');
  for (const paragraph of String(r.story || 'The story behind the recipe appears here.').split(/\n+/)) {
    if (paragraph.trim()) story.append(el('p', '', paragraph.trim()));
  }
  body.append(flowArea([story], sub.photos.find((p) => p.slot === 'story')));
  return section;
}

function recipeList(tag, className, lines, tidy) {
  const list = el(tag, className);
  for (const raw of lines) {
    const line = tidy(raw);
    if (line) list.append(el('li', isHeading(line) ? 'subhead' : '', line));
  }
  return list;
}

export function recipePage(sub, { number = 0, side = 'right' } = {}) {
  const r = sub.recipe;
  const { section, body } = page(side, 'recipe', number);
  body.append(el('h3', 'recipe-title', r.title || 'Recipe title'));
  if (r.yield) body.append(el('p', 'yield', `Makes: ${r.yield}`));

  const photo = sub.photos.find((p) => p.slot === 'dish');
  const beside = photo?.data && /left|right/.test(placeOf(photo));
  const items = r.ingredients.length ? r.ingredients : ['One ingredient on each line'];
  const columns = !beside && items.length >= 8 && items.every((l) => l.length <= 30);
  const parts = [
    el('h4', '', 'Ingredients'),
    recipeList('ul', columns ? 'ingredients columns' : 'ingredients', items, withoutBullet),
    el('h4', '', 'Directions'),
    recipeList('ol', 'directions', r.directions.length ? r.directions : ['One step on each line'], (l) => withoutBullet(l).replace(/^\d+[.)]\s+/, '')),
  ];
  if (r.source) parts.push(el('p', 'source', `Source: ${r.source}`));
  body.append(flowArea(parts, photo));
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
