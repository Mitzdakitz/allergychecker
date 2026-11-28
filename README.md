# Allergen Checker

A small web app for checking a product's ingredients list against a personal list of contact allergens. Paste the ingredients (for example from an Amazon UK product page, or copied from a photo with iPhone Live Text), and it says straight away whether the list contains any of the allergens, their other names, substances the patch test leaflets say to avoid, related substances or fragrance terms that can hide them, and shows exactly why.

It never says a product is fine. The best it will say is "No known allergens found. Not a guarantee. Always read the label."

- Runs entirely on the phone: no accounts, no tracking, no server, nothing pasted leaves the device.
- Works offline once it has been opened.
- Can be added to the iPhone Home Screen.

**A checking aid, not medical advice. Always read the label.**

## Verdicts

| Verdict | Shown as | When |
|---|---|---|
| Contains your allergens | Red, cross icon | An allergen, another name for it, or a substance the leaflet says to avoid |
| Possible match: check the details | Amber, warning icon | A related substance, a fragrance term such as "Parfum" that can hide an allergen, a suspected irritant, or a word that looks like a misspelt allergen name (often a Live Text error) |
| No known allergens found | Blue, information icon | Nothing in the dictionary matched |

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

**Offline**
- [ ] Open the app once with a connection. Turn on Aeroplane Mode. Close the app fully (swipe it away), reopen it from the Home Screen: it opens and checks text as normal.

**Display and accessibility**
- [ ] Switch to Dark Mode (Settings, Display and Brightness): everything is readable, the three banner colours are still distinct.
- [ ] Turn the text size up (Settings, Display and Brightness, Text Size): nothing overlaps.
- [ ] With VoiceOver on, tap Check: the verdict is read out.
- [ ] Tapping the text box does not zoom the page.

**About**
- [ ] Open About: it lists the eight allergens and the date of the allergen list.

**Updates**
- [ ] After a new version is pushed, open the app with a connection, close it, open it again: the change is there (for a dictionary change, check the date under About).

## Development

```bash
npm test
```

To try it locally, serve the folder with any static server, for example `python3 -m http.server`, and open `http://localhost:8000/`. Service workers need `localhost` or HTTPS.
