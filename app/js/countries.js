// Country names, the flag for a place, and a flag picture. No page and no network: safe to test on its own.
import { FLAGS } from './flags.js';

const NATIONS = { 'gb-eng': 'England', 'gb-sct': 'Scotland', 'gb-wls': 'Wales', 'gb-nir': 'Northern Ireland' };
const regions = typeof Intl?.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** Other ways a place name is written on WikiTree profiles. */
const ALIASES = {
  usa: 'us', 'u s a': 'us', 'united states of america': 'us', uk: 'gb', 'u k': 'gb', 'great britain': 'gb',
  russia: 'ru', 'czech republic': 'cz', turkey: 'tr', holland: 'nl', 'the netherlands': 'nl',
  'south korea': 'kr', 'north korea': 'kp', 'republic of ireland': 'ie', 'ivory coast': 'ci',
  burma: 'mm', swaziland: 'sz', macedonia: 'mk', 'hong kong': 'hk', 'bosnia': 'ba', 'cape verde': 'cv',
};

export const isFlagCode = (code) => typeof code === 'string' && Object.hasOwn(FLAGS, code);

/** "United States", "England", "Czechia": the name that goes under a flag. */
export function countryName(code) {
  if (!isFlagCode(code)) return '';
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
 * The flag code a place points to, from its last words: "Town, County, England, United Kingdom" gives "gb-eng",
 * "Boston, Suffolk, Massachusetts, United States" gives "us". Returns "" when no part of it names a country.
 */
export function countryFromPlace(place) {
  const parts = String(place ?? '').split(',').map(normal).filter(Boolean);
  const known = names();
  const found = parts.map((part) => known.get(part)).filter(Boolean);
  return found.find((code) => NATIONS[code]) ?? found.at(-1) ?? '';
}

/** A picture address for an <img>: each flag is its own small image, so nothing in it can clash with another. */
export const flagUri = (code) => (isFlagCode(code) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(FLAGS[code])}` : '');
