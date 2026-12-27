// The words of a story or recipe as a list of blocks, and where to cut that list when it needs another page.
// No page and no network: safe to test on its own.
import { withoutBullet, isHeading, isNote } from './recipe.js';

const KEEP_TOGETHER = 500; // characters: a direction this short moves to the next page whole

const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
/** Stories and directions may be cut between words. Everything else moves whole. */
const canCut = (b) => (b.kind === 'paragraph' || b.kind === 'step') && !b.subhead;
const unitsIn = (b) => (canCut(b) ? wordsOf(b.text).length : 1);
const isHead = (b) => b.kind === 'heading' || Boolean(b.subhead);

export function storyBlocks(sub) {
  return String(sub.recipe.story || 'The story behind the recipe appears here.').split(/\n+/)
    .map((text) => text.trim()).filter(Boolean).map((text) => ({ kind: 'paragraph', text }));
}

export function recipeBlocks(sub) {
  const r = sub.recipe;
  const list = (kind, given, empty, tidy) => (given.length ? given : [empty]).map(tidy).filter(Boolean)
    .map((text) => ({ kind, text, subhead: isHeading(text) }));
  const steps = list('step', r.directions, 'One step on each line', (l) => withoutBullet(l).replace(/^\d+[.)]\s+/, ''));
  let number = 0;
  for (const step of steps) {
    if (isNote(step.text)) Object.assign(step, { note: true, subhead: false }); // even "NOTE: DO NOT STIR"
    else if (!step.subhead) step.number = ++number;
  }
  return [
    { kind: 'heading', text: 'Ingredients' },
    ...list('ingredient', r.ingredients, 'One ingredient on each line', withoutBullet),
    { kind: 'heading', text: 'Directions' },
    ...steps,
    ...(r.source ? [{ kind: 'source', text: `Source: ${r.source}` }] : []),
  ];
}

export const countUnits = (blocks) => blocks.reduce((n, b) => n + unitsIn(b), 0);

/** Cut a block after `count` words. The second half is marked as carried over, so it gets no number of its own. */
function cutBlock(block, count) {
  const words = wordsOf(block.text);
  return [{ ...block, text: words.slice(0, count).join(' ') }, { ...block, text: words.slice(count).join(' '), carried: true }];
}

/** The first `units` units, and the rest. */
export function cutBlocks(blocks, units) {
  const here = [];
  for (const [i, block] of blocks.entries()) {
    const size = unitsIn(block);
    if (units < size) {
      if (!units) return [here, blocks.slice(i)];
      const [start, end] = cutBlock(block, units);
      return [[...here, start], [end, ...blocks.slice(i + 1)]];
    }
    here.push(block);
    units -= size;
  }
  return [here, []];
}

/**
 * Cut at a good place at or before `units`: between blocks or after a sentence rather than in the middle of one,
 * and never just after a heading. Falls back to the plain cut when a better one would leave the page empty.
 */
export function tidyCut(blocks, units) {
  const plain = cutBlocks(blocks, units);
  let [here, later] = plain;
  if (later[0]?.carried && later[0] !== blocks[0]) {
    const at = here.length - 1;
    const whole = blocks[at];
    const sentence = here[at].text.match(/^[\s\S]*[.!?]["”’')\]]*(?=\s|$)/)?.[0];
    const shortStep = whole.kind === 'step' && whole.text.length <= KEEP_TOGETHER;
    const scrap = !sentence && here[at].text.length <= KEEP_TOGETHER; // a few words with no sentence finished
    if (at > 0 && (shortStep || scrap)) {
      [here, later] = [here.slice(0, at), blocks.slice(at)];
    } else if (sentence) {
      const [start, end] = cutBlock(whole, wordsOf(sentence).length);
      [here, later] = [[...here.slice(0, at), start], [end, ...blocks.slice(at + 1)]];
    }
  }
  while (here.length && isHead(here.at(-1))) { later = [here.at(-1), ...later]; here = here.slice(0, -1); }
  return here.length ? [here, later] : plain;
}
