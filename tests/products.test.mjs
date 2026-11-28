import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normaliseBarcode, lookupBarcode, searchProducts, dataWarnings, toProduct, LookupError } from '../js/products.js';
import { check } from '../js/engine.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/openfacts/${name}.json`, import.meta.url), 'utf8'));
const dict = JSON.parse(readFileSync(new URL('../data/dictionary.json', import.meta.url), 'utf8'));

// A fake fetch that records the URL and returns a fixture.
function fakeFetch(body, status = 200) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

test('barcode validation: EAN-13, EAN-8 and UPC-A check digits', () => {
  assert.equal(normaliseBarcode('5000174194401'), '5000174194401');
  assert.equal(normaliseBarcode(' 5 000174 194401 '), '5000174194401', 'spaces ignored');
  assert.equal(normaliseBarcode('14100765'), '14100765', 'EAN-8');
  assert.equal(normaliseBarcode('036000291452'), '0036000291452', 'UPC-A padded to 13');
  assert.equal(normaliseBarcode('5000174194402'), null, 'wrong check digit');
  assert.equal(normaliseBarcode('12345'), null);
  assert.equal(normaliseBarcode(''), null);
});

test('barcode lookup: product with ingredients feeds the checker', async () => {
  const f = fakeFetch(fixture('product-with-ingredients'));
  const p = await lookupBarcode('14100765', f);
  assert.match(f.calls[0], /^https:\/\/world\.openbeautyfacts\.org\/api\/v2\/product\/14100765\.json\?/);
  assert.match(f.calls[0], /product_type=all/);
  assert.equal(p.name, 'head and shoulders classic');
  assert.equal(p.brand, 'Head & Shoulders');
  assert.equal(p.uk, true);
  assert.equal(p.type, 'beauty');
  assert.match(p.pageUrl, /openbeautyfacts\.org\/product\/14100765$/);
  assert.match(p.imageUrl, /^https:\/\/images\.openbeautyfacts\.org\//);
  assert.ok(p.ingredients.startsWith('aqua, sodium laureth sulfate'));
  const r = check(p.ingredients, dict);
  assert.ok(['contains', 'possible', 'none'].includes(r.verdict));
});

test('barcode lookup: household product with no ingredients', async () => {
  const p = await lookupBarcode('8001090393074', fakeFetch(fixture('product-without-ingredients')));
  assert.equal(p.name, 'Fairy Lemon');
  assert.equal(p.ingredients, '');
  assert.equal(p.type, 'product');
  assert.match(p.pageUrl, /openproductsfacts\.org/);
  assert.deepEqual(dataWarnings(p), ['No ingredients list on record for this product.']);
});

test('barcode lookup: not found (the database answers 404 with JSON)', async () => {
  assert.equal(await lookupBarcode('5410076770595', fakeFetch(fixture('product-not-found'), 404)), null);
});

test('lookup errors are explained, never treated as "nothing found"', async () => {
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(lookupBarcode('14100765', offline), (e) => e instanceof LookupError && e.kind === 'offline');
  const aborted = async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; };
  await assert.rejects(searchProducts('x', aborted), (e) => e.kind === 'timeout');
  await assert.rejects(lookupBarcode('14100765', fakeFetch({}, 503)), (e) => e.kind === 'server' && /503/.test(e.message));
  const bad = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } });
  await assert.rejects(lookupBarcode('14100765', bad), (e) => e.kind === 'server');
});

test('search: products with ingredients first, then UK, then database order', async () => {
  const f = fakeFetch(fixture('search-head-shoulders'));
  const results = await searchProducts('  head   shoulders ', f);
  assert.match(f.calls[0], /search_terms=head%20shoulders/);
  assert.equal(results.length, 24);
  const firstEmpty = results.findIndex((p) => !p.ingredients);
  assert.ok(firstEmpty > 0);
  assert.ok(results.slice(firstEmpty).every((p) => !p.ingredients), 'no list after an empty one');
  assert.equal(results[0].uk, true);
});

test('search: empty query makes no request', async () => {
  const f = fakeFetch({});
  assert.deepEqual(await searchProducts('  ', f), []);
  assert.equal(f.calls.length, 0);
});

test('data warnings: incomplete, old and non-English lists', () => {
  const now = Date.UTC(2026, 10, 28);
  const p = toProduct({ code: '1', ingredients_text: 'aqua', lang: 'fr', last_modified_t: Date.UTC(2019, 0, 1) / 1000, states_tags: ['en:ingredients-to-be-completed'] });
  const w = dataWarnings(p, now);
  assert.equal(w.length, 3);
  assert.match(w[0], /incomplete/);
  assert.match(w[1], /2019/);
  assert.match(w[2], /not marked as English/);
  assert.deepEqual(dataWarnings(toProduct({ code: '1', ingredients_text_en: 'aqua', last_modified_t: now / 1000 }), now), []);
});

test('untrusted product data is cleaned', () => {
  const p = toProduct({ code: '1', product_name: '  ', brands: 'A, B', image_front_small_url: 'javascript:alert(1)' });
  assert.equal(p.name, 'Unnamed product');
  assert.equal(p.brand, 'A');
  assert.equal(p.imageUrl, null);
});
