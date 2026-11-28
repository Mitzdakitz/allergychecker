# Allergen Checker

A small web app for checking a product's ingredients list against a personal list of contact allergens. It says straight away whether the list contains any of the allergens, their other names, substances the patch test leaflets say to avoid, related substances or fragrance terms that can hide them, and shows exactly why.

Three ways to get the ingredients in:

- **Ingredients:** paste them, for example from an Amazon UK product page, or copied from a photo with iPhone Live Text.
- **Scan:** point the camera at the barcode on the pack (or type the number) to look the product up.
- **Search:** search by product name; every result shows its verdict, so it doubles as a way to find alternatives.
- **Find the ingredients elsewhere:** when a product is not in the databases or has no ingredients list, buttons open a search for it on the web, at Boots, Superdrug, Tesco and Sainsbury's, and (for household products) for the maker's ingredient datasheet. Copy the list there, come back and tap Paste and check.
- **Read text from the pack:** or the app opens the text box so the iPhone's own Live Text ("Scan Text") can read the ingredients off the pack with the camera.
- **Remember it:** a list found either way can be saved on the phone against the barcode, so scanning that product again shows the answer straight away, even offline.

Scan and Search both cover toiletries and cosmetics (Open Beauty Facts), household products such as cleaning products (Open Products Facts) and food (Open Food Facts).

It never says a product is fine. The best it will say is "No known allergens found. Not a guarantee. Always read the label."

