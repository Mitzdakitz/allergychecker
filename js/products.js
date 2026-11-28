// Product lookup from the Open Facts databases (Open Beauty Facts, Open
// Products Facts, Open Food Facts): free, open, crowd-sourced data.
// No DOM access; the fetch function is passed in so this runs in Node tests.

const BEAUTY = 'https://world.openbeautyfacts.org';
const SITES = {
  beauty: BEAUTY,
  product: 'https://world.openproductsfacts.org',
  food: 'https://world.openfoodfacts.org',
};
// Open Food Facts' own name search is closed to apps; food is searched
// through its separate search service instead.
const FOOD_SEARCH = 'https://search.openfoodfacts.org/search';

export const KINDS = { beauty: 'Toiletry', product: 'Household', food: 'Food' };
export const SOURCE_NAMES = { beauty: 'Open Beauty Facts', product: 'Open Products Facts', food: 'Open Food Facts' };
const FIELDS = [
  'code', 'product_name', 'product_name_en', 'brands', 'ingredients_text', 'ingredients_text_en',
  'lang', 'image_front_small_url', 'last_modified_t', 'states_tags', 'countries_tags', 'product_type',
].join(',');
const APP = 'app_name=AllergenChecker';
const TIMEOUT_MS = 20000;
const OLD_AFTER_YEARS = 3;

export class LookupError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'offline' | 'timeout' | 'server'
  }
}

// Digits only, with a valid GTIN check digit, as the 13-digit (or 8-digit)
// code the databases use. Returns null if it is not a valid barcode.
export function normaliseBarcode(input) {
  const digits = String(input ?? '').replace(/\D/g, '');
  if (![8, 12, 13].includes(digits.length)) return null;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const fromRight = body.length - i;
    sum += Number(body[i]) * (fromRight % 2 === 1 ? 3 : 1);
  }
  if ((10 - (sum % 10)) % 10 !== Number(digits.at(-1))) return null;
  return digits.length === 12 ? `0${digits}` : digits;
}

function cleanText(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

// Brands come as "A, B" or as ["xx:A", "B"].
function firstBrand(brands) {
  const first = Array.isArray(brands) ? brands[0] : cleanText(brands).split(',')[0];
  return cleanText(first).replace(/^[a-z]{2}:/, '');
}

export function toProduct(raw, defaultType = 'beauty') {
  const english = cleanText(raw.ingredients_text_en);
  const any = cleanText(raw.ingredients_text);
  const ingredients = english || any;
  const type = SITES[raw.product_type] ? raw.product_type : defaultType;
  const code = String(raw.code ?? '');
  return {
    code,
    name: cleanText(raw.product_name_en) || cleanText(raw.product_name) || 'Unnamed product',
    brand: firstBrand(raw.brands),
    imageUrl: /^https:\/\//.test(raw.image_front_small_url ?? '') ? raw.image_front_small_url : null,
    ingredients,
    ingredientsLanguage: english ? 'en' : (raw.lang || null),
    updated: raw.last_modified_t ? raw.last_modified_t * 1000 : null,
    incomplete: (raw.states_tags ?? []).includes('en:ingredients-to-be-completed'),
    uk: (raw.countries_tags ?? []).includes('en:united-kingdom'),
    type,
    pageUrl: `${SITES[type]}/product/${encodeURIComponent(code)}`,
  };
}

// Reasons to treat a product's ingredients list with care.
export function dataWarnings(product, now = Date.now()) {
  const warnings = [];
  if (!product.ingredients) return ['No ingredients list on record for this product.'];
  if (product.incomplete) warnings.push('This list is marked as incomplete.');
  if (product.updated && now - product.updated > OLD_AFTER_YEARS * 365.25 * 864e5) {
    warnings.push(`Last updated ${new Date(product.updated).getFullYear()}: the formula may have changed since.`);
  }
  if (product.ingredientsLanguage && product.ingredientsLanguage !== 'en') {
    warnings.push('The list is not marked as English. Cosmetic ingredient names are usually the same in every language, but some may be missed.');
  }
  return warnings;
}

async function getJson(fetchFn, url) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  let response;
  try {
    response = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
  } catch (err) {
    if (err?.name === 'AbortError') throw new LookupError('timeout', 'The product database took too long to answer. Try again.');
    throw new LookupError('offline', 'Could not reach the product database. Check the connection and try again.');
  } finally {
    if (timer) clearTimeout(timer);
  }
  // A product that is not found comes back as 404 with a JSON body.
  if (!response.ok && response.status !== 404) {
    throw new LookupError('server', `The product database is not answering properly (error ${response.status}). Try again later.`);
  }
  try {
    return await response.json();
  } catch {
    throw new LookupError('server', 'The product database sent an unreadable answer. Try again later.');
  }
}

