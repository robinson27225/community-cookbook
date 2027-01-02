// Settings for the cookbook app.
// After deploying apps-script/Code.gs, paste its web app address into LIVE_SCRIPT_URL.
export const VERSION = '0.8.8';
export const APP_ID = 'wikitreecookbook';
export const EDITION = 2027;
export const PROOFREAD_ENDS = '2027-01-14'; // the last day the main page asks for proofreaders
export const BOOK_TITLE = 'WikiTree Community Cookbook';
export const HELP_URL = 'https://www.wikitree.com/wiki/Space:Community_Cookbook';

const LIVE_API_URL = 'https://api.wikitree.com/api.php';
const LIVE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwP2Km8J4qJ8tAq07wuvENI51R8ZV4-IZU1sMhkzaWVB_sj4iMxHCJuScyxhYtVqBhl/exec';

// On your own computer (npm run serve) the app talks to stand-ins, never to WikiTree or Google.
const local = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
export const API_URL = local ? '/mock/wikitree' : LIVE_API_URL;
export const SCRIPT_URL = local ? '/mock/backend' : LIVE_SCRIPT_URL;
// Profile photos are served here; WikiTree lets pages on apps.wikitree.com read them.
export const PHOTO_BASE = local ? '' : 'https://www.wikitree.com';
