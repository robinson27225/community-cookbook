// The recipe and photo fields, shared by the submit page and the editor page, and the live preview of the pages.
import { CATEGORIES, categorize } from './categories.js';
import { LIMITS, LOW_DPI, lines, PHOTO_PLACES, DEFAULT_PLACE, MIN_PHOTO_SIZE, placeOf, sizeOf, needsOwner, PHOTO_CREDITS, startingCredit } from './recipe.js';
import { el, recipePages, printedDpi } from './layout.js';
import { preparePhoto, cropPhoto, downloadPhoto, photoLink } from './photos.js';
import { cropDialog } from './crop.js';
import { PHOTO_BASE } from './config.js';

const SLOTS = { story: 'Photo for the story page (your ancestor, the recipe card…)', dish: 'Photo for the recipe page (the finished dish)' };

function field(id, label, control, help) {
  const box = el('div', 'mb-3');
  const title = el('label', 'form-label', label);
  title.htmlFor = id;
  control.id = id;
  box.append(title, control);
  if (help) box.append(el('div', 'form-text', help));
  return box;
}

function input(max, rows) {
  const control = el(rows ? 'textarea' : 'input', 'form-control');
  if (rows) control.rows = rows;
  else control.type = 'text';
  if (max) control.maxLength = max;
  return control;
}

/**
 * Build the fields inside `container`, bound to `sub`. Calls `changed()` after any edit.
 * `listPhotos()` resolves to the relative's profile photos, or throws a message saying why they can't be shown.
 */
export function recipeFields(container, sub, changed, prefix = 'r', { listPhotos } = {}) {
  container.textContent = '';
  const r = sub.recipe;
  const text = (key, label, max, rows, help) => {
    const control = input(max, rows);
    control.value = Array.isArray(r[key]) ? r[key].join('\n') : r[key];
    control.addEventListener('input', () => {
      r[key] = Array.isArray(r[key]) ? lines(control.value) : control.value;
      if (key === 'title' || key === 'ingredients') suggest();
      changed();
    });
    container.append(field(`${prefix}-${key}`, label, control, help));
  };

  text('title', 'Recipe title', LIMITS.title);
  const chapter = el('select', 'form-select');
  const suggest = () => {
    chapter.options[0].textContent = `Suggested: ${categorize({ title: r.title, ingredients: r.ingredients })}`;
  };
  chapter.append(new Option('', ''), ...CATEGORIES.map((c) => new Option(c, c)));
  chapter.value = r.category;
  chapter.addEventListener('change', () => { r.category = chapter.value; changed(); });
  container.append(field(`${prefix}-category`, 'Chapter', chapter));
  suggest();

  text('story', 'The story', LIMITS.story, 6, 'Who made it, when it was served, and what you remember. A photo shares the page with the words: about 330 words fit without one, and a longer story carries on to another page. Don’t name or describe any living person except yourself, and leave out sensitive details that shouldn’t be public.');
  text('yield', 'Makes (optional)', LIMITS.yield, 0, 'For example: 24 cookies, or serves 6.');
  text('ingredients', 'Ingredients', 0, 8, 'One on each line. End a line with a colon to make a small heading, such as “For the frosting:”.');
  text('directions', 'Directions', LIMITS.directions, 8, 'One step on each line, in your own words. Start a line with “Note:” for a note that isn’t a numbered step. Long directions carry on to another page.');
  text('source', 'Source (optional)', LIMITS.source, 0, 'For example: a handwritten card in your recipe box. Name no living person but yourself.');

  for (const [slot, label] of Object.entries(SLOTS)) container.append(photoField(sub, slot, label, changed, prefix, listPhotos));
}

