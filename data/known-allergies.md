---
created: 2026-11-27
modified: 2026-11-27
status: verified against patch test leaflets (2026-11-27), except rows sourced Claude
tags:
  - project/allergy-tracker
  - data
---
## Known Allergies

**Single source of truth** for her allergens and their names (D-18). The app's dictionary is generated from the tables in this note, so edit here.

Source column: **leaflet** = from her patch test information leaflets (photos in `attachments/`, verified); **Claude** = added by Claude from general knowledge (unverified).

### Summary

| # | Allergen | What it is | Main places to watch |
|---|---|---|---|
| 1 | Paraphenylenediamine (PPD) | Permanent hair dye | Hair dye, lash/brow tint, black henna, leather and clothing dyes |
| 2 | Disperse Orange 3 | Textile dye | Clothing (out of scope for the app) |
| 3 | Ethylhexylglycerin | Preservative booster, deodorising agent | Skin care, deodorants, "paraben-free" products |
| 4 | Methylisothiazolinone (MI) | Preservative | Cosmetics, wet wipes, washing-up liquid, fabric softener, paint |
| 5 | Methyldibromoglutaronitrile (MDBGN) | Preservative | Household products, non-EU cosmetics |
| 6 | Cinnamyl alcohol | Fragrance ingredient | Perfumed products, deodorants |
| 7 | Amyl cinnamal | Fragrance ingredient | Perfumed lotions, shampoos, soaps, detergents |
| 8 | Caine mix | Local anaesthetics | Numbing creams, throat lozenges, haemorrhoid treatments |

### Match Types

| Type | Meaning | Verdict if found |
|---|---|---|
| `exact` | Another name for the allergen | **Contains** |
| `avoid` | A different substance the leaflet says to avoid | **Contains** (labelled "leaflet says avoid") |
| `related` | A different substance that may cross-react; not on the leaflet | **Possible match** |
| `umbrella` | A label term that can hide the allergen (e.g. "Parfum") | **Possible match** |

Matching notes: short codes (MI, MIT, MCI, PPD, PTD, MDBGN) match only as whole words. Some names contain commas or brackets (e.g. "Heptanal, 2-(phenylmethylene)", "1,4-Diaminobenzene"), so match against the whole text, not only comma-split pieces.

---

### 1. Paraphenylenediamine (PPD)
Leaflet: BSCA patient information leaflet. ![[IMG_9730.jpeg|300]]

- **What it is:** a permanent hair dye, used in salons and home colouring; also eyelash and eyebrow tints.
- **Also found in:** some semi-permanent hair dyes, temporary black henna tattoos, fur, leather and clothing dyes, rubber and plastics manufacturing, epoxy resin hardeners, photographic developing fluids, photocopying dyes and printing inks.
- **Leaflet advice:** related dyes (marked `avoid` below) should usually be avoided too. Found in both dark and light dyes, in higher concentration in dark ones. Hairdressers' patch tests are not reliable. Dyes claiming to be "PPD-free" may still not be OK. Usually fine: pure henna, henna and indigo dyes, bismuth citrate dyes.

| Name | Type | Source |
|---|---|---|
| Paraphenylenediamine | exact | leaflet |
| PPD | exact | leaflet |
| p-Phenylenediamine | exact | Claude |
| para-Phenylenediamine | exact | Claude |
| p-Phenylenediamine HCl | exact | Claude |
| p-Phenylenediamine Sulfate | exact | Claude |
| 1,4-Diaminobenzene | exact | Claude |
| 1,4-Benzenediamine | exact | Claude |
| CI 76060 | exact | Claude |
| Toluene-2,5-Diamine Sulfate | avoid | leaflet |
| Toluene-2,5-Diamine | avoid | leaflet |
| 4-Toluenediamine | avoid | leaflet |
| PTD | avoid | leaflet |
| 2-Nitro-p-Phenylenediamine | avoid | leaflet |
| 2-Nitro-4-Phenylenediamine | avoid | leaflet |
| m-Aminophenol | avoid | leaflet |
| p-Aminophenol | avoid | leaflet |
| p-Methylaminophenol Sulfate | avoid | leaflet |
| Methoxymethyl-p-Phenylenediamine | avoid | leaflet |
| Methoxymethylparaphenylenediamine | avoid | leaflet |
| Black henna | related | Claude |
| N-Phenyl-p-Phenylenediamine | related | Claude |

