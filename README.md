# WikiTree Community Cookbook

Each WikiTree member shares one special recipe connected to an ancestor or relative. The team reviews the recipes, and the app turns them into a print-ready 6 × 9 book, usually two pages per recipe, for Amazon KDP.

The idea is Chris Whitten's (24 November 2026). Version 0.3.2 was uploaded on 30 November 2026, with the storage script at 0.3.1. Version 0.3.3 was uploaded too (its files matched the live site on 2 December 2026). Version 0.4.0 (country flags) is live. Version 0.5.0 (progress bar toward 100 recipes, with a new storage script) was uploaded on 13 December 2026 (files and script checked against the live site). Version 0.5.1 (recipes close at 5 PM ET, with a new storage script) was uploaded on 15 December 2026 (files and script checked against the live site). Version 0.5.2 (emblem without lettering on the cover and title page, app only) was uploaded on 23 December 2026 (files checked against the live site). Version 0.5.3 (longer recipes and the code review fixes, with a new storage script): the app was uploaded and the script deployed on 24 December 2026 (files and script checked against the live site). Version 0.5.4 (a later date for changes, with a new storage script) was deployed and uploaded on 24 December 2026 (script checked against the live site). Version 0.6.0 (editors sign in with WikiTree, with a new storage script): the script was deployed on 26 December 2026 (version checked against the live site), and the app was uploaded the same day (Azure Robinson signed in with WikiTree on the live page). Version 0.7.1 (the final check, a sorted and filtered recipe list, and photo credit defaults, with a new storage script; it includes 0.6.1, 0.6.2, and 0.7.0) was deployed and uploaded on 26 December 2026 (script version checked against the live site; the app upload is as Azure Robinson reported it). Version 0.7.2 (approving a recipe clears the notes an editor has judged, app only) was released on 26 December 2026 (the live files were not checked by script).

## The three parts

| Part | File | Who uses it |
|---|---|---|
| Submit page | `app/index.html` | Members: look up a relative, type the recipe, watch the finished pages, send |
| Editors' page | `app/editor.html` | The WikiTree Team and added editors, signed in with WikiTree: review, approve, build the book and cover |
| Final check | `app/check.html` | Members, from the private link in our email: see their finished pages, and say if they are right |
| Team preview | `app/preview.html` | The editors, signed in with WikiTree: look at the approved pages as they will print, with nothing to edit |
| Proofreading | `app/proofread.html` | Volunteers on the sheet's Proofreaders tab, and the editors, signed in with WikiTree: read the approved recipes as they will print, and say what needs fixing |
| Storage | `apps-script/Code.gs` | A Google Apps Script that keeps everything in the team Drive folder `community-cookbook` |

Setup and upload steps are in `~/code/docs/community-cookbook/deploy-steps.md`.

## Files to upload to the Apps server

The whole contents of `app/` go to `apps/robinson27225/community-cookbook/`:

- `index.html`, `editor.html`, `preview.html`, `check.html`, `proofread.html`, `terms.html`
- `css/app.css`, `css/book.css`
- `img/`: `apple-touch-icon.png`, `icon-192.png`, `icon-32.png`, `wikitree-emblem.png` (the cover and the title page inside the book; `wikitree-logo.png` is now used only by the local test server)
- `vendor/qrcode.js`
- `js/`: `api.js`, `blocks.js`, `book.js`, `bookview.js`, `categories.js`, `check.js`, `checklist.js`, `config.js`, `cost.js`, `countries.js`, `flags.js`, `cover.js`, `crop.js`, `draft.js`, `editor.js`, `layout.js`, `login.js`, `people.js`, `pdfsize.js`, `photos.js`, `preview.js`, `privacy.js`, `proofread.js`, `queue.js`, `recipe.js`, `recipeform.js`, `report.js`, `submit.js`, `wikitree.js`

Nothing else is uploaded. `apps-script/Code.gs` is pasted into Google Apps Script instead.

## Login and privacy

- The header shows **Logged out** with an **Apps** button, or **Logged in as** your ID. The login cookies are shared with the Tree Apps. Logging in is encouraged, not required.
- On screen, a member sees whatever WikiTree returns to their login, including living and limited-privacy profiles when they are on the Trusted List.
- The printed book is a shared copy, so private details start hidden. The page asks WikiTree twice, with and without the login, to tell the two apart.
- **No living person except the contributor goes in the book** (Chris Whitten, 30 November 2026).

| Relative's profile | Printed by default | With the permission box ticked |
|---|---|---|
| Public, deceased | Name, dates, places, code to the profile | Not needed |
| Limited privacy, deceased | Only what a logged-out visitor sees | The details the member picks |
| Living, or nothing says they have died | Refused | Refused |

