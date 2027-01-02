// The proofreading bar: how many recipes nobody has read yet, and how many were read by one, two, three, or more people.
import { el } from './layout.js';

/** In order. Must match READ_GROUPS in apps-script/Code.gs: the last one is "this many or more". */
export const READ_LABELS = ['Not read yet', 'Read once', 'Read twice', 'Read 3 times', 'Read 4 or more times'];

/** How many people read each recipe, turned into how many recipes are in each group. */
export function readGroups(people) {
  const groups = READ_LABELS.map(() => 0);
  for (const n of people) groups[Math.min(n, groups.length - 1)] += 1;
  return groups;
}

/** Draw the bar in this box, or hide the box when there is nothing to show. */
export function drawReadBar(box, groups) {
  const good = Array.isArray(groups) && groups.length === READ_LABELS.length && groups.every((n) => Number.isInteger(n) && n >= 0);
  const total = good ? groups.reduce((a, b) => a + b, 0) : 0;
  box.hidden = !total;
  box.replaceChildren();
  if (!total) return;
  const bar = el('div', 'read-bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', groups.map((n, i) => `${READ_LABELS[i]}: ${n}`).join(', '));
  const key = el('div', 'read-key');
  key.setAttribute('aria-hidden', 'true'); // the bar's label says it all
  groups.forEach((n, i) => {
    if (n) {
      const part = el('div', `read-${i}`, String(n));
      part.style.flexGrow = n;
      part.title = `${READ_LABELS[i]}: ${n}`;
      bar.append(part);
    }
    const label = el('span');
    label.append(el('i', `read-${i}`), READ_LABELS[i]);
    key.append(label);
  });
  box.append(el('div', 'goal-text', `Proofreading progress: ${total} ${total === 1 ? 'recipe' : 'recipes'}`), bar, key);
}
