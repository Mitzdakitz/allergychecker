import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildDictionary, countTerms, DictionaryError } from '../scripts/build-dictionary.mjs';

const fixture = readFileSync(new URL('./fixtures/sample-allergies.md', import.meta.url), 'utf8');
const realPath = new URL('../data/known-allergies.md', import.meta.url);
const hasReal = existsSync(realPath);

// Every non-placeholder data row of every dictionary table (numbered allergen
// sections, umbrella terms, suspected irritants), as [sectionTitle, firstCell].
const DICTIONARY_SECTION = /^(\d+\.\s|umbrella terms|suspected irritants)/i;
function tableRows(md) {
  const rows = [];
  let title = null;
  let headerSeen = false;
  for (const line of md.split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) { title = h[1]; headerSeen = false; continue; }
    if (!line.trim().startsWith('|') || !DICTIONARY_SECTION.test(title ?? '')) continue;
    if (!headerSeen) { headerSeen = true; continue; }
    if (/^\|?\s*:?-{3,}/.test(line.trim())) continue;
    const first = line.trim().replace(/^\|/, '').split('|')[0].trim();
    if (/^[*_][^*_].*[*_]$/.test(first)) continue;
    rows.push([title, first.replace(/\*\*/g, '').replace(/`/g, '')]);
  }
  return rows;
}

function allTexts(dict) {
  return [
    ...dict.allergens.flatMap((a) => a.terms.map((t) => t.text)),
    ...dict.umbrellaTerms.map((u) => u.text),
    ...dict.suspects.map((s) => s.text),
  ];
}

test('fixture: parses allergens, terms, umbrella terms and suspects', () => {
  const d = buildDictionary(fixture);
  assert.equal(d.version, '2026-01-02');
  assert.deepEqual(d.allergens.map((a) => a.id), ['testamine', 'fakeone', 'nofragrance']);
  const ta = d.allergens[0];
  assert.equal(ta.name, 'Testamine (TA)');
  assert.deepEqual(ta.terms.map((t) => [t.text, t.type]), [
    ['TA', 'exact'],
    ['Testamine', 'exact'],
    ['Testamine Sulfate', 'avoid'],
    ['Testamine sulfate (TS)', 'avoid'],
    ['Testamide', 'related'],
  ]);
  assert.deepEqual(d.allergens[1].terms.map((t) => [t.text, t.type]), [
    ['Fakeone', 'exact'],
    ['Fakeone-2,5-Diol', 'avoid'],
    ['Fake one', 'exact'],
  ]);
  assert.deepEqual(d.umbrellaTerms, [
    { text: 'Parfum', verdict: 'Possible match', appliesTo: ['testamine', 'fakeone'], source: 'leaflet' },
    { text: 'Odour', verdict: 'Possible match, also Nofragrance', appliesTo: ['testamine', 'fakeone', 'nofragrance'], source: 'Claude' },
  ]);
  assert.deepEqual(d.suspects, [{ text: 'Irritol', notes: 'Reacted once' }]);
});

test('fixture: every table row appears exactly once and placeholders are ignored', () => {
  const d = buildDictionary(fixture);
  const texts = allTexts(d);
  for (const [, cell] of tableRows(fixture)) {
    assert.equal(texts.filter((t) => t === cell).length, 1, `row "${cell}" should appear once`);
  }
  assert.ok(!texts.some((t) => /none yet/i.test(t)));
});

test('rejects an unknown type, naming the row and the allowed types', () => {
  const bad = fixture.replace('| Testamide | related |', '| Testamide | exat |');
  assert.throws(() => buildDictionary(bad), (err) => {
    assert.ok(err instanceof DictionaryError);
    assert.match(err.message, /Line \d+/);
    assert.match(err.message, /Testamide/);
    assert.match(err.message, /exat/);
    assert.match(err.message, /exact, avoid, related/);
    return true;
  });
});

test('rejects duplicate terms, ignoring case and repeated spaces', () => {
  const bad = fixture.replace('| Testamide | related |', '| testamine  SULFATE | related |');
  assert.throws(() => buildDictionary(bad), /duplicate term/);
  const across = fixture.replace('| Nofragrance | exact |', '| Testamide | exact |');
  assert.throws(() => buildDictionary(across), /duplicate term "Testamide"/);
});

test('spelling variants (space or hyphen) are separate rows, not duplicates', () => {
  const d = buildDictionary(fixture.replace('| Testamide | related |', '| Testamine-Sulfate | related |'));
  assert.ok(d.allergens[0].terms.some((t) => t.text === 'Testamine-Sulfate'));
});

test('rejects malformed rows', () => {
  const bad = fixture.replace('| Testamide | related | research |', '| Testamide | related |');
  assert.throws(() => buildDictionary(bad), /expected 3 cells/);
  const empty = fixture.replace('| Testamide | related | research |', '| Testamide |  | research |');
  assert.throws(() => buildDictionary(empty), /empty cell/);
});

test('rejects an umbrella term that applies to no allergen', () => {
  const bad = fixture.replace('Apply to Testamine and Fakeone.', 'Fragrance words.');
  assert.throws(() => buildDictionary(bad), /"Parfum" applies to no allergen/);
});

test('rejects a missing version date', () => {
  assert.throws(() => buildDictionary(fixture.replace('modified: 2026-01-02', '')), /no version date/);
});

test('rejects a numbered allergen section with no table', () => {
  const bad = fixture.replace(/### 3\. Nofragrance[\s\S]*?\| Nofragrance \| exact \| leaflet \|\n/, '### 3. Nofragrance\nNo table.\n');
  assert.throws(() => buildDictionary(bad), /"Nofragrance" has no table/);
});

test('real data: 8 allergens, every row exactly once, JSON up to date', { skip: !hasReal && 'data/known-allergies.md not added yet' }, () => {
  const md = readFileSync(realPath, 'utf8');
  const d = buildDictionary(md);
  assert.equal(d.allergens.length, 8);
  const texts = allTexts(d);
  for (const [title, cell] of tableRows(md)) {
    assert.equal(texts.filter((t) => t === cell).length, 1, `row "${cell}" under "${title}" should appear once`);
  }
  const committed = JSON.parse(readFileSync(new URL('../data/dictionary.json', import.meta.url), 'utf8'));
  assert.deepEqual(committed, d, 'data/dictionary.json is stale: run npm run build:dict');
  assert.ok(countTerms(d) > 8);
});
