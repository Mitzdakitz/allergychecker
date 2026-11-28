import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, normalise, editDistance } from '../js/engine.js';

const dict = JSON.parse(readFileSync(new URL('../data/dictionary.json', import.meta.url), 'utf8'));
const run = (text) => check(text, dict);

// Find a hit by matched term (case-insensitive).
function hit(result, term) {
  return result.hits.find((h) => h.matchedTerm.toLowerCase() === term.toLowerCase());
}

function assertHit(result, term, expected) {
  const h = hit(result, term);
  assert.ok(h, `expected a hit for "${term}", got: ${result.hits.map((x) => `${x.matchedTerm} (${x.type})`).join(', ') || 'none'}`);
  for (const [k, v] of Object.entries(expected)) assert.equal(h[k], v, `hit "${term}" field ${k}`);
  return h;
}

// Section 9 test cases.

test('1: preservative mix', () => {
  const r = run('Aqua, Sodium Laureth Sulfate, Cocamidopropyl Betaine, Parfum, Methylchloroisothiazolinone, Methylisothiazolinone');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Methylisothiazolinone', { type: 'exact', verdict: 'contains', allergenId: 'methylisothiazolinone' });
  assertHit(r, 'Methylchloroisothiazolinone', { type: 'avoid', verdict: 'contains', allergenId: 'methylisothiazolinone' });
  assertHit(r, 'Parfum', { type: 'umbrella', verdict: 'possible' });
});

test('2: Ethylhexylglycerin', () => {
  const r = run('Aqua, Glycerin, Caprylic/Capric Triglyceride, Phenoxyethanol, Ethylhexylglycerin');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Ethylhexylglycerin', { type: 'exact', allergenName: 'Ethylhexylglycerin', ingredient: 'Ethylhexylglycerin' });
});

test('3: PPD avoid terms in capitals', () => {
  const r = run('AQUA, CETEARYL ALCOHOL, TOLUENE-2,5-DIAMINE SULFATE, M-AMINOPHENOL, AMMONIA');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Toluene-2,5-Diamine Sulfate', { type: 'avoid', allergenId: 'paraphenylenediamine', ingredient: 'TOLUENE-2,5-DIAMINE SULFATE' });
  assertHit(r, 'm-Aminophenol', { type: 'avoid', allergenId: 'paraphenylenediamine', ingredient: 'M-AMINOPHENOL' });
  assert.equal(r.hits.length, 2, 'no separate hit for the shorter Toluene-2,5-Diamine');
});

test('4: Parfum only is possible', () => {
  const r = run('Aqua, Glycerin, Parfum, Linalool, Limonene');
  assert.equal(r.verdict, 'possible');
  const h = assertHit(r, 'Parfum', { type: 'umbrella' });
  assert.match(h.reason, /may hide/i);
  assert.match(h.reason, /cinnamyl alcohol/i);
  assert.match(h.reason, /amyl cinnamal/i);
});

test('5: Amyl cinnamal exact alongside fragrance', () => {
  const r = run('Alcohol Denat., Parfum (Fragrance), Amyl Cinnamal, Citral');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Amyl cinnamal', { type: 'exact', allergenId: 'amyl-cinnamal' });
  assert.equal(r.hits[0].verdict, 'contains', 'contains hits come first');
  assert.equal(r.hits.filter((h) => h.type === 'umbrella').length, 1, 'one umbrella hit for "Parfum (Fragrance)"');
});

test('6: dose after the name', () => {
  const r = run('Each lozenge contains: Benzocaine 10 mg');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Benzocaine', { allergenId: 'caine-mix', type: 'exact' });
});

test('7: nothing found', () => {
  const r = run('Aqua, Glycerin, Cetearyl Alcohol, Sodium Benzoate, Potassium Sorbate');
  assert.equal(r.verdict, 'none');
  assert.deepEqual(r.hits, []);
});

test('8: short code MI does not match inside words', () => {
  const r = run('Amino Acids, Aminomethyl Propanol, Panthenol');
  assert.equal(r.verdict, 'none');
  assert.deepEqual(r.hits, []);
});

test('9: name containing a comma', () => {
  const r = run('Alcohol, Heptanal, 2-(phenylmethylene), Water');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Heptanal, 2-(phenylmethylene)', { allergenId: 'amyl-cinnamal', ingredient: 'Heptanal, 2-(phenylmethylene)' });
});

