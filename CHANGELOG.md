# Changelog

## 0.8.8 (1 January 2027)

App and storage script. Deploy `Code.gs` 0.8.8 before uploading the app. Azure Robinson asked for these changes.

- A bar shows how many recipes were not read yet, and how many were read once, twice, three times, and four or more times. It is on the proofreading page, the editors' page, and the main page. It counts people, so the same person reading a recipe again is still one.
- Now that recipes have closed, the main page shows the front cover, the news that submissions are closed, and the proofreading bar in place of the count toward 100.
- The main page links to the G2G post for anyone who would like to help proofread, until 14 January 2027.
- Members who sent a recipe can still change it until the changes close. They log in with the Apps button, in the browser they sent it from. The form is hidden from everyone else, and comes back by itself when recipes open again.
- The storage script's public status now also gives out the five proofreading numbers, and nothing else new.

## 0.8.7 (1 January 2027)

App and storage script. Deploy `Code.gs` 0.8.7 before uploading the app. Both changes came from a code review.

- On the final check, a member can fill every line of the checklist and the box below it, and it all sends. Before, more than 2,000 characters together was refused.
- When a member sends a recipe or a change, the storage script now looks up the relative on WikiTree itself. It refuses a profile that doesn't exist or is listed as living, and it prints WikiTree's public details, not the ones the page sent.
- Private details are still the member's own, with the extra permission ticked. If WikiTree doesn't publicly show that the relative has died, editors see a note to check.

## 0.8.6 (1 January 2027)

App and storage script. Deploy `Code.gs` 0.8.6 before uploading the app.

- On the proofreading page, every line of "What to check" has a tick box and a place to ask the member a question. Azure Robinson asked for this.
- Those questions go straight onto the member's final check, without the proofreader's name. Editors see them in "Questions for the contributor", where they can reword or remove them first.
- The final check page has the same: a tick box on every line, and a place to write what to fix.
- Ticks and questions are kept through a reload, like the notes. Ticking is for the proofreader's own use, and isn't saved.
- An editor's save keeps a question that came in while the recipe was open.

## 0.8.5 (1 January 2027)

App and storage script. Deploy `Code.gs` 0.8.5 before uploading the app.

- Editors can ask a contributor questions. They show on the final check page, each with a box for the answer, and "Looks good" waits until they are answered. "Ask the contributor" copies a proofreader's note into the questions.
- The Final check column says "Answers to read" until an editor empties the questions. They are kept in a new last column of the sheet, `questions`.
- The proofreading list links to the relative's WikiTree profile.
- The final check and proofreading pages now ask if the recipe is in the right chapter. The list names the recipe's chapter and the ones to choose from. Azure Robinson asked for this.
- On the editors' page, "Reload list" says when it finished and how many recipes are new or changed, and if the recipe you have open was changed.
- The heading, the buttons, the counts, and the sort choices stay in view while you scroll the list. While you edit a recipe, the heading stays above the status and Save. On a phone they scroll away as before.

## 0.8.4 (31 December 2026)

App and storage script. Deploy `Code.gs` 0.8.4 before uploading the app.

- A team preview page (`preview.html`): the WikiTree Team signs in and sees the approved pages as they will print, with a list to jump to a recipe. It can't change anything. The Book tab links to it.
- Every chapter ends with two facing Notes pages. A recipe of three or five pages still gets one Notes page after it, now with the recipe's name, such as "Notes: Sambar".
- Contents and index lists that spill onto a new page by only a few lines now use slightly smaller type to fit on the page before.
- A long WikiTree ID under a QR code now stays on one line.
- The app ID sent to the WikiTree API is now all lowercase: `wikitreecookbook`.

## 0.8.3 (29 December 2026)

App and storage script. Deploy `Code.gs` 0.8.3 before uploading the app.

- Answers to the final check now close at midnight ET at the end of 18 January 2027, like the other dates.

## 0.8.2 (29 December 2026)

App and storage script. Deploy `Code.gs` 0.8.2 before uploading the app.

- New recipes and members' changes now close at midnight ET at the end of the closing date (30 December 2026 and 6 January 2027), not at 5 PM ET. Chris Whitten asked for this.
- Answers to the final check still close at 5 PM ET on 18 January 2027.

## 0.8.1 (28 December 2026)

