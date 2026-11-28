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

// A fake fetch that answers each database from its own fixture; a body of
// null makes that database fail.
function routedFetch({ beauty, product, food }) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const body = /openbeautyfacts/.test(url) ? beauty : /openproductsfacts/.test(url) ? product : /search\.openfoodfacts/.test(url) ? food : undefined;
    if (body === undefined) throw new Error(`unexpected URL ${url}`);
    if (body === null) return { ok: false, status: 503, json: async () => { throw new SyntaxError('html'); } };
    return { ok: true, status: 200, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

const ALL = {
  beauty: fixture('search-head-shoulders'),
  product: fixture('search-household-fairy'),
  food: fixture('search-food-cinnamon'),
};

test('search covers toiletries, household products and food', async () => {
  const f = routedFetch(ALL);
  const { products, failed } = await searchProducts('  head   shoulders ', f);
  assert.deepEqual(failed, []);
  assert.equal(f.calls.length, 3);
  assert.ok(f.calls.some((u) => u.startsWith('https://world.openbeautyfacts.org/cgi/search.pl?search_terms=head%20shoulders&')));
  assert.ok(f.calls.some((u) => u.startsWith('https://world.openproductsfacts.org/cgi/search.pl?search_terms=head%20shoulders&')));
  assert.ok(f.calls.some((u) => u.startsWith('https://search.openfoodfacts.org/search?q=head%20shoulders&')));
  const types = new Set(products.map((p) => p.type));
  assert.deepEqual([...types].sort(), ['beauty', 'food', 'product']);
  const food = products.find((p) => p.type === 'food');
  assert.ok(!/^[a-z]{2}:/.test(food.brand), `brand prefix removed: ${food.brand}`);
  assert.match(food.pageUrl, /^https:\/\/world\.openfoodfacts\.org\/product\//);
  assert.match(products.find((p) => p.type === 'product').pageUrl, /openproductsfacts/);
});

test('search ranking: ingredients first, then UK, then each database in turn', async () => {
  const { products } = await searchProducts('x', routedFetch(ALL));
  const firstEmpty = products.findIndex((p) => !p.ingredients);
  assert.ok(firstEmpty > 0);
  assert.ok(products.slice(firstEmpty).every((p) => !p.ingredients), 'no list after an empty one');
  assert.equal(products[0].uk, true);
  assert.equal(new Set(products.map((p) => p.code)).size, products.length, 'no duplicates');
});

test('search: one database failing still shows the others, and says so', async () => {
  const { products, failed } = await searchProducts('x', routedFetch({ ...ALL, food: null }));
  assert.deepEqual(failed, ['food']);
  assert.ok(products.length > 0);
  assert.ok(products.every((p) => p.type !== 'food'));
});

test('search: every database failing is an error, not "nothing found"', async () => {
  await assert.rejects(searchProducts('x', routedFetch({ beauty: null, product: null, food: null })), (e) => e instanceof LookupError && e.kind === 'server');
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(searchProducts('x', offline), (e) => e.kind === 'offline');
});

test('search: empty query makes no request', async () => {
  const f = fakeFetch({});
  assert.deepEqual(await searchProducts('  ', f), { products: [], failed: [] });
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
