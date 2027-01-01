// A checklist with a tick box and a place to write on every line, for the proofreading and final check pages.
import { el } from './layout.js';

/**
 * Turns each `li[data-topic]` of the list into { topic, tick, box }. A tick is for the reader's own use.
 * `hint` is what the empty box says. `name` starts the ids, so they stay unique on the page.
 */
export function makeChecklist(list, { hint, name, max }) {
  return [...list.querySelectorAll('li[data-topic]')].map((item, i) => {
    const row = el('div', 'form-check mb-0');
    const label = el('label', 'form-check-label');
    const tick = el('input', 'form-check-input');
    const box = el('input', 'form-control form-control-sm ask');
    label.append(...item.childNodes);
    label.htmlFor = `Tick-${i}`;
    Object.assign(tick, { type: 'checkbox', id: `Tick-${i}` });
    Object.assign(box, { type: 'text', id: `${name}-${i}`, maxLength: max, placeholder: hint, autocomplete: 'off' });
    box.setAttribute('aria-label', `${hint}: ${item.dataset.topic}`);
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }); // Enter must not press a button
    row.append(tick, label);
    item.append(row, box);
    return { topic: item.dataset.topic, tick, box };
  });
}

/** What was written, each with its topic, because it is read away from this list. */
export const written = (checklist) => checklist.filter((c) => c.box.value.trim()).map((c) => `${c.topic}: ${c.box.value.trim()}`);
