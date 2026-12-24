// Country names, the flag for a place, and a flag picture. No page and no network: safe to test on its own.
import { FLAGS } from './flags.js';

const NATIONS = { 'gb-eng': 'England', 'gb-sct': 'Scotland', 'gb-wls': 'Wales', 'gb-nir': 'Northern Ireland' };
const regions = typeof Intl?.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** Other ways a place name is written on WikiTree profiles. */
const ALIASES = {
  usa: 'us', 'u s a': 'us', 'united states of america': 'us', uk: 'gb', 'u k': 'gb', 'great britain': 'gb',
  russia: 'ru', 'czech republic': 'cz', turkey: 'tr', holland: 'nl', 'the netherlands': 'nl',
  'south korea': 'kr', 'north korea': 'kp', 'republic of ireland': 'ie', 'ivory coast': 'ci',
  deutschland: 'de', osterreich: 'at', schweiz: 'ch', suisse: 'ch', nederland: 'nl', danmark: 'dk', norge: 'no', sverige: 'se', polska: 'pl', italia: 'it', espana: 'es',
  burma: 'mm', swaziland: 'sz', macedonia: 'mk', 'hong kong': 'hk', 'bosnia': 'ba', 'cape verde': 'cv',
};

/** Codes that are no longer countries, or are a second code for one, and the flag to use instead. */
const REPLACED = { an: 'cw', fx: 'fr', su: 'ru', uk: 'gb', yu: 'rs' };
/** The code in use today, or "" when we have no such flag. */
export function currentFlag(code) {
  const now = typeof code === 'string' && Object.hasOwn(REPLACED, code) ? REPLACED[code] : code;
  return typeof now === 'string' && Object.hasOwn(FLAGS, now) ? now : '';
}
export const isFlagCode = (code) => Boolean(currentFlag(code));

/** "United States", "England", "Czechia": the name that goes under a flag. */
export function countryName(given) {
  const code = currentFlag(given);
  if (!code) return '';
  if (NATIONS[code]) return NATIONS[code];
  try { return regions?.of(code.toUpperCase()) ?? code.toUpperCase(); } catch { return code.toUpperCase(); }
}

/** Every flag we have, by name: [{ code, name }]. */
export const countryList = () => Object.keys(FLAGS)
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

const normal = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();

let byName = null;
function names() {
  if (byName) return byName;
  byName = new Map();
  for (const code of Object.keys(FLAGS)) byName.set(normal(countryName(code)), code);
  for (const [name, code] of Object.entries(ALIASES)) byName.set(name, code);
  return byName;
}

/**
 * The flag code a place points to, from its last part (the country): "Town, County, England, United Kingdom" gives "gb-eng",
 * "Boston, Suffolk, Massachusetts, United States" gives "us". Returns "" when the last part is not a country we know:
 * "Scotland, Windham, Connecticut" is a town, and "Georgia" on its own may be the state or the country.
 */
export function countryFromPlace(place) {
  const parts = String(place ?? '').split(',').map(normal).filter(Boolean);
  const known = names();
  const last = parts.at(-1);
  if (!last || last === 'georgia') return '';
  const code = known.get(last) ?? '';
  const before = known.get(parts.at(-2)); // the nation, when the last part is the United Kingdom
  return code === 'gb' && NATIONS[before] ? before : code;
}

/** A picture address for an <img>: each flag is its own small image, so nothing in it can clash with another. */
export const flagUri = (code) => (isFlagCode(code) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(FLAGS[currentFlag(code)])}` : '');