function photoField(sub, slot, label, changed, prefix, listPhotos) {
  const box = el('fieldset', 'photo-field mb-3');
  const current = () => sub.photos.find((p) => p.slot === slot);
  const button = (text, className, action) => {
    const b = el('button', `btn ${className} btn-sm`, text);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  };

  /** Put a prepared picture in this slot, keeping the words and settings already chosen. */
  const place = (ready, { caption = '', sourceUrl = '' } = {}) => {
    const old = current();
    sub.photos = sub.photos.filter((p) => p.slot !== slot);
    sub.photos.push({
      slot,
      caption: old?.caption || caption.slice(0, LIMITS.caption),
      credit: startingCredit(old?.credit, sourceUrl),
      place: old?.place ?? DEFAULT_PLACE[slot],
      size: old?.size ?? 0,
      sourceUrl,
      ...ready,
      original: { ...ready },
      crop: null,
    });
    draw();
    changed();
  };

  const attempt = async (note, work) => {
    note.className = 'small mt-1';
    note.textContent = 'Getting the picture…';
    try {
      await work();
    } catch (error) {
      note.className = 'small mt-1 text-danger';
      note.textContent = error.message;
    }
  };

  function chooser() {
    box.append(el('legend', 'form-label fs-6', `${label} (optional)`));
    const note = el('div', 'small mt-1');
    note.setAttribute('role', 'status');

    const file = el('input', 'form-control mb-2');
    file.type = 'file';
    file.id = `${prefix}-photo-${slot}`;
    file.accept = 'image/jpeg,image/png,image/webp';
    file.setAttribute('aria-label', 'Upload from your computer');
    file.addEventListener('change', () => file.files[0] && attempt(note, async () => place(await preparePhoto(file.files[0]))));

    const row = el('div', 'input-group input-group-sm mb-2');
    const link = el('input', 'form-control');
    link.type = 'url';
    link.id = `${prefix}-link-${slot}`;
    link.placeholder = 'Or paste a picture link: https://www.wikitree.com/photo.php/…';
    link.setAttribute('aria-label', 'Picture link');
    const addLink = () => attempt(note, async () => {
      const { url, error } = photoLink(link.value, PHOTO_BASE);
      if (error) throw new Error(error);
      place(await downloadPhoto(url), { sourceUrl: new URL(url, 'https://www.wikitree.com').href });
    });
    link.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });
    row.append(link, button('Add link', 'btn-secondary', addLink));

    box.append(file, row);
    if (listPhotos) {
      const gallery = el('div', 'gallery mt-2');
      box.append(button('Choose from their WikiTree photos', 'btn-secondary', () => attempt(note, async () => {
        gallery.textContent = '';
        const found = await listPhotos();
        const limits = found.note ? ` ${found.note}` : '';
        note.textContent = (found.length
          ? 'Choose one. A photo on a profile is not necessarily free to use: you need to own its copyright or have the owner’s permission, unless it is in the public domain.'
          : 'No photos were found on that profile that can be used here.') + limits;
        for (const item of found) {
          const pick = el('button', 'gallery-item');
          pick.type = 'button';
          pick.title = item.title;
          const thumb = el('img');
          thumb.src = item.thumb;
          thumb.alt = '';
          thumb.loading = 'lazy';
          pick.append(thumb, el('span', '', `${item.isSource ? 'Document: ' : ''}${item.title}`));
          pick.addEventListener('click', () => attempt(note, async () => {
            place(await downloadPhoto(item.full), { caption: item.title, sourceUrl: new URL(item.full, 'https://www.wikitree.com').href });
          }));
          gallery.append(pick);
        }
      })), gallery);
    }
    box.append(note);
  }

  function settings(photo) {
    box.append(el('legend', 'form-label fs-6', label));
    const head = el('div', 'd-flex gap-2 align-items-start mb-2');
    const thumb = el('img', 'photo-thumb');
    thumb.src = photo.data;
    thumb.alt = 'The chosen photo';
    const actions = el('div', 'd-flex flex-wrap gap-2');
    actions.append(
      button('Crop', 'btn-secondary', async () => {
        const now = current();
        // The uncropped picture is only kept in this browser, so a crop can be widened again before sending.
        now.original ??= { data: now.data, width: now.width, height: now.height };
        const chosen = await cropDialog(now.original.data, now.crop);
        if (!chosen) return;
        Object.assign(now, await cropPhoto(now.original, chosen), { crop: chosen });
        delete now.fileId;
        draw();
        changed();
      }),
      button('Remove this photo', 'btn-secondary', () => { sub.photos = sub.photos.filter((p) => p.slot !== slot); draw(); changed(); }),
      el('div', 'form-text w-100', `${photo.width} × ${photo.height} pixels.`),
    );
    head.append(thumb, actions);
    box.append(head);

    const layout = el('div', 'row g-2 mb-2');
    const where = el('select', 'form-select form-select-sm');
    for (const [value, text] of Object.entries(PHOTO_PLACES)) where.append(new Option(text, value));
    where.value = placeOf(photo);
    where.addEventListener('change', () => { current().place = where.value; changed(); });
    const whereBox = el('div', 'col-sm-6');
    whereBox.append(field(`${prefix}-place-${slot}`, 'Place on the page', where));

    const sizeBox = el('div', 'col-sm-6');
    const slider = el('input', 'form-range');
    slider.type = 'range';
    slider.min = String(MIN_PHOTO_SIZE);
    slider.max = '100';
    slider.step = '5';
    slider.value = String(sizeOf(photo) || 50);
    slider.disabled = !sizeOf(photo);
    const auto = el('input', 'form-check-input');
    auto.type = 'checkbox';
    auto.id = `${prefix}-auto-${slot}`;
    auto.checked = !sizeOf(photo);
    const autoLabel = el('label', 'form-check-label small', 'Fit the space automatically');
    autoLabel.htmlFor = auto.id;
    const width = el('div', 'form-text');
    const say = () => { width.textContent = auto.checked ? 'As large as the words allow. For the biggest photo, place it in the middle.' : `${slider.value}% of the page width.`; };
    auto.addEventListener('change', () => { slider.disabled = auto.checked; current().size = auto.checked ? 0 : Number(slider.value); say(); changed(); });
    slider.addEventListener('input', () => { current().size = Number(slider.value); say(); changed(); });
    const check = el('div', 'form-check');
    check.append(auto, autoLabel);
    sizeBox.append(field(`${prefix}-size-${slot}`, 'Size', slider), check, width);
    say();
    layout.append(whereBox, sizeBox);
    box.append(layout);

    for (const [key, name] of [['caption', 'Caption'], ['credit', photo.sourceUrl ? 'Owner or collection (needed for linked photos)' : 'Owner or collection']]) {
      const control = input(key === 'caption' ? LIMITS.caption : LIMITS.credit);
      control.value = photo[key];
      const wrapper = field(`${prefix}-${key}-${slot}`, name, control, key === 'credit' ? 'If the owner is living, use “Used with permission”. Name no living person.' : '');
      // Outline the owner box in red for as long as it is what stops the recipe being sent.
      const mark = () => {
        if (key !== 'credit') return;
        const missing = needsOwner(current());
        control.classList.toggle('is-invalid', missing);
        control.setAttribute('aria-invalid', String(missing));
      };
      if (key === 'credit' && photo.sourceUrl) {
        const warning = el('div', 'invalid-feedback fw-bold', 'Fill this in: who owns this picture?');
        warning.id = `${control.id}-needed`;
        control.setAttribute('aria-describedby', warning.id);
        control.after(warning);
      }
      control.addEventListener('input', () => { current()[key] = control.value; mark(); changed(); });
      mark();
      if (key === 'credit') {
        const usual = el('div', 'd-flex flex-wrap gap-2 mb-2');
        usual.append(...PHOTO_CREDITS.map((words) => button(words, 'btn-secondary', () => { control.value = words; control.dispatchEvent(new Event('input', { bubbles: true })); })));
        control.before(usual);
      }
      box.append(wrapper);
    }
    if (photo.sourceUrl) {
      const source = el('a', 'small d-block', 'See where this picture came from');
      source.href = photo.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      box.append(source);
    }
  }

  function draw() {
    box.textContent = '';
    const photo = current();
    if (photo) settings(photo);
    else chooser();
  }
  draw();
  return box;
}