test('10: Heptanal alone does not match', () => {
  const r = run('Alcohol, Heptanal, Water');
  assert.equal(r.verdict, 'none');
});

test('11: Live Text error is a fuzzy possible match', () => {
  const r = run('Aqua, Methylisothiazolinon, Glycerin');
  assert.equal(r.verdict, 'possible');
  const h = assertHit(r, 'Methylisothiazolinone', { type: 'fuzzy', verdict: 'possible', ingredient: 'Methylisothiazolinon' });
  assert.match(h.reason, /looks similar to "Methylisothiazolinone"/i);
});

test('12: line breaks and split words', () => {
  const r = run('AQUA\nGLYCERIN\nETHYLHEXYL GLYCERIN\nPARFUM');
  assert.equal(r.verdict, 'contains');
  assert.ok(r.hits.some((h) => h.allergenId === 'ethylhexylglycerin' && h.verdict === 'contains'));
});

test('13: colour index with dots', () => {
  const r = run('Colour: C.I. 11005');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'CI 11005', { allergenId: 'disperse-orange-3' });
});

test('14: empty text', () => {
  assert.deepEqual(run(''), { verdict: 'empty', hits: [] });
  assert.equal(run('  \n ').verdict, 'empty');
  assert.equal(run('a, b').verdict, 'empty');
  assert.equal(run('12, 3%').verdict, 'empty');
  assert.equal(run('CI 11005').verdict, 'contains', 'a short text that matches is still reported');
});

test('15: related term', () => {
  const r = run('Aqua, Cinnamal, Glycerin');
  assert.equal(r.verdict, 'possible');
  assertHit(r, 'Cinnamal', { type: 'related', allergenId: 'cinnamyl-alcohol' });
});

test('16: marketing text is not interpreted', () => {
  const r = run('Free from parabens and methylisothiazolinone');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'Methylisothiazolinone', { type: 'exact' });
});

test('17: short avoid code', () => {
  const r = run('Ingredients: Aqua, PTD, Resorcinol');
  assert.equal(r.verdict, 'contains');
  assertHit(r, 'PTD', { type: 'avoid', allergenId: 'paraphenylenediamine' });
});

test('18: related isothiazolinone', () => {
  const r = run('Water, Octylisothiazolinone, Surfactants');
  assert.equal(r.verdict, 'possible');
  assertHit(r, 'Octylisothiazolinone', { type: 'related' });
});

test('19: fuzzy Ethylhexylglycerin', () => {
  const r = run('Aqua, Glycerin, Ethylhexylglycerln');
  assert.equal(r.verdict, 'possible');
  assertHit(r, 'Ethylhexylglycerin', { type: 'fuzzy', allergenId: 'ethylhexylglycerin' });
});

test('20: every dictionary term is reachable', () => {
  const lines = [
    ...dict.allergens.flatMap((a) => a.terms.map((t) => ({ text: t.text, id: a.id }))),
    ...dict.umbrellaTerms.map((u) => ({ text: u.text, id: 'umbrella' })),
    ...dict.suspects.map((s) => ({ text: s.text, id: 'suspect' })),
  ];
  const r = run(lines.map((l) => l.text).join('\n'));
  assert.equal(r.verdict, 'contains');
  for (const l of lines) {
    const alone = run(l.text);
    assert.ok(
      alone.hits.some((h) => (h.allergenId ?? h.type) === l.id && h.type !== 'fuzzy'),
      `term "${l.text}" on its own gives no direct hit for ${l.id}`,
    );
    assert.ok(r.hits.some((h) => h.ingredient === l.text), `term "${l.text}" gives no hit in the full list`);
  }
});

// Further rules.

test('whole-term boundaries', () => {
  assert.equal(run('PTDS, Aqua').verdict, 'none');
  assert.equal(run('Mica, Dimethicone, Lamina').verdict, 'none');
  assert.equal(run('Colour: CI 110055').verdict, 'none');
  // Not a whole-term match, but one edit away, so a fuzzy "possible".
  const near = run('Disperse Orange 30');
  assert.equal(near.verdict, 'possible');
  assert.equal(near.hits[0].type, 'fuzzy');
});

test('hyphen and space tolerance', () => {
  for (const t of ['Ethylhexyl glycerin', 'Ethylhexyl-glycerin', 'Ethyl hexyl glycerin', 'ethylhexylglycerin']) {
    assert.equal(run(t).verdict, 'contains', t);
  }
  assert.equal(run('Methylisothia-\nzolinone').verdict, 'contains', 'word broken across a line');
});

