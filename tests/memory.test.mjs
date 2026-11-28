import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemory } from '../js/memory.js';
import { findElsewhereLinks, toProduct, dataWarnings } from '../js/products.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    raw: m,
  };
}

const fairy = toProduct({ code: '8001090393074', product_name: 'Fairy Lemon', brands: 'Fairy', product_type: 'product', image_front_small_url: 'https://images.openproductsfacts.org/x.jpg' });

test('memory: save, get, forget', () => {
  const mem = createMemory(fakeStorage());
  assert.equal(mem.get(fairy.code), null);
  assert.ok(mem.save(fairy, '  Aqua,\n Methylisothiazolinone  ', Date.UTC(2026, 10, 28)));
  const p = mem.get(fairy.code);
  assert.equal(p.name, 'Fairy Lemon');
  assert.equal(p.brand, 'Fairy');
  assert.equal(p.type, 'product');
  assert.equal(p.ingredients, 'Aqua, Methylisothiazolinone');
  assert.equal(p.saved, true);
  assert.equal(p.updated, Date.UTC(2026, 10, 28));
  assert.ok(mem.forget(fairy.code));
  assert.equal(mem.get(fairy.code), null);
});

test('memory: an unknown barcode is saved without a made-up name', () => {
  const mem = createMemory(fakeStorage());
  assert.ok(mem.save({ code: '5410076770595', name: 'Barcode 5410076770595' }, 'Aqua, Parfum'));
  const p = mem.get('5410076770595');
  assert.equal(p.name, 'Barcode 5410076770595');
  assert.ok(mem.save({ code: '5410076770595', name: 'Own-brand shower gel' }, 'Aqua, Parfum'));
  assert.equal(mem.get('5410076770595').name, 'Own-brand shower gel');
});

test('memory: nothing saved for an empty list or no barcode', () => {
  const mem = createMemory(fakeStorage());
  assert.equal(mem.save(fairy, '   '), false);
  assert.equal(mem.save({ name: 'x' }, 'Aqua'), false);
  assert.deepEqual(mem.all(), []);
});

test('memory: all is newest first, search matches every word', () => {
  const mem = createMemory(fakeStorage());
  mem.save(fairy, 'Aqua', 1);
  mem.save({ code: '1', name: 'Radox Feel Good', brand: 'Radox' }, 'Aqua', 2);
  assert.deepEqual(mem.all().map((p) => p.code), ['1', fairy.code]);
  assert.deepEqual(mem.search('fairy lemon').map((p) => p.code), [fairy.code]);
  assert.deepEqual(mem.search('RADOX good').map((p) => p.code), ['1']);
  assert.deepEqual(mem.search('fairy radox'), []);
  assert.deepEqual(mem.search(''), []);
  assert.ok(mem.clear());
  assert.deepEqual(mem.all(), []);
});

test('memory: storage that is unavailable or corrupt never throws', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  const mem = createMemory(broken);
  assert.equal(mem.get('1'), null);
  assert.equal(mem.save(fairy, 'Aqua'), false);
  assert.deepEqual(mem.all(), []);
  assert.equal(mem.clear(), false);
  const s = fakeStorage();
  s.setItem('allergen-checker.saved.v1', '{not json');
  assert.deepEqual(createMemory(s).all(), []);
  assert.deepEqual(createMemory(null).all(), []);
});

test('saved lists get the same age warning as database lists', () => {
  const mem = createMemory(fakeStorage());
  mem.save(fairy, 'Aqua', Date.UTC(2021, 0, 1));
  const w = dataWarnings(mem.get(fairy.code), Date.UTC(2026, 10, 28));
  assert.equal(w.length, 1);
  assert.match(w[0], /2021/);
});

test('find elsewhere: household products get the maker datasheet search', () => {
  const links = findElsewhereLinks(fairy);
  const labels = links.map((l) => l.label);
  assert.deepEqual(labels, ['Search the web', "Maker's ingredient datasheet", 'Boots', 'Superdrug', 'Tesco', "Sainsbury's"]);
  assert.equal(links[1].url, 'https://www.google.com/search?q=Fairy%20Lemon%20ingredient%20datasheet');
  assert.ok(links.every((l) => l.url.startsWith('https://')));
});

test('find elsewhere: brand added when not in the name; food skips chemists', () => {
  const p = toProduct({ code: '1', product_name: 'Classic Clean', brands: 'Head & Shoulders' });
  assert.equal(findElsewhereLinks(p)[0].url, 'https://www.google.com/search?q=Head%20%26%20Shoulders%20Classic%20Clean%20ingredients');
  assert.equal(findElsewhereLinks(p).find((l) => l.label === 'Boots').url, 'https://www.boots.com/sitesearch?searchTerm=Head%20%26%20Shoulders%20Classic%20Clean');
  const food = toProduct({ code: '2', product_name: 'Cinnamon Swirl', brands: 'Tesco' }, 'food');
  assert.deepEqual(findElsewhereLinks(food).map((l) => l.label), ['Search the web', 'Tesco', "Sainsbury's"]);
});

test('find elsewhere: an unnamed product searches by barcode', () => {
  assert.deepEqual(findElsewhereLinks({ code: '5410076770595', name: 'Barcode 5410076770595' }), [
    { label: 'Search the web for this barcode', url: 'https://www.google.com/search?q=5410076770595%20ingredients' },
  ]);
});
