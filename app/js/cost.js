// Amazon KDP, Amazon.com, 6 x 9 in (a "regular" trim size). Read from KDP's help pages on 27 November 2026:
// Paperback Printing Cost, Hardcover Printing Cost, Paperback Royalty, Hardcover Royalty, and Create a
// Paperback Cover.
// Check those pages again before setting the price.

export const FORMATS = {
  'paperback-premium': { label: 'Paperback, premium color', min: 24, max: 828, fixed: 1.0, perPage: 0.065, spine: 0.002347 },
  'paperback-standard': { label: 'Paperback, standard color', min: 72, max: 600, fixed: 1.0, perPage: 0.0255, spine: 0.002252 },
  'hardcover-premium': { label: 'Hardcover, premium color', min: 75, max: 550, fixed: 5.65, perPage: 0.065, spine: null },
};

const cents = (n) => Math.round(n * 100) / 100;
const centsUp = (n) => Math.ceil(n * 100 - 1e-6) / 100;

export const allowed = (format, pages) => pages >= FORMATS[format].min && pages <= FORMATS[format].max;

/** US dollars to print one copy, or null when KDP does not allow that page count. */
export function printCost(format, pages) {
  const f = FORMATS[format];
  if (!allowed(format, pages)) return null;
  if (format === 'paperback-premium' && pages <= 40) return 3.6;
  return cents(f.fixed + pages * f.perPage);
}

/** KDP pays 50% on list prices up to $9.98 and 60% from $9.99, for paperbacks and hardcovers alike. */
export const royaltyRate = (listPrice) => (listPrice >= 9.99 ? 0.6 : 0.5);

export function minimumPrice(cost) {
  if (cost == null) return null;
  const atHalf = centsUp(cost / 0.5);
  return atHalf <= 9.98 ? atHalf : Math.max(9.99, centsUp(cost / 0.6));
}

export function royalty(format, pages, listPrice) {
  const cost = printCost(format, pages);
  return cost == null || !listPrice ? null : cents(royaltyRate(listPrice) * listPrice - cost);
}