test('one hit per ingredient and allergen, longest term', () => {
  const r = run('Disperse Orange 3');
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].matchedTerm, 'Disperse Orange 3');
});

test('exact beats fuzzy and stricter beats longer in the same ingredient', () => {
  const r = run('N-Phenyl-p-Phenylenediamine');
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].verdict, 'contains');
  assert.equal(r.hits[0].matchedTerm, 'p-Phenylenediamine');
  const e = run('Methylisothiazolinone');
  assert.equal(e.hits.length, 1);
  assert.equal(e.hits[0].type, 'exact');
});

test('trailing bracketed alias matches either part', () => {
  for (const t of ['Myroxylon Pereirae Resin', 'Balsam of Peru', 'Myroxylon Pereirae (Balsam of Peru)']) {
    const r = run(t);
    assert.equal(r.verdict, 'possible', t);
    assert.equal(r.hits[0].matchedTerm, 'Myroxylon Pereirae (Balsam of Peru)');
  }
});

test('ordering: contains first, then by position', () => {
  const r = run('Cinnamal, Parfum, Benzocaine, PTD');
  assert.deepEqual(r.hits.map((h) => h.matchedTerm), ['Benzocaine', 'PTD', 'Cinnamal', 'Parfum']);
});

test('ingredients inside brackets, after slashes and bullets', () => {
  const r = run('• Aqua\n• Parfum (Linalool, Benzocaine)\nWater / Kathon');
  assert.ok(hit(r, 'Benzocaine'));
  assertHit(r, 'Kathon', { ingredient: 'Kathon' });
});

test('percentages and doses are ignored', () => {
  assertHit(run('Parfum (0.5%), Benzocaine 10 mg/g'), 'Benzocaine', { verdict: 'contains' });
  assert.equal(run('Methylisothiazolinone 0.01%').verdict, 'contains');
});

test('suspects give possible', () => {
  const d = { ...dict, suspects: [{ text: 'Sodium Lauryl Sulfate', notes: 'stings' }] };
  const r = check('Aqua, Sodium Lauryl Sulfate', d);
  assert.equal(r.verdict, 'possible');
  assert.equal(r.hits[0].type, 'suspect');
  assert.match(r.hits[0].reason, /suspected irritant/);
});

test('normalisation of dashes, quotes, accents and symbols', () => {
  assert.equal(normalise('Toluene–2,5—Diamine'), 'toluene-2,5-diamine');
  assert.equal(normalise('4‑Amino‑4′‑nitroazobenzene'), "4-amino-4'-nitroazobenzene");
  assert.equal(normalise('“Parfum”® ™'), '"parfum"');
  assert.equal(normalise('Crème  \t Brûlée'), 'creme brulee');
  assert.equal(normalise('C.I. 11005, CI11005, C I 11005, c. i. 11005'), 'ci 11005, ci 11005, ci 11005, ci 11005');
  assert.equal(normalise('Magic I 5'), 'magic i 5');
  assert.equal(run('4‑Amino‑4’‑nitroazobenzene').verdict, 'contains');
  assert.equal(run('TOLUENE–2,5‐DIAMINE').verdict, 'contains');
  assert.equal(run('Methylisothiazolinone™').verdict, 'contains');
});

test('edit distance', () => {
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('abcd', 'abdc'), 1, 'a transposition counts once');
  assert.equal(editDistance('same', 'same'), 0);
});

test('fuzzy limits', () => {
  // 9-character term: no fuzzy matching.
  assert.equal(run('Dibucain').verdict, 'none');
  // 10 to 14 characters: one edit allowed.
  assert.equal(run('Benzocalne').verdict, 'possible');
  assert.equal(run('Benxocalne').verdict, 'none');
  // 15 or more: two edits allowed.
  assert.equal(run('Methylisothiazolin').verdict, 'none');
  assert.equal(run('Methylisothiazoline').verdict, 'possible');
});

test('result never uses the word "safe"', () => {
  const texts = ['', 'Aqua', 'Aqua, Parfum', 'Benzocaine', 'Methylisothiazolinon', 'Cinnamal'];
  for (const t of texts) assert.doesNotMatch(JSON.stringify(run(t)), /safe/i);
});
