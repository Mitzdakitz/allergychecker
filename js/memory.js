// Ingredients lists she has saved on this phone, by barcode: products the
// databases do not have a list for, read off the pack or found elsewhere.
// Kept in the browser's local storage only; never sent anywhere.
// No DOM access; the storage object is passed in so this runs in Node tests.

const KEY = 'allergen-checker.saved.v1';

function clean(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

export function createMemory(storage) {
  const read = () => {
    try {
      const data = JSON.parse(storage?.getItem(KEY) ?? '{}');
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  };
  const write = (data) => {
    try {
      storage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  };

  // A saved entry in the same shape as a looked-up product.
  const toProduct = (e) => ({
    code: e.code,
    name: e.name || `Barcode ${e.code}`,
    brand: e.brand || '',
    imageUrl: e.imageUrl || null,
    ingredients: e.ingredients,
    ingredientsLanguage: 'en',
    updated: e.savedAt,
    incomplete: false,
    uk: false,
    type: e.type || 'beauty',
    pageUrl: e.pageUrl || null,
    saved: true,
    savedAt: e.savedAt,
  });

  return {
    get(code) {
      const e = read()[code];
      return e?.ingredients ? toProduct(e) : null;
    },

    // Save (or replace) the list for a product. Returns false if the phone
    // would not store it (private browsing, storage turned off or full).
    save(product, ingredients, now = Date.now()) {
      const text = clean(ingredients);
      if (!product?.code || !text) return false;
      const data = read();
      data[product.code] = {
        code: product.code,
        // "Barcode 123…" is only a stand-in for an unnamed product.
        name: /^Barcode \d+$/.test(clean(product.name)) ? '' : clean(product.name),
        brand: clean(product.brand),
        imageUrl: product.imageUrl || null,
        type: product.type || 'beauty',
        pageUrl: product.pageUrl || null,
        ingredients: text,
        savedAt: now,
      };
      return write(data);
    },

    forget(code) {
      const data = read();
      delete data[code];
      return write(data);
    },

    clear() {
      try {
        storage.removeItem(KEY);
        return true;
      } catch {
        return false;
      }
    },

    // Newest first.
    all() {
      return Object.values(read())
        .filter((e) => e?.code && e.ingredients)
        .sort((a, b) => b.savedAt - a.savedAt)
        .map(toProduct);
    },

    // Saved products whose name, brand or barcode contains every word.
    search(query) {
      const words = clean(query).toLowerCase().split(' ').filter(Boolean);
      if (!words.length) return [];
      return this.all().filter((p) => {
        const hay = `${p.brand} ${p.name} ${p.code}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    },
  };
}