- "Died" means WikiTree flags them as not living, records a death date, or records a birth 100 or more years ago.
- Only the printable details are sent. The storage script refuses other profile types and empties their details on editor saves.
- The app can't read names in free text or faces in photos. Members tick a box, and editors check before approving.
- The storage script trusts the profile type the page sends. It can't ask WikiTree as the member.
- The progress bars are public: the storage script gives out only the number of recipes that are not excluded, and how many of them were proofread by nobody, one, two, three, and four or more people. No names or titles.
- Once recipes close, the main page shows the cover and the news. The form shows only for a logged-in member, in the browser they sent a recipe from. That is for tidiness: what protects a recipe is the private key kept in that browser, which the storage script checks.
- No email addresses are collected. Photos are redrawn in the browser, which removes location data.
- For members sending a recipe, the storage script cannot prove who is logged in. It records "logged in as", and editors check anything unusual.
- The editors' page opens for the WikiTree IDs in `EDITORS` in `Code.gs`, plus any in the `EDITORS` script property. WikiTree confirms the sign-in to the storage script, so the page can't claim to be someone else. A sign-in lasts six hours from the last request, in one browser tab.
- The editor code is a backup way in, and unlocks the team test on the submit page (`#test`). Delete the `EDITOR_CODE` script property to turn it off. Everyone who can open the Drive folder can also read the submissions.

- **Relatives** are looked up on WikiTree by the storage script too, logged out, each time a member sends a recipe or a change. It stores WikiTree's public details in place of the ones sent, and refuses a profile that is living or doesn't exist. Private details the member has permission to share can't be confirmed this way, so editors see a note.
- **Proofreaders** are the WikiTree IDs in the first column of the sheet's Proofreaders tab, one on each row. The tab is read on every request. They have their own kind of sign-in, which opens none of the editors' actions. They see approved recipes only, and only what is printed. The ID on a check is the one WikiTree confirmed.
- **Proofreading checks** are lines in the Proofreading tab. The script finds a check by its `id`, so the lines can be sorted. The recipes must stay on the sheet's first tab.
- **The final check links:** each link opens one recipe's pages without a sign-in, and can only send an answer. The key is worked out from the recipe's id and the `CHECK_SECRET` script property, which the script makes the first time an editor opens the list. It sits after the `#`, so it is not sent to the Apps server. Deleting `CHECK_SECRET` ends every link. An excluded recipe's link stops working.
- **Questions for a contributor** are in the sheet's last column, `questions`, one on each line. Only the editors and the private link show them. Replies are kept with the final check answers.
- Final check answers close on `CHECK_CLOSES` (midnight ET at the end of 18 January 2027). A script property with that name replaces the date; the wording in `app/check.html` must be changed with it.

## Page and length rules

- Each recipe starts on a left page: the story first, then the recipe. Text that fits gets one page each, with slightly smaller words or photo if needed. Text that doesn't fit carries on to more pages at full size (`blocks.js` decides where to cut, `layout.js` measures).
- A blank Notes page fills the gap when a recipe takes an odd number of pages.
- The limits are in `LIMITS`, in both `app/js/recipe.js` and `apps-script/Code.gs`. They must match, and a test checks it. The storage script refuses text over a limit and never cuts it.
- Deploy the script first when raising a limit.

## Reading a family tree

To suggest the relationship, the page reads the member's nearest ancestors, at most 100 people at a time. Going further back takes a click on "Look further back", up to 12 generations.

## Photos

Each recipe takes up to two photos, one per page.

- **Sources:** upload, a picture link (a WikiTree address containing `photo.php`, or another site that allows its pictures to be read), or the relative's profile photos. Profile photos are offered only for a relative who has died.
- **Rights:** a profile or linked photo is not necessarily free to use. The member must name an owner, editors see a "check permission" flag, and the permissions list records the address.
- **Cropping:** done in the browser. Only the cropped picture is sent. The uncropped original stays in the member's browser until sending, so after that a crop can only be tightened.
- **Place and size:** six places. Automatic size is the largest that fits, up to 60% beside the words, or wider for a middle photo or a bottom photo with the words above it.

## Country flags

- **Where:** the story page shows a round flag with the country's name under it, left of the relative's name.
- **Choice:** the submit page suggests a flag from the printable birthplace, or the death place if there is no birthplace. Only places a logged-out visitor can see are used, so a private place never gives a hint. The member can pick any country, or none.
- **Stored:** a two-letter code (such as `ie`, or `gb-sct` for Scotland) in the recipe's `ancestor.country`. The storage script checks the code and drops it for a relative who is not shown to have died.
- **Deploy order:** the old storage script silently drops the flag, so deploy `Code.gs` 0.4.0 before uploading the app.