- No accounts, no tracking, no server of its own. Pasted text is checked on the phone and never leaves it, and saved lists stay on the phone.
- Scanned barcodes and search words are sent to [Open Beauty Facts](https://world.openbeautyfacts.org) and its sister databases, Open Products Facts and Open Food Facts, to look the product up. Their data is free and open, added by volunteers, and can be missing, incomplete or out of date.
- Pasting and checking work offline once the app has been opened; scanning and searching need a connection.
- Can be added to the iPhone Home Screen.

**A checking aid, not medical advice. Always read the label.**

## Verdicts

| Verdict | Shown as | When |
|---|---|---|
| Contains your allergens | Red, cross icon | An allergen, another name for it, or a substance the leaflet says to avoid |
| Possible match: check the details | Amber, warning icon | A related substance, a fragrance term such as "Parfum" that can hide an allergen, a suspected irritant, or a word that looks like a misspelt allergen name (often a Live Text error) |
| No known allergens found | Blue, information icon | Nothing in the dictionary matched |

## Looked-up products

A looked-up product is shown with its name, photo, barcode, which database it came from and when it was last updated. Its ingredients list goes into the same text box and checker as pasted text, so every verdict is explained the same way. The app also warns when:

- there is **no ingredients list on record**: the product is then not checked at all, because an empty list is not a clean result. Copy the list from the pack with Live Text instead, or add it to the database;
- the list is **marked as incomplete**;
- the list was **last updated over three years ago**, so the formula may have changed;
- the list is **not marked as English** (cosmetic ingredient names are usually the same in every language, so this matters less than it sounds).

When a product has no list, **Read the ingredients from the pack** focuses the text box and explains how to use the iPhone's **Scan Text**: tap in the box, tap Scan Text, point the camera at the ingredients and tap Insert. Text that arrives in an empty box all at once (from Scan Text or Paste) is checked straight away; typing is not. Scan Text is Apple's on-device text recognition, which reads small print on curved packs far better than anything a web page can run itself, and nothing is downloaded or sent anywhere. A web page cannot open it directly, so the app says what to tap.

### Finding a missing list

The open databases have no list for many products, and there is no better free source an app can use: the complete UK product data that supermarkets use is commercial. So when a list is missing, the app helps her find it:

- **Find the ingredients** buttons open searches she reads herself: the web, Boots, Superdrug, Tesco and Sainsbury's (chemists are left out for food). For **household products**, a search for the maker's **ingredient datasheet**: UK law (the retained EU Detergents Regulation) requires makers of cleaning products to publish one, so it usually has the full list. A product not in the databases at all gets a web search for its barcode.
- **Read the ingredients from the pack** uses Scan Text, as above.

### Lists saved on this phone

After checking a list for a product the databases have no list for, **Remember this list on this phone** saves it against the barcode (with a name, for a product not in the databases). Scanning that barcode again shows the saved list and its verdict straight away, with no lookup and no connection needed; saved lists also come first in Search, and still show when offline. The card says when it was saved and that it was saved by her, not checked by anyone else; lists over three years old get the same "formula may have changed" warning as database lists. **Read the pack again** or a new paste offers to update it, and **Forget this saved list** removes it. About shows how many are saved and can forget them all.

Saved lists are kept in the browser's storage on the phone only: never sent anywhere, not backed up, and not shared between devices. Safari can clear a website's storage after a few weeks unused, but not for apps added to the Home Screen, so use the app from the Home Screen.

Coverage is patchy. In testing, roughly a quarter to a half of UK toiletries found by name had an ingredients list, and household products (washing-up liquid, fabric softener) almost never did. Adding missing products to Open Beauty Facts needs a free account there, and helps everyone.

## Updating the allergen list

`data/known-allergies.md` is the source of truth. `data/dictionary.json` is generated from it; never edit the JSON by hand.

1. Edit `data/known-allergies.md`. Add rows to an allergen's table (`Name | Type | Source`, where Type is `exact`, `avoid` or `related`), to the umbrella terms table, or to Suspected Irritants. Update `modified:` in the front matter: the app shows this date under About.
2. Rebuild the dictionary:
   ```bash
   node scripts/build-dictionary.mjs
   ```
   It prints the term counts, and stops with the line number if a row is malformed, has an unknown type or repeats a term.
3. Run the tests (Node 22 or later, nothing to install):
   ```bash
   npm test
   ```
4. Commit and push. The phone picks up the new list on the following launch at the latest.

If you add, rename or remove an app file (not just edit one), also add it to `FILES` in `sw.js` and change `CACHE` (for example to `allergen-checker-v2`).

## How matching works

The engine (`js/engine.js`) is plain JavaScript with no browser dependencies, tested with `node --test`.

- Text and terms are normalised the same way: lower case, accents removed, all dashes and quotes unified, ™ ® © removed, whitespace collapsed, and "C.I. 11005" read as "CI 11005".
- The whole text is searched, so names containing commas or brackets ("Heptanal, 2-(phenylmethylene)") are found. Each hit is then reported against the ingredient it appears in.
- A term only matches as a whole term: "MI" does not match inside "Amino".
- Spaces and hyphens are optional: "Ethylhexyl glycerin", "Ethylhexyl-glycerin" and "Ethylhexylglycerin" are the same.
- Terms of 10 or more characters also match with one typing error (two for 15 or more characters). These are always "possible" and say "looks similar to".
- A term ending in a bracketed alternative, such as "Myroxylon Pereirae (Balsam of Peru)", also matches each part on its own.
- Marketing text is not interpreted: "free from methylisothiazolinone" is still flagged.

## Project layout

```
index.html              Check screen
css/style.css           Styles (light and dark)
js/app.js               Screen behaviour
js/engine.js            Matching engine (pure, no DOM)
js/products.js          Product lookup, search and find-elsewhere links (pure, fetch passed in)
js/memory.js            Lists saved on this phone (pure, storage passed in)
js/scanner.js           Camera barcode scanner
vendor/zxing/           Barcode decoder (zxing-wasm, MIT licence)
data/known-allergies.md Allergen list: edit this
data/dictionary.json    Generated: do not edit
scripts/                Dictionary build script
tests/                  node --test suites
sw.js                   Offline cache
manifest.webmanifest    Home Screen app details
icons/                  App icons
```

## Phone test checklist

Run these on a real iPhone in Safari after each release. Tick each one.

**Install**
- [ ] Open the site in Safari. Tap Share, then Add to Home Screen. The icon (magnifying glass over a list) and the name "Allergens" appear.
- [ ] Open it from the Home Screen: it fills the screen with no Safari address bar, and nothing is hidden behind the notch or the home bar.

**Paste and check**
- [ ] In Amazon UK, copy an ingredients list. Open the app and tap Paste and check. Safari may show a small "Paste" bubble: tap it. The text appears and the verdict shows without tapping Check.
- [ ] Copy `Aqua, Glycerin, Methylisothiazolinone` (for example from Notes): red banner, "Contains your allergens".
- [ ] Copy `Aqua, Glycerin, Parfum`: amber banner, "Possible match", saying Parfum may hide Cinnamyl Alcohol and Amyl Cinnamal.
- [ ] Copy `Aqua, Glycerin, Cetearyl Alcohol`: blue banner, "No known allergens found" and "Not a guarantee. Always read the label."
- [ ] Dismiss the Paste bubble instead of tapping it: the text box is focused and a hint explains how to paste by hand.
- [ ] Long-press in the box, Paste, tap Check: the verdict appears.
- [ ] With a verdict showing, edit the text: the verdict disappears and asks you to tap Check. Tap Check: it updates.
- [ ] Tap Clear: the box and result are emptied.

**Live Text**
- [ ] Take or open a photo of an ingredients panel. Press and hold the text (or tap the Live Text button), Select All, Copy. Paste and check: hits are found, and any misread names show as "looks similar to".
- [ ] Do the same from the Camera, pointing at a product.

**Scan**
- [ ] Open the Scan tab. Allow camera access when asked. (In the Home Screen app, iOS may ask again each time the app is reopened.)
- [ ] Point the camera at the barcode on a toiletry (shampoo, shower gel, deodorant). Within a second or two it switches to the Ingredients tab with the product's name and photo; check the name matches the pack.
- [ ] If it has an ingredients list: the verdict shows as for pasted text. Compare the list with the pack.
- [ ] Scan a household product such as washing-up liquid: it most likely says there is no ingredients list on record, and shows no verdict.
- [ ] Scan something not in the database (an own-brand product, say): it says so and offers Live Text or adding the product.
- [ ] Type a barcode number instead and tap Look up: same result as scanning. Type a wrong digit: it says the number is not valid.
- [ ] Switch to another app and back while on the Scan tab: the camera stops and restarts.
- [ ] Refuse camera access (Settings, Safari, Camera, Deny): the Scan tab explains how to allow it and still offers typing the number.

**Read text from the pack**
- [ ] Scan a product with no ingredients list (most household products), then tap Read the ingredients from the pack. The text box is focused and the instructions appear.
- [ ] Tap in the box: Scan Text is offered (in the menu above the box, or as an icon on the keyboard). Point it at the ingredients and tap Insert: the verdict appears without tapping Check.
- [ ] Do the same from the Ingredients tab with Read text from the pack.
- [ ] Type a few words in an empty box: no verdict appears until you tap Check.

**Find elsewhere and remember**
- [ ] Scan a household product with no ingredients list (e.g. washing-up liquid). Find the ingredients shows Search the web, Maker's ingredient datasheet, Boots, Superdrug, Tesco and Sainsbury's.
- [ ] Tap each button once: each opens a search for that product (not an error page). Note any that do not, so they can be fixed.
- [ ] From the datasheet search, open the maker's datasheet, copy the ingredients, come back to the app and tap Paste and check: the product card stays, the verdict shows, and Remember this list on this phone is offered. Tap it.
- [ ] Scan the same product again: it shows "Saved on this phone on …" and the verdict straight away. Try it in Aeroplane Mode too.
- [ ] Scan something not in the databases: the card says so and offers a web search for the barcode. Paste a list, give it a name, remember it, scan again: the name and verdict show.
- [ ] Search for a saved product's name: it comes first, marked Saved on this phone. In Aeroplane Mode, it still shows.
- [ ] Forget this saved list, and in About, Forget all saved lists, both work.

**Search**
- [ ] Search for a product name, e.g. "Radox shower gel": results show with photo, kind (Toiletry, Household or Food), brand and a verdict chip; products with an ingredients list come first.
- [ ] Search for a cleaning product (e.g. "Fairy liquid") and a food (e.g. "cinnamon biscuits"): both kinds appear.
- [ ] Tap a result: it opens on the Ingredients tab with the product details and full explanation.
- [ ] Search for nonsense: it says nothing was found.

**Offline**
- [ ] Open the app once with a connection. Turn on Aeroplane Mode. Close the app fully (swipe it away), reopen it from the Home Screen: it opens and checks pasted text as normal.
- [ ] Still in Aeroplane Mode, try Search or type a barcode: it says there is no connection.

**Display and accessibility**
- [ ] Switch to Dark Mode (Settings, Display and Brightness): everything is readable, the three banner colours are still distinct.
- [ ] Turn the text size up (Settings, Display and Brightness, Text Size): nothing overlaps.
- [ ] With VoiceOver on, tap Check: the verdict is read out.
- [ ] Tapping the text box does not zoom the page.

**About**
- [ ] Open About: it lists the eight allergens, the date of the allergen list, how many lists are saved on the phone, what is sent to the product databases, and the data credits.

**Updates**
- [ ] After a new version is pushed, open the app with a connection, close it, open it again: the change is there (for a dictionary change, check the date under About).

## Development

```bash
npm test
```

To try it locally, serve the folder with any static server, for example `python3 -m http.server`, and open `http://localhost:8000/`. Service workers need `localhost` or HTTPS.