### 2. Disperse Orange 3
Leaflet: Chemotechnique D-032. ![[IMG_9731.jpeg|300]]

- **What it is:** a textile dye used to colour natural and synthetic fabrics.
- **Found in:** clothing materials such as acetates, nylon, silk, wool and cotton.
- **App note:** clothing is out of scope (D-05) because it has no ingredient list; names kept because they cost nothing.

| Name | Type | Source |
|---|---|---|
| Disperse Orange 3 | exact | leaflet |
| 4-[(4-Nitrophenyl)azo]benzenamine | exact | leaflet |
| 4-Amino-4'-nitroazobenzene | exact | leaflet |
| CI 11005 | exact | leaflet |
| Orange 3 | exact | leaflet |

### 3. Ethylhexylglycerin
Leaflet: Chemotechnique E-027. ![[IMG_9732.jpeg|300]]

- **What it is:** a skin care ingredient and deodorising agent; also a surfactant and preservative enhancer, often used as a substitute for parabens.
- **Watch for:** skin creams, deodorants, "paraben-free" products, eczema treatments.

| Name | Type | Source |
|---|---|---|
| Ethylhexylglycerin | exact | leaflet |
| Ethylhexyl glycerin | exact | leaflet |
| Sensiva CS 50 | exact | leaflet |
| Sensiva SC 50 | exact | Claude (likely the correct trade name; keep both) |
| Octoxyglycerin | exact | Claude |
| 3-(2-Ethylhexyloxy)propane-1,2-diol | exact | Claude |

### 4. Methylisothiazolinone (MI)
Leaflet: BSCA 2015. ![[IMG_9733.jpeg|300]]

- **What it is:** a preservative. **Avoid all products containing it.**
- **Cosmetics:** soap, moist toilet paper and wet wipes, shampoos and conditioners, hair products, skin creams and lotions, bubble bath and shower gel, mouthwash, sunscreen.
- **Household:** detergents and washing-up liquid, fabric softener, ironing water, glues, polishes, watercolours and household paints (paint fumes can cause problems, and MI may not be labelled on the tin).
- **Industrial:** car polish and windscreen products, glues and adhesives, cutting oils and coolants.
- **Leaflet advice:** also avoid methylchloroisothiazolinone; may also have problems with octylisothiazolinone in household products.

| Name | Type | Source |
|---|---|---|
| Methylisothiazolinone | exact | leaflet |
| Kathon | exact | leaflet |
| Euxyl K 100 | exact | leaflet |
| Grotan K | exact | leaflet |
| MI | exact | Claude |
| MIT | exact | Claude |
| 2-Methyl-4-isothiazolin-3-one | exact | Claude |
| 2-Methyl-3(2H)-isothiazolone | exact | Claude |
| Neolone 950 | exact | Claude |
| Methylchloroisothiazolinone | avoid | leaflet |
| MCI | avoid | Claude |
| Octylisothiazolinone | related | leaflet ("might also have problems") |
| Benzisothiazolinone | related | Claude |

### 5. Methyldibromoglutaronitrile (MDBGN)
Leaflet: BSCA 2016. ![[IMG_9734.jpeg|300]]

- **What it is:** a preservative. **Avoid all products containing it.** Banned by the EU in leave-on cosmetics in 2005 and rinse-off products in 2007.
- **Found in:** cosmetics and shampoos from outside the EU; household detergents and washing-up liquid, fabric softeners, glues (including on jar labels), polishes; industrial glues, cutting oils, wood preservatives, car care products, latex paints; veterinary products such as pet shampoos.

| Name | Type | Source |
|---|---|---|
| Methyldibromoglutaronitrile | exact | leaflet |
| Methyldibromo Glutaronitrile | exact | Claude (INCI spacing) |
| Dibromodicyanobutane | exact | leaflet |
| Euxyl K 400 | exact | leaflet |
| Tektamer 38 | exact | leaflet |
| MDBGN | exact | Claude |
| 1,2-Dibromo-2,4-dicyanobutane | exact | Claude |

### 6. Cinnamyl Alcohol
Leaflet: Chemotechnique C-013. ![[IMG_9735.jpeg|300]]