## Settings

`app/js/config.js`: `LIVE_SCRIPT_URL` (the web app address from Google), version, edition year, book title, and help page.

Script properties in Apps Script: `OPENS` and `CLOSES` (dates, Eastern time; recipes close at midnight at the end of the `CLOSES` date, set by `CLOSING_TIME` in `Code.gs`), `EDITORS` (optional: more editors' WikiTree IDs, with commas between them), and `EDITOR_CODE` (optional backup). Members can change a recipe already sent until midnight at the end of the `CHANGES_CLOSE` date in `Code.gs` (6 January 2027). To move it, add a script property named `CHANGES_CLOSE` and change the date in `app/terms.html`.

**Changing the contributor terms:** edit `app/terms.html` (and the permission boxes in `recipe.js` if they are affected), then change `TERMS_VERSION` in `app/js/recipe.js`, `apps-script/Code.gs`, and `tools/fictional.mjs`, and `TERMS_DATE` in `recipe.js`. The version is the date, with `.2`, `.3`, and so on for a later change the same day. Upload and deploy together. Members must tick the box again, and earlier recipes show "Agreed to earlier terms" to editors.

## Making the book

1. Editors' page, **Book** tab: fill in the details (with the proofreaders to thank, who have said yes to being named), then **Build the book**. Fix anything marked too long.
2. **Save interior PDF** and **Save cover PDF**: in Chrome choose Save as PDF, margins None, background graphics on.
3. Choose each saved file under the buttons. This sets the exact page size (Chrome is a fraction of a point off) and downloads a `-kdp.pdf` copy.
4. A person uploads those to KDP and checks them in its previewer.

## Working on it

Needs Node 22 or newer. No packages to install.

- `npm run serve`: the app at http://localhost:8765/ with invented people and in-memory storage. On the editors' page, sign in as Demo-Editor-3 (the backup code is `test-editor-code`). On the proofreading page, sign in as Demo-Proofreader-4 or Demo-Proofreader-5. `MOCK_TODAY=2027-02-01 npm run serve` shows the closed state, and `MOCK_CLOSES=2026-12-30 MOCK_TODAY=2027-01-02 npm run serve` shows the week when only changes are open.
- `npm test`
- `npm run sample`: prints books of 50, 100, and 300 invented recipes to `samples/` and checks page count, page size, overflow, and fonts. Needs Chrome and an internet connection (for the Roboto font).
- `node tools/check-final.mjs`, `node tools/check-proofread.mjs`, `node tools/check-preview.mjs`, `node tools/check-submit.mjs`, and `node tools/check-closed.mjs`: go through the final check, the proofreading, the team preview, sending a recipe, and the main page after recipes close, in Chrome.
- `node tools/check-editor-print.mjs`: prints the proof, interior, and cover from the editors' page.

## Testing on the live site

Azure Robinson reported that tests passed on 27 November 2026, and that cropping works well, on version 0.2.1 with the real WikiTree login and profile photos.

On 30 November 2026 the 0.3.0 app files on the server matched the local copies, but the deployed storage script was still the earlier one, so sending failed. Later that day the live site showed 0.3.1 and the deployed script reported 0.3.1. Azure Robinson then uploaded 0.3.2 and reported that it was tested.

Not confirmed yet:

- Saving the interior and cover PDFs through Chrome's print window.
- KDP's previewer, and a printed proof.
- Safari, Firefox, and a real phone.

## Known limits

- A paperback cover only. For a hardcover, use KDP's cover calculator template.
- One interior layout, with an inside margin that suits books up to 700 pages (about 330 recipes). Standard color stops at 600 pages and hardcover at 550.
- Roboto covers Latin, Greek, and Cyrillic letters. Other alphabets fall back to a computer font; check those pages.
- The editors' page loads every photo when building, so a large book takes several minutes.

## License

MIT. See `LICENSE`. The recipes, stories, and photos members send are not part of this repository or covered by its license.

## Credits

- Idea: Chris Whitten.
- Chapter suggestions adapted from Recipe Roots. Login follows the WikiTree Tree Apps (`LoginManager`) and Name Cloud.
- Country flags: [circle-flags](https://github.com/HatScripts/circle-flags) by HatScripts, MIT licence. Rebuild `app/js/flags.js` with `node tools/build-flags.mjs <the package's flags folder>`.
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT licence.
- Roboto, served by Fontsource through jsDelivr. Bootstrap 5.3.
- Built by Azure Robinson (Robinson-27225) with Claude Code.
