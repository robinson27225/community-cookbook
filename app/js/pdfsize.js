// Chrome rounds PDF page sizes slightly (a 6.125 in page comes out 440.88 pt instead of 441). This rewrites the
// page-size boxes to the exact size KDP expects, without moving any other byte in the file.

/** Returns { bytes, changed, found }. `width` and `height` are in inches. Throws if the file is not that size. */
export function exactPageSize(bytes, width, height) {
  const want = [width * 72, height * 72].map((n) => Math.round(n * 1000) / 1000);
  const out = new Uint8Array(bytes);
  const latin = new TextDecoder('latin1');
  let text = '';
  for (let i = 0; i < out.length; i += 1 << 20) text += latin.decode(out.subarray(i, i + (1 << 20)));
  let found = 0;
  let changed = 0;
  for (const match of text.matchAll(/\/MediaBox\s*\[([^\]]*)\]/g)) {
    const box = match[1].trim().split(/\s+/).map(Number);
    if (box.length !== 4 || Math.abs(box[2] - want[0]) > 1.5 || Math.abs(box[3] - want[1]) > 1.5) {
      throw new Error(`That PDF has a page ${(box[2] / 72).toFixed(3)} by ${(box[3] / 72).toFixed(3)} inches, not ${width} by ${height}. Save it again with Margins set to None.`);
    }
    found += 1;
    const start = match.index + match[0].indexOf('[') + 1;
    const room = match[1].length;
    if (Math.abs(box[2] - want[0]) < 0.006 && Math.abs(box[3] - want[1]) < 0.006) continue;
    // Use as many decimals as fit in the space the old numbers took (a tenth of a point is 1/720 inch).
    const next = [3, 2, 1].map((d) => `0 0 ${Number(want[0].toFixed(d))} ${Number(want[1].toFixed(d))}`).find((s) => s.length <= room);
    if (!next) throw new Error('The page size in that PDF could not be rewritten.');
    for (let i = 0; i < room; i++) out[start + i] = (next[i] ?? ' ').charCodeAt(0);
    changed += 1;
  }
  if (!found) throw new Error('No pages were found. Choose the PDF saved from this page.');
  return { bytes: out, changed, found };
}
