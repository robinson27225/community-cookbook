// The permissions list: whose words and photos are in the book, and what each person agreed to.
import { creditName, CONSENTS } from './recipe.js';

/** Quoted, and never starting with a character a spreadsheet would treat as a formula. */
export function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function permissionsCsv(rows) {
  const head = ['Recipe', 'Status', 'Contributor ID', 'Credit', 'Logged in as', 'Relative printed', 'Relative ID printed', 'Profile type', 'Extra permission ticked', 'All permission boxes ticked', 'Terms version', 'Agreed on', 'Photo credits'];
  const body = rows.map(({ status, submission: s }) => [
    s.recipe.title, status, s.contributor.wtId, creditName(s.contributor), s.contributor.loggedInAs,
    s.ancestor.name || s.ancestor.relationship, s.ancestor.wtId, s.ancestor.profileType,
    s.ancestor.permission ? 'yes' : 'no',
    Object.keys(CONSENTS).every((k) => s.consents[k]) ? 'yes' : 'no',
    s.termsVersion || 'none', String(s.agreedAt || '').slice(0, 10),
    s.photos.map((p) => `${p.slot}: ${p.credit || 'not given'}${p.sourceUrl ? ` (from ${p.sourceUrl})` : ''}`).join('; '),
  ]);
  return [head, ...body].map((line) => line.map(csvCell).join(',')).join('\r\n');
}