App and storage script. Deploy `Code.gs` 0.8.1 before uploading the app: the older script would not keep the list of names.

- A Thank You page for the proofreaders, near the end of the book. On the Book tab, type the names as people want them printed, one on each line.
- Building the book says who proofread a recipe but is not on that list.

## 0.8.0 (28 December 2026)

App and storage script. Deploy `Code.gs` 0.8.0 before uploading the app.

- A proofreading page, `proofread.html`. Volunteers sign in with WikiTree, read the approved recipes as they will print, choose "Looks good" or "Needs fixing", and leave notes.
- Several people can check each recipe. The recipes with the fewest readers come first, and each person sees what others said only after their own check.
- The list of proofreaders is the first column of a new "Proofreaders" tab in the sheet. Adding or removing someone works straight away. Proofreaders see only what is printed and can't change a recipe. They have no access to the editors' page.
- Every check is a line in a new "Proofreading" tab. The script makes both tabs the first time an editor opens the recipe list.
- The editors' list has a Proofreading column to sort and filter, and each recipe shows its checks and notes, with a button to mark notes as done.
- ⅓, ⅔, ⅛, and similar fractions print in Roboto, like ½ and ¼.

## 0.7.2 (26 December 2026)

App only. The storage script stays at 0.7.1.

- On the editors' page, approving a recipe clears the notes in its Check column that are an editor's call to make: low-resolution, missing, or linked photo, repeat ancestor, who was logged in, and private details with permission ticked.
- Notes about a living relative, limited privacy, permission boxes, terms, and recipes past the first 100 still show on an approved recipe.
- If the member changes the recipe after that, or its status is set back, all its notes return.

## 0.7.1 (26 December 2026)

App and storage script. Deploy `Code.gs` 0.7.1 before uploading the app.

- On the editors' page, the status and Save sit together in a bar that stays in view while a recipe is edited, with the recipe's title and Close.
- A "Top" button in the corner goes back to the top of the page.
- The recipe list sorts by up to three columns: "Sort by", "then by", and "then by", each in either direction. The headings show 1, 2, and 3.
- In the directions, a line that starts with "Note:" prints as a note without a number, and the steps around it keep counting.
- An uploaded photo's credit starts as "Family photo collection". Buttons under every photo fill in that or "Used with permission". A photo from a link still starts empty, so its owner is named on purpose.
- A correction from the final check stays on the list as "Needs fixing" even when a status change came between a member's answers.
- "Copy final check link" is right as soon as a recipe is excluded or brought back.
- A member credited by first name whose name is blank sees their WikiTree ID on the final check page, as the book prints it.

## 0.7.0 (26 December 2026)

App and storage script. Deploy `Code.gs` 0.7.0 before uploading the app.

- The final check: before the book is printed, each member gets a private link to their finished pages, in any browser and without a sign-in. They choose "Looks good" or say what needs fixing.
- An answer never changes a recipe, and approval never waits for one. Answers are kept in a new last column of the sheet, `finalCheck`.
- The editors' list has a Final check column to sort and filter: No answer, Looks good, or Needs fixing, and if the recipe was edited since. Everything the member sent shows with the recipe.
- "Download final check links" saves every link in one private file. "Copy final check link" copies one.
- Answers close on 18 January 2027 at 5 PM ET. The pages can still be opened after that.

## 0.6.2 (26 December 2026)

App only. The storage script stays at 0.6.0.

- The editors' page shows how each member chose to be credited (name and WikiTree ID, ID only, or first name only), and an editor can change it if the member asks.

## 0.6.1 (26 December 2026)

App only. The storage script stays at 0.6.0.

- On the editors' page, click a column heading to sort the recipe list. Click again to reverse it, and a third time to go back to the order the recipes arrived.
- Each column has its own filter: type to find a recipe, contributor, or relative (names or WikiTree IDs), or choose a chapter, a status, or something to check. Filters work together.
- A new Updated column shows when each recipe last changed.
- The sort and filters stay in place through a reload. "Clear sort and filters" removes them.

## 0.6.0 (26 December 2026)

App and storage script. `Code.gs` moves to 0.6.0. The app and the script both went live on 26 December 2026, and Azure Robinson signed in with WikiTree on the live site.

