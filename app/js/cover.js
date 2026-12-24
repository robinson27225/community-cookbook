// KDP paperback cover: 0.125 in bleed + back (6 in) + spine + front (6 in) + 0.125 in bleed, 9.25 in tall.
// KDP places its barcode at the lower right of the back cover, so that corner is left empty.
import { FORMATS } from './cost.js';

export const SPINE_TEXT_MIN_PAGES = 79;

export function coverSize(format, pages) {
  const perPage = FORMATS[format]?.spine;
  if (!perPage) return null; // hardcover covers wrap differently: use KDP's cover calculator and template
  const spine = pages * perPage;
  const round = (n) => Math.round(n * 10000) / 10000;
  return { width: round(0.125 + 6 + spine + 6 + 0.125), height: 9.25, spine: round(spine), spineText: pages >= SPINE_TEXT_MIN_PAGES };
}

export function renderCover(settings, size) {
  const node = (tag, className, text = '') => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  };
  const cover = node('div', 'cover');
  cover.style.width = `${size.width}in`;
  cover.style.height = `${size.height}in`;
  const back = node('div', 'back', settings.back);
  const front = node('div', 'front');
  const art = node('img', settings.art ? 'art' : 'logo');
  art.src = settings.art || 'img/wikitree-emblem.png';
  art.alt = '';
  // The circle is its own element: rounding the picture itself would cut off the tips of the hill.
  const disc = node('div', 'disc');
  if (!settings.art) disc.append(art);
  front.append(settings.art ? art : disc, node('h1', '', settings.title), node('p', '', settings.subtitle));
  const spine = node('div', 'spine');
  spine.style.left = `${0.125 + 6}in`;
  spine.style.width = `${size.spine}in`;
  if (size.spineText) {
    const label = node('span', '', settings.title);
    label.style.fontSize = `${Math.min(14, Math.max(7, (size.spine - 0.125) * 72 * 0.7))}pt`;
    spine.append(label);
  }
  cover.append(back, spine, front);
  return cover;
}