// Look a barcode up in all three databases at once: Open Beauty Facts
// redirects to the right one. Returns a product, or null if not found.
export async function lookupBarcode(barcode, fetchFn = fetch) {
  const url = `${BEAUTY}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}&product_type=all&${APP}`;
  const json = await getJson(fetchFn, url);
  if (json?.status !== 1 || !json.product) return null;
  return toProduct({ code: barcode, ...json.product });
}

const SEARCHES = [
  {
    type: 'beauty',
    url: (q) => `${BEAUTY}/cgi/search.pl?search_terms=${q}&search_simple=1&json=1&page_size=24&fields=${FIELDS}&${APP}`,
    list: (json) => json?.products,
  },
  {
    type: 'product',
    url: (q) => `${SITES.product}/cgi/search.pl?search_terms=${q}&search_simple=1&json=1&page_size=24&fields=${FIELDS}&${APP}`,
    list: (json) => json?.products,
  },
  {
    type: 'food',
    url: (q) => `${FOOD_SEARCH}?q=${q}&page_size=24&fields=${FIELDS}`,
    list: (json) => json?.hits,
  },
];

// Search toiletries, household products and food by name, all at once.
// Products with an ingredients list come first, then those sold in the UK;
// otherwise each database's own order, taking one from each in turn.
// Returns { products, failed }, where failed lists the databases that did
// not answer. Throws only if none answered.
export async function searchProducts(query, fetchFn = fetch) {
  const terms = cleanText(query);
  if (!terms) return { products: [], failed: [] };
  const q = encodeURIComponent(terms);
  const outcomes = await Promise.allSettled(SEARCHES.map((src) => getJson(fetchFn, src.url(q))));

  const failed = [];
  const found = [];
  outcomes.forEach((o, s) => {
    const src = SEARCHES[s];
    const list = o.status === 'fulfilled' ? src.list(o.value) : null;
    if (!Array.isArray(list)) {
      failed.push(src.type);
      return;
    }
    list.forEach((raw, i) => found.push({ p: toProduct(raw, src.type), i, s }));
  });
  if (failed.length === SEARCHES.length) {
    const firstError = outcomes.find((o) => o.status === 'rejected')?.reason;
    throw firstError instanceof LookupError ? firstError : new LookupError('server', 'The product databases sent an unreadable answer. Try again later.');
  }

  const rank = (p) => (p.ingredients ? 0 : 2) + (p.uk ? 0 : 1);
  const seen = new Set();
  const products = found
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i || a.s - b.s)
    .map(({ p }) => p)
    .filter((p) => (seen.has(p.code) ? false : seen.add(p.code)));
  return { products, failed };
}

export function addProductUrl(barcode) {
  return `${BEAUTY}/cgi/product.pl?type=search_or_add&action=process&code=${encodeURIComponent(barcode)}`;
}

// Places to look for an ingredients list the databases do not have. Each is
// a search she opens and reads herself; nothing is fetched by the app.
// Household products: UK law requires makers to publish an ingredient
// datasheet online, so a datasheet search usually finds the full list.
export function findElsewhereLinks(product) {
  const name = cleanText(product?.name);
  const brand = cleanText(product?.brand);
  const named = name && !/^Barcode \d+$/.test(name);
  const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  if (!named) {
    return [{ label: 'Search the web for this barcode', url: google(`${product.code} ingredients`) }];
  }
  const q = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const e = encodeURIComponent(q);
  const links = [{ label: 'Search the web', url: google(`${q} ingredients`) }];
  if (product.type === 'product') {
    links.push({ label: "Maker's ingredient datasheet", url: google(`${q} ingredient datasheet`) });
  }
  if (product.type !== 'food') {
    links.push(
      { label: 'Boots', url: `https://www.boots.com/sitesearch?searchTerm=${e}` },
      { label: 'Superdrug', url: `https://www.superdrug.com/search?text=${e}` },
    );
  }
  links.push(
    { label: 'Tesco', url: `https://www.tesco.com/groceries/en-GB/search?query=${e}` },
    { label: "Sainsbury's", url: `https://www.sainsburys.co.uk/gol-ui/SearchResults/${e}` },
  );
  return links;
}