- The editors' page opens with a WikiTree sign-in instead of a shared code. The WikiTree Team can use it. It follows the sign-in in the Marathon Kit and the Challenge Kit.
- WikiTree itself confirms who signed in, and the storage script checks the WikiTree ID against its list on every request. Taking someone off the list works straight away.
- More editors can be added by WikiTree ID in a script property named `EDITORS`, without a new deployment.
- If a sign-in ends while a recipe has unsaved changes, the changes stay on the page. The editor signs in again in a new tab, then saves.
- The editor code still works as a backup, under "Use the editor code instead". Deleting the `EDITOR_CODE` script property turns it off.
- The page shows who is signed in, with a Sign out button.

## 0.5.4 (24 December 2026)

App and storage script. `Code.gs` moves to 0.5.4.

- Members can change a recipe they have already sent until 6 January 2027 at 5 PM ET. New recipes still close on 30 December 2026 at 5 PM ET.
- The submit page gives both dates. After new recipes close, "Load it to make changes" keeps working until the later date.
- The contributor terms give the later date for changes. Nothing else in them changed, so their version stays the same and members don't need to agree again.

## 0.5.3 (24 December 2026)

App and storage script. `Code.gs` moves to 0.5.3. The app and the script both went live on 24 December 2026.

Longer recipes

- A long recipe or story now carries on to more pages, at a readable size, instead of being marked too long. Most recipes still take two pages. Each recipe still starts on a left page.
- Room for more words: a story up to 4,000 characters, and directions up to 6,000 characters in up to 100 lines. One step can be as long as it needs to be.
- The storage script no longer cuts long text short. It keeps everything, or says what is too long. Before, a step over 600 characters or a photo credit over 60 lost its end without a message.

Sending and changing a recipe

- If the connection drops while sending, sending again finds the same recipe instead of refusing or adding a second one.
- A member's change can no longer replace an editor's work without anyone knowing. The page asks the member to load the recipe again, and editors see "Changed by the member since your last save".
- One browser can keep the recipes of several members. A form left by one member is set aside when another logs in.
- The page asks for "Look up" when the relative's ID was changed but not looked up.

Relatives

- Relationships are read a few generations at a time, never more than 100 people without a click. "Look further back" reads more.
- WikiTree IDs that start with an apostrophe are accepted.
- Someone known only by a birth decade counts as possibly living until the whole decade is 100 years ago.
- For a limited-privacy profile, only photos anyone can see are offered, unless the member ticks the permission box.
- The index uses a surname only when it stands as a whole word in the printed name.

Flags and chapters

- A flag is suggested only when the last part of the place is a country, so "Scotland, Connecticut" no longer suggests Scotland.
- Each country is listed once. Flags of former countries were removed.
- Better chapter suggestions for titles with jam, butter, tea, cider, or jambalaya.

Editors' page

- Status and notes count as unsaved changes, and opening another recipe waits for a save to finish.
- A damaged row in the sheet is named at the top of the page and no longer stops the list.
- New: a box for the surname used in the index.
- Changing tabs while the book is being built no longer spoils the page sizes.
- Setting the exact size of a cover PDF now works for every page count. Before, some counts gave an error.

Other

- The code is shared under the MIT License.
- Footer links are darker, so they are easier to read.

## 0.5.2 (23 December 2026)

App only. The storage script stays at 0.5.1.

- The book cover and the title page inside use the WikiTree emblem without the word "WikiTree" under it, since the title already says it. The new picture is also large enough to print sharply. On the cover it sits on a white circle, so the green hill shows against the green background.

## 0.5.1 (15 December 2026)

App and storage script. `Code.gs` moves to 0.5.1.

- Recipes close at 5 PM ET on the closing date, matching the G2G post and the help page. Before, they closed at the end of that day.
- The submit page says "at 5 PM ET".

## 0.5.0 (13 December 2026)

App and storage script. `Code.gs` moves to 0.5.0.

- New: a progress bar on the submit page showing how many recipes are in, out of 100.
- Every recipe counts except those the editors have marked excluded.
- The storage script's public status now includes that number, and nothing else about the recipes.
- With an older storage script the bar simply stays hidden.

## 0.4.0 (5 December 2026)

App and storage script, deployed together (script first). `Code.gs` moves to 0.4.0.

