// Photos are redrawn in the browser before they are sent: no larger than needed for print, and without the
// camera's hidden details (including where the picture was taken). Cropping happens here too, so the parts cut
// away never leave the member's computer.
export const MAX_SIDE = 3000;
const MAX_CHARS = 5_500_000; // about 4 MB of picture once encoded
const MAX_DOWNLOAD = 40_000_000;

function encode(source, sx, sy, sw, sh) {
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL('image/jpeg', 0.9);
  for (let quality = 0.82; data.length > MAX_CHARS && quality > 0.5; quality -= 0.1) data = canvas.toDataURL('image/jpeg', quality);
  return { data, width: canvas.width, height: canvas.height };
}

/** A file or downloaded picture, ready to use: { data, width, height }. */
export async function preparePhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That file could not be read as a picture. Please use a JPEG or PNG (an iPhone HEIC photo needs saving as JPEG first).');
  }
  const ready = encode(bitmap, 0, 0, bitmap.width, bitmap.height);
  bitmap.close();
  return ready;
}

/** The pixels a crop keeps. `crop` holds fractions of the picture: { x, y, w, h }. */
export function cropPixels(crop, width, height) {
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const x = clamp(Math.round(crop.x * width), 0, width - 1);
  const y = clamp(Math.round(crop.y * height), 0, height - 1);
  return { x, y, w: clamp(Math.round(crop.w * width), 1, width - x), h: clamp(Math.round(crop.h * height), 1, height - y) };
}

export async function cropPhoto(original, crop) {
  const image = new Image();
  image.src = original.data;
  await image.decode();
  const { x, y, w, h } = cropPixels(crop, image.naturalWidth, image.naturalHeight);
  return encode(image, x, y, w, h);
}

/**
 * Tidy a pasted picture address. WikiTree addresses are moved to the host that allows reading, and a small
 * "thumbnail" address becomes the full picture. `base` is "https://www.wikitree.com" on the live site.
 * Returns { url } or { error }.
 */
export function photoLink(input, base) {
  let text = String(input ?? '').trim();
  if (!text) return { error: 'Paste the address of a picture first.' };
  if (/^(www\.)?wikitree\.com\//i.test(text)) text = `https://${text}`;
  if (text.startsWith('/photo')) text = `https://www.wikitree.com${text}`;
  let url;
  try { url = new URL(text); } catch { return { error: 'That is not a web address. It should start with https://' }; }
  const wikitree = /^(www\.)?wikitree\.com$/i.test(url.hostname);
  if (url.protocol !== 'https:' && !(wikitree && url.protocol === 'http:')) return { error: 'The address needs to start with https://' };
  if (!wikitree) return { url: url.href };
  if (/^\/photo\/[a-z]+\//i.test(url.pathname)) {
    return { error: 'That is the picture’s page. Open it, right-click the picture, and copy the image address (it has “photo.php” in it), or choose it from the profile’s photos.' };
  }
  if (!url.pathname.startsWith('/photo.php/')) return { error: 'That WikiTree address is not a picture. Look for one with “photo.php” in it.' };
  return { url: `${base}${fullPhotoPath(url.pathname)}` };
}

/** "/photo.php/thumb/c/c7/X.jpg/300px-X.jpg" -> "/photo.php/c/c7/X.jpg" */
export const fullPhotoPath = (path) => path.replace(/^\/photo\.php\/thumb\/(.+)\/\d+px-[^/]*$/, '/photo.php/$1');

/** Download a picture and prepare it. WikiTree requests carry the member's login; others never do. */
export async function downloadPhoto(url, fetchImpl = (...a) => fetch(...a)) {
  const wikitree = url.startsWith('/') || /^https:\/\/www\.wikitree\.com\//.test(url);
  let res;
  try {
    // Never use the browser's saved copy: a picture already shown on screen (or opened in a tab) is saved without
    // the permission this page needs to read it, and reusing that copy fails.
    res = await fetchImpl(url, { credentials: wikitree ? 'include' : 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('That site does not let this page read the picture. Save it to your computer, then upload it.');
  }
  if (!res.ok) throw new Error(`The picture could not be downloaded (HTTP ${res.status}). Check the address${wikitree ? ', or that you are allowed to see it' : ''}.`);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('That address does not lead to a picture.');
  if (blob.size > MAX_DOWNLOAD) throw new Error('That picture is too large. Use a smaller copy.');
  return preparePhoto(blob);
}