/**
 * Draw the recipe’s pages into `container`, scaled to its width. Resolves to a list of fit problems (normally empty,
 * since long words carry on to further pages) and records each photo's printed dots per inch on the submission.
 */
export function makePreview(container, status) {
  let turn = 0;
  const scale = () => {
    for (const frame of container.querySelectorAll('.page-frame')) {
      const s = Math.min(1, frame.parentElement.clientWidth / (6.125 * 96));
      frame.style.width = `${6.125 * s}in`;
      frame.style.height = `${9.25 * s}in`;
      frame.firstChild.style.transform = `scale(${s})`;
    }
  };
  new ResizeObserver(scale).observe(container);

  return async function draw(sub) {
    const mine = ++turn;
    const stage = el('div', 'preview-stage');
    document.body.append(stage); // measured off screen first, so the preview never flickers
    let pages;
    try {
      pages = await recipePages(stage, sub);
    } catch (error) {
      stage.remove();
      throw error;
    }
    if (mine !== turn) { stage.remove(); return null; }
    const problems = [];
    const notes = [];
    pages.forEach(({ section, kind, fit }) => {
      if (!fit.fits) problems.push(`A ${kind} page is about ${fit.over} ${fit.over === 1 ? 'line' : 'lines'} too long. Make its photo smaller, or shorten the ${kind === 'recipe' ? 'ingredients or directions' : 'story'}.`);
      for (const [slot, dpi] of Object.entries(printedDpi(section))) {
        const photo = sub.photos.find((p) => p.slot === slot);
        if (photo) photo.dpi = dpi;
        if (dpi < LOW_DPI) notes.push(`The ${slot === 'dish' ? 'dish' : 'story'} photo may look blurry in print (${dpi} dots per inch). A larger copy would be better.`);
      }
    });
    container.textContent = '';
    for (const { section } of pages) {
      const slot = el('div', 'page-slot');
      const frame = el('div', 'page-frame');
      frame.append(section);
      slot.append(frame);
      container.append(slot);
    }
    stage.remove();
    scale();
    const count = (kind) => pages.filter((p) => p.kind === kind).length;
    status.textContent = '';
    status.append(el('div', problems.length ? 'fit no' : 'fit yes', problems.length ? problems.join(' ') : pages.length === 2 ? 'Both pages fit.' : `Everything fits. Your recipe takes ${pages.length} pages: ${count('story')} for the story and ${count('recipe')} for the recipe.`));
    for (const note of notes) status.append(el('div', 'fit warn', note));
    return problems;
  };
}

export function debounce(fn, ms = 200) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}