- New: a country flag beside the relative's name on the story page, with the country's name under it. Requested by a member.
- The submit page has a "Flag to print beside their name" choice. It suggests one from the printable birthplace (or death place) and the member can change it or choose no flag.
- England, Scotland, Wales, and Northern Ireland have their own flags. Other places are matched by country name, so "Santa Fe, New Mexico, United States" gives the United States, not Mexico.
- Editors can change the flag on the editors' page.
- The storage script keeps the flag choice (a two-letter code, checked) and drops it for any relative who can't be in the book.
- The flags are round country flags from circle-flags by HatScripts (MIT license), built into one file, `js/flags.js`, by `tools/build-flags.mjs`. The book's rights page credits them.
- Recipes sent before this have no flag. Editors or members can add one.

## 0.3.4 (2 December 2026)

App only. `Code.gs` is unchanged and stays at 0.3.1.

- Tick boxes are easier to see when empty: larger, with a bold dark outline. They fill dark green when ticked.
- Each permission box sits in a gold panel until it is ticked, then turns green.

## 0.3.3 (Uploaded 30 November 2026)

App only. `Code.gs` is unchanged and stays at 0.3.1.

- Fixed: the relationship was left blank when the member's family tree was larger than WikiTree sends at once. The app now reads five generations first, then the whole tree page by page.
- Adoptive and birth parents, and the ancestors on both lines, get a suggested relationship. The word is the plain one ("mother"), which the member can change.

## 0.3.2 (Uploaded 30 November 2026)

App only. `Code.gs` is unchanged and stays at 0.3.1.

- When a linked or profile photo has no owner, the message says which photo, and its “Owner or collection” box is outlined in red until it is filled in.

## 0.3.1 (30 November 2026)

- The contributor terms are now Chris Whitten's revision of 30 November, recorded as version 2026-11-30.2.
- The permission boxes, photo guidance, story guidance, and the book's rights page match the new terms.
- Ticks saved under the earlier terms are cleared, so members give them again.

## 0.3.0 (App uploaded 30 November 2026)

Changes Chris Whitten asked for on 30 November.

- The relative must be someone WikiTree shows has died. Living relatives, and profiles with nothing saying they have died, are refused on the submit page and by the storage script. Editors can't approve them, and the book leaves them out.
- No living person except the contributor may be named or pictured: a new permission box, new guidance beside the story, source, and photo credit, and a reminder to editors.
- New contributor terms page and a box to agree to it. The storage script records the terms version and the date, and the permissions list shows both.
- The first edition is planned for 100 recipes. Later ones are accepted and flagged on the editors' page.
- The cost table shows the at-cost list price. An empty price means at cost.

## 0.2.3 (Uploaded 27 November 2026)

- The ancestors index lists each relative's WikiTree ID, as the contributors index does.

## 0.2.2 (Uploaded 27 November 2026, with 0.2.3)

- Fixed: the lines on Notes pages printed with a gap in the middle.
- The ancestors index shows a later surname in brackets, as in "Ihda, Krishanna Dora (Jones)".

## 0.2.1 (Uploaded 27 November 2026)

- Fixed: choosing a profile photo or pasting a picture link could say the site does not let the page read it, when the browser already had a copy of that picture.

## 0.2.0 (Uploaded 27 November 2026)

- Renamed to WikiTree Community Cookbook, in the app and the book. The cover keeps the WikiTree logo.
- Photos can come from your computer, a picture link, or the photos on the relative's WikiTree profile.
- Crop a photo, choose one of six places on the page, and let it fit the space automatically or set its width. Words wrap around side photos.
- Pasted bullets are tidied away, and lines in capitals become small headings.
- The storage script keeps each photo's place, size, and source address (deploy the new `Code.gs`).

## 0.1.1 (Not uploaded separately; included in 0.2.0)

- New app icon, supplied by Azure Robinson, in the browser tab, the page headers, and phone home screens.

## 0.1.0 (Uploaded 27 November 2026)

First version.

- Submit page with the WikiTree Apps login, relative lookup, suggested relationship, privacy rules for living and limited-privacy profiles, photos, permission boxes, draft saving, revision until closing, and a live preview of both pages.
- Google Apps Script storage: open and close dates, one recipe per member, numbered copies that are never overwritten, and editor code.
- Editors' page: review queue with checks, editing, proof printing, message drafts, book and paperback cover, KDP cost table, permissions list, and exact PDF page sizes.
