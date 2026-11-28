import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildDictionary, countTerms, DictionaryError } from '../scripts/build-dictionary.mjs';

const fixture = readFileSync(new URL('./fixtures/sample-allergies.md', import.meta.url), 'utf8');
const realPath = new URL('../data/known-allergies.md', import.meta.url);
const hasReal = existsSync(realPath);

// Every non-placeholder data row of every table, as [sectionTitle, firstCell].
function tableRows(md) {
  const rows = [];
  let title = null;
  let headerSeen = false;
  for (const line of md.split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) { title = h[1]; headerSeen = false; continue; }
    if (!line.trim().startsWith('|')) continue;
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
  assert.equal(d.version, '2026-01-01');
  assert.deepEqual(d.allergens.map((a) => a.id), ['testamine', 'fakeone']);
  const ta = d.allergens[0];
  assert.equal(ta.name, 'Testamine (TA)');
  assert.deepEqual(ta.terms.map((t) => [t.text, t.type]), [
    ['TA', 'exact'],
    ['Testamine', 'exact'],
    ['Testamine Sulfate', 'avoid'],
    ['Testamide', 'related'],
  ]);
  assert.deepEqual(d.allergens[1].terms.map((t) => [t.text, t.type]), [
    ['Fakeone', 'exact'],
    ['Fakeone-2,5-Diol', 'avoid'],
  ]);
  assert.deepEqual(d.umbrellaTerms, [
    { text: 'Parfum', verdict: 'May hide Testamine and Fakeone', appliesTo: ['testamine', 'fakeone'], source: 'leaflet' },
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

test('rejects duplicate terms, ignoring case, spaces and hyphens', () => {
  const bad = fixture.replace('| Testamide | related |', '| testamine-sulfate | related |');
  assert.throws(() => buildDictionary(bad), /duplicate term/);
});

test('rejects malformed rows', () => {
  const bad = fixture.replace('| Testamide | related | research |', '| Testamide | related |');
  assert.throws(() => buildDictionary(bad), /expected 3 cells/);
  const empty = fixture.replace('| Testamide | related | research |', '| Testamide |  | research |');
  assert.throws(() => buildDictionary(empty), /empty cell/);
});

test('rejects an umbrella term that names no allergen', () => {
  const bad = fixture.replace('May hide Testamine and Fakeone', 'Possible');
  assert.throws(() => buildDictionary(bad), /does not name any allergen/);
});

test('rejects a missing version date', () => {
  assert.throws(() => buildDictionary(fixture.replace('Last updated: 2026-01-01', '')), /no version date/);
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
