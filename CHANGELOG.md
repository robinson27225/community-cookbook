# Changelog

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
