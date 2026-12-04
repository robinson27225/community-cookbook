// A small crop window: drag the box to move it, drag its corners to resize it (or use the arrow keys).
import { el } from './layout.js';

const SMALLEST = 0.05;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/** Move or resize a crop box held as fractions of the picture. `mode` is "move" or a corner: "nw", "ne", "sw", "se". */
export function adjustCrop(box, mode, dx, dy) {
  if (mode === 'move') return { ...box, x: clamp(box.x + dx, 0, 1 - box.w), y: clamp(box.y + dy, 0, 1 - box.h) };
  let left = box.x;
  let top = box.y;
  let right = box.x + box.w;
  let bottom = box.y + box.h;
  if (mode.includes('w')) left = clamp(left + dx, 0, right - SMALLEST);
  if (mode.includes('e')) right = clamp(right + dx, left + SMALLEST, 1);
  if (mode.includes('n')) top = clamp(top + dy, 0, bottom - SMALLEST);
  if (mode.includes('s')) bottom = clamp(bottom + dy, top + SMALLEST, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Show `picture` (a data address). Resolves to the chosen box, or null when cancelled. */
export function cropDialog(picture, start) {
  return new Promise((resolve) => {
    let box = start ? { ...start } : { x: 0, y: 0, w: 1, h: 1 };
    const dialog = el('dialog', 'crop-dialog');
    dialog.setAttribute('aria-label', 'Crop the photo');
    dialog.append(el('p', 'mb-2', 'Drag the corners to crop, and drag inside the box to move it. Arrow keys move it; hold Shift to resize.'));
    const stage = el('div', 'crop-stage');
    const image = el('img');
    image.src = picture;
    image.alt = '';
    image.draggable = false;
    const frame = el('div', 'crop-box');
    frame.tabIndex = 0;
    frame.setAttribute('role', 'group');
    frame.setAttribute('aria-label', 'Crop box');
    for (const corner of ['nw', 'ne', 'sw', 'se']) {
      const handle = el('span', `crop-handle ${corner}`);
      handle.dataset.mode = corner;
      frame.append(handle);
    }
    stage.append(image, frame);
    const draw = () => Object.assign(frame.style, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` });

    let drag = null;
    frame.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      frame.setPointerCapture(event.pointerId);
      drag = { mode: event.target.dataset.mode || 'move', x: event.clientX, y: event.clientY, box };
    });
    frame.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const size = stage.getBoundingClientRect();
      box = adjustCrop(drag.box, drag.mode, (event.clientX - drag.x) / size.width, (event.clientY - drag.y) / size.height);
      draw();
    });
    for (const type of ['pointerup', 'pointercancel']) frame.addEventListener(type, () => { drag = null; });
    frame.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[event.key];
      if (!step) return;
      event.preventDefault();
      box = adjustCrop(box, event.shiftKey ? 'se' : 'move', ...step);
      draw();
    });

    const buttons = el('div', 'd-flex gap-2 mt-3');
    const button = (text, className, action) => {
      const b = el('button', `btn ${className}`, text);
      b.type = 'button';
      b.addEventListener('click', action);
      buttons.append(b);
    };
    let answer = null;
    button('Use this crop', 'btn-primary', () => { answer = box; dialog.close(); });
    button('Whole picture', 'btn-secondary', () => { box = { x: 0, y: 0, w: 1, h: 1 }; draw(); });
    button('Cancel', 'btn-link', () => dialog.close());
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });

    dialog.append(stage, buttons);
    document.body.append(dialog);
    draw();
    dialog.showModal();
    frame.focus();
  });
}