- **What it is:** a fragrance chemical in perfumed cosmetics and deodorants. Perfume notes that use it include cinnamon, daffodil, hyacinth and jasmine.
- **Handwritten on the leaflet:** "parfum, fragrance, aroma" (see Umbrella Terms).

| Name | Type | Source |
|---|---|---|
| Cinnamyl alcohol | exact | leaflet |
| Cinnamic alcohol | exact | leaflet |
| 3-Phenyl-2-propen-1-ol | exact | leaflet |
| Gamma-Phenylallyl alcohol | exact | leaflet |
| Phenyl-2-propenol | exact | leaflet |
| Phenylallyl alcohol | exact | leaflet |
| Styrone | exact | leaflet |
| Styrylcarbinol | exact | leaflet |
| Cinnamal | related | Claude |
| Myroxylon Pereirae (Balsam of Peru) | related | Claude |

### 7. Amyl Cinnamal
Leaflet: Chemotechnique A-014. ![[IMG_9736.jpeg|300]]

- **What it is:** a raw material in perfumes and fragrances (tuberose, peach, cherry, honeysuckle notes).
- **Found in:** lotions, cosmetics, shampoos, soaps, detergents, fabric softeners and hair products.

| Name | Type | Source |
|---|---|---|
| Amyl cinnamal | exact | leaflet |
| 2-Benzylidene heptanal | exact | leaflet |
| Alpha-Amyl-beta-phenylacrolein | exact | leaflet |
| 2-Pentyl-3-phenylpropenoic acid | exact | leaflet |
| Flomine | exact | leaflet |
| A-Amyl-cinnamaldehyde | exact | leaflet |
| Heptanal, 2-(phenylmethylene) | exact | leaflet (one name; "Heptanal" alone must not match) |
| Amylcinnamic aldehyde | exact | leaflet |
| Jasminaldehyde | exact | leaflet |
| Alpha-Amyl cinnamaldehyde | exact | leaflet |
| Pentylcinnamaldehyde | exact | leaflet |
| Amylcinnamaldehyde | exact | Claude |
| Amylcinnamyl alcohol | related | Claude |

### 8. Caine Mix
Leaflet: local anaesthetic sheet. ![[IMG_9729.jpeg|300]]

- **What it is:** a patch test mix of three local anaesthetics: **benzocaine, amethocaine (tetracaine) and cinchocaine (dibucaine)**. She may be allergic to one or more.
- **Leaflet advice:** avoid skin numbing creams. Check the label before buying, being prescribed or using such products; if in doubt ask the pharmacist or doctor.
- **Watch for:** numbing creams and gels, sore throat lozenges and sprays, haemorrhoid ointments and suppositories, insect bite and sunburn treatments. (The leaflet lists brand names; we removed them from matching as they date quickly.)

| Name | Type | Source |
|---|---|---|
| Benzocaine | exact | leaflet |
| Amethocaine | exact | leaflet |
| Tetracaine | exact | leaflet |
| Cinchocaine | exact | leaflet |
| Dibucaine | exact | leaflet |
| Ethyl aminobenzoate | exact | Claude (chemical name for benzocaine) |

---

### Umbrella Terms (Fragrance)
Apply to Cinnamyl Alcohol and Amyl Cinnamal.

| Term | Verdict | Source |
|---|---|---|
| Parfum | Possible match | leaflet (handwritten) |
| Fragrance | Possible match | leaflet (handwritten) |
| Aroma | Possible match | leaflet (handwritten) |
| Perfume | Possible match | Claude |
| Flavour | Possible match | Claude |
| Flavor | Possible match | Claude |

### Suspected Irritants
Flagged as **Possible match: suspected irritant**. Promoted to a numbered section only after a patch test or her judgement (D-07).

| Name | Notes |
|---|---|
| *none yet* | |

### Corrections Made from the Original List

- "Ethylhexylalycerin" was a typo for **Ethylhexylglycerin** (confirmed by leaflet).
- "(aroma)" against MDBGN removed: the leaflet says it is a preservative.
- "(Azo dyes)" against PPD and "(Aza dyes)" against Disperse Orange 3 removed: neither leaflet mentions azo dyes as a group. Disperse Orange 3 is itself an azo dye; worth asking her whether a doctor said to avoid azo dyes in general (I-01).
