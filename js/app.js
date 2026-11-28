// Screen behaviour. Matching lives in engine.js, product lookup in
// products.js and the camera in scanner.js.
import { check } from './engine.js';
import { normaliseBarcode, lookupBarcode, searchProducts, dataWarnings, addProductUrl, findElsewhereLinks, LookupError, KINDS, SOURCE_NAMES } from './products.js';
import { createMemory } from './memory.js';

const $ = (id) => document.getElementById(id);
const textarea = $('ingredients');
const hint = $('hint');
const result = $('result');
const productCard = $('product');

const ICONS = {
  contains: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="var(--icon-fg)" stroke-width="2.6" stroke-linecap="round"/></svg>',
  possible: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8L23 21.5H1z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 8.5v6.2" stroke="var(--icon-fg)" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="18.2" r="1.5" fill="var(--icon-fg)"/></svg>',
  none: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M12 10.5v7" stroke="var(--icon-fg)" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="6.8" r="1.6" fill="var(--icon-fg)"/></svg>',
};

const BANNERS = {
  contains: { title: 'Contains your allergens' },
  possible: { title: 'Possible match: check the details' },
  none: { title: 'No known allergens found', note: 'Not a guarantee. Always read the label.' },
};

const CHIPS = {
  contains: 'Contains',
  possible: 'Possible',
  none: 'None found',
  missing: 'No ingredients',
};

let dictionary = null;
let shownText = null;
let previousValue = '';
// The product whose ingredients are in the box, if any.
let currentProduct = null;

const memory = createMemory((() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})());

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'html') node.innerHTML = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function setBox(text) {
  textarea.value = text;
  previousValue = text;
}

// A product photo from the database, or a grey square if it fails to load.
function productImage(url) {
  const placeholder = () => el('span', { class: 'noimg', 'aria-hidden': 'true' });
  if (!url) return placeholder();
  const img = el('img', { src: url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(placeholder()), { once: true });
  return img;
}

function showHint(message) {
  hint.textContent = message;
  hint.hidden = !message;
}

function formatDate(ms, withDay = true) {
  return new Date(ms).toLocaleDateString('en-GB', withDay ? { day: 'numeric', month: 'long', year: 'numeric' } : { month: 'long', year: 'numeric' });
}

// ---------- Verdict ----------

function render(text) {
  showHint('');
  if (!dictionary) {
    result.replaceChildren(el('p', { class: 'error' }, 'The allergen list has not loaded, so nothing can be checked. Reload the app with a connection.'));
    return;
  }
  const { verdict, hits } = check(text, dictionary);
  shownText = text;

  if (verdict === 'empty') {
    result.replaceChildren(el('p', { class: 'empty' }, 'Nothing to check yet. Paste an ingredients list.'));
    return;
  }

  const banner = BANNERS[verdict];
  const nodes = [
    el('div', { class: `banner ${verdict}` },
      el('span', { class: 'icon', html: ICONS[verdict] }),
      el('div', {},
        el('h2', {}, banner.title),
        banner.note ? el('p', {}, banner.note) : null)),
  ];

  if (hits.length) {
    const count = hits.length === 1 ? '1 match' : `${hits.length} matches`;
    nodes.push(el('h3', { class: 'hits-title' }, `Why: ${count}`));
    const list = el('ul', { class: 'hits' });
    for (const h of hits) {
      list.append(el('li', { class: `hit ${h.verdict}` },
        el('p', { class: 'tag' }, h.verdict === 'contains' ? 'Contains' : 'Possible'),
        el('p', { class: 'ingredient' }, `“${h.ingredient}”`),
        el('p', { class: 'reason' }, `${h.reason}.`),
        el('dl', {},
          el('dt', {}, h.allergenId ? 'Allergen' : 'Type'), el('dd', {}, h.allergenName),
          el('dt', {}, 'Matched'), el('dd', {}, h.matchedTerm))));
    }
    nodes.push(list);
  }
  const remember = rememberBlock(text);
  if (remember) nodes.push(remember);
  nodes.push(el('p', { class: 'footnote' }, 'A checking aid, not medical advice. Always read the label.'));
  result.replaceChildren(...nodes);
  result.querySelector('.banner').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Saved on this phone ----------

// Offer to save the list in the box against the current product's barcode,
// when the databases have no list for it (or to update a saved one).
function rememberBlock(text) {
  const p = currentProduct;
  if (!p || (p.ingredients && !p.saved) || (p.saved && p.ingredients === text.replace(/\s+/g, ' ').trim())) return null;
  const unnamed = /^Barcode \d+$/.test(p.name);
  const nameInput = unnamed ? el('input', { id: 'remember-name', type: 'text', autocomplete: 'off', placeholder: 'e.g. Own-brand shower gel' }) : null;
  const button = el('button', { type: 'button', class: 'secondary' }, p.saved ? 'Update the saved list' : 'Remember this list on this phone');
  const block = el('div', { class: 'remember' },
    el('p', {}, p.saved
      ? `This differs from the list saved for ${p.name}.`
      : `Save this list for ${unnamed ? `barcode ${p.code}` : p.name}, so scanning it next time shows the answer straight away, even offline.`),
    unnamed ? el('label', { for: 'remember-name', class: 'label' }, 'Product name (optional)') : null,
    nameInput,
    button);
  button.addEventListener('click', () => {
    const name = cleanName(nameInput?.value) || p.name;
    if (memory.save({ ...p, name }, text)) {
      currentProduct = memory.get(p.code);
      block.replaceChildren(el('p', {}, `Saved on this phone. Scanning barcode ${p.code} will show this list straight away.`));
      updateSavedSummary();
    } else {
      block.replaceChildren(el('p', { class: 'error' }, 'Could not save: this phone is not letting the app store anything (for example in Private Browsing).'));
    }
  });
  return block;
}

function cleanName(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function updateSavedSummary() {
  const n = memory.all().length;
  $('saved-summary').textContent = n
    ? `Ingredients lists saved on this phone: ${n}. They stay on this phone and are never sent anywhere.`
    : 'No ingredients lists saved on this phone yet.';
  $('forget-all').hidden = !n;
}

$('forget-all').addEventListener('click', () => {
  if (!window.confirm('Forget every ingredients list saved on this phone?')) return;
  memory.clear();
  if (currentProduct?.saved) clearAll();
  updateSavedSummary();
});

// ---------- Product card ----------

function sourceName(product) {
  return SOURCE_NAMES[product.type];
}

// Reading text off the pack uses the iPhone's own Live Text: "Scan Text"
// in the text box's menu puts what the camera reads straight into the box.
// It cannot be opened from a web page, so the app focuses the box and says
// what to tap.
const SCAN_TEXT_HELP = 'Tap in the box, then tap Scan Text (or the scan icon on the keyboard). Point the camera at the ingredients, then tap Insert. The check runs by itself. From a photo instead: open it in Photos, press and hold the text, choose Copy, then tap Paste and check.';

function readFromPack() {
  selectTab('ingredients');
  setBox('');
  shownText = null;
  result.replaceChildren();
  textarea.focus();
  showHint(SCAN_TEXT_HELP);
  textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function readFromPackButton(label = 'Read the ingredients from the pack') {
  const button = el('button', { type: 'button', class: 'secondary' }, label);
  button.addEventListener('click', readFromPack);
  return button;
}

function clearProduct() {
  currentProduct = null;
  productCard.hidden = true;
  productCard.replaceChildren();
}

function linkButtons(product) {
  return el('div', { class: 'links' }, ...findElsewhereLinks(product).map((l) =>
    el('a', { class: 'link-button', href: l.url, target: '_blank', rel: 'noopener' }, l.label)));
}

// Show a product (looked up, saved on this phone, or an unknown barcode)
// and check its ingredients. A product with no ingredients list is never
// checked: an empty list is not a clean result.
function showProduct(product) {
  currentProduct = product;
  const warnings = product.unknown ? [] : dataWarnings(product);
  const source = sourceName(product);
  const origin = product.unknown
    ? 'Not in the product databases yet'
    : product.saved
      ? `Saved on this phone on ${formatDate(product.savedAt)}`
      : `From ${source}${product.updated ? `, updated ${formatDate(product.updated, false)}` : ''}`;
  const details = [
    product.brand ? el('p', { class: 'brand' }, product.brand) : null,
    el('p', { class: 'name' }, product.name),
    /^Barcode \d+$/.test(product.name) ? null : el('p', { class: 'meta' }, `Barcode ${product.code}`),
    el('p', { class: 'meta' }, origin),
  ];
  const card = [
    el('div', { class: 'product-head' },
      productImage(product.imageUrl),
      el('div', {}, ...details)),
  ];
  if (warnings.length) {
    card.push(el('ul', { class: 'warnings' }, ...warnings.map((w) => el('li', {}, w))));
  }
  if (product.saved) {
    const forget = el('button', { type: 'button', class: 'secondary' }, 'Forget this saved list');
    forget.addEventListener('click', () => {
      memory.forget(product.code);
      updateSavedSummary();
      clearAll();
      result.replaceChildren(el('p', { class: 'empty' }, `Forgotten. Scanning barcode ${product.code} will look it up in the databases again.`));
    });
    card.push(el('p', { class: 'meta' }, 'Saved by you, not checked by anyone else. If the pack looks different, read it again.'));
    card.push(readFromPackButton('Read the pack again'), forget);
  } else if (product.ingredients) {
    card.push(el('p', { class: 'meta' }, 'Check the list below against the pack if you can. ',
      el('a', { href: product.pageUrl, target: '_blank', rel: 'noopener' }, `View or correct it on ${source}`)));
  } else {
    card.push(
      el('p', { class: 'find-title' }, 'Find the ingredients'),
      el('p', { class: 'meta' }, 'Open one of these, copy the ingredients list, come back and tap Paste and check.'),
      linkButtons(product),
      readFromPackButton(),
      el('p', { class: 'meta' }, 'Or ', el('a', { href: product.pageUrl, target: '_blank', rel: 'noopener' },
        product.unknown ? 'add the product on Open Beauty Facts' : `add the ingredients on ${source}`), ' so they are there for everyone next time.'));
  }
  productCard.replaceChildren(...card);
  productCard.hidden = false;

  selectTab('ingredients');
  setBox(product.ingredients);
  if (product.ingredients) {
    render(product.ingredients);
  } else {
    showHint('');
    shownText = null;
    result.replaceChildren(el('p', { class: 'empty' }, 'Not checked: there is no ingredients list for this product yet.'));
    productCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// ---------- Ingredients tab ----------

async function pasteAndCheck() {
  let text = null;
  try {
    if (navigator.clipboard?.readText) text = await navigator.clipboard.readText();
  } catch {
    text = null;
  }
  if (text == null) {
    textarea.focus();
    showHint('Could not read the clipboard. Long-press in the box, choose Paste, then tap Check.');
    return;
  }
  if (!text.trim()) {
    textarea.focus();
    showHint('The clipboard is empty. Copy the ingredients list first, or long-press in the box and choose Paste.');
    return;
  }
  // Keep the product shown if its list is being filled in from elsewhere.
  if (currentProduct?.ingredients && !currentProduct.saved) clearProduct();
  setBox(text);
  render(text);
}

function clearAll() {
  setBox('');
  shownText = null;
  clearProduct();
  result.replaceChildren();
  showHint('');
  textarea.focus();
}

// A result must never describe text other than what is in the box, so an
// edit removes it until Check is tapped again.
// Text arriving in an empty box all at once (Scan Text, or Paste from the
// menu) is checked straight away. Typing adds a character at a time, so it
// never triggers this.
textarea.addEventListener('input', () => {
  const arrivedAtOnce = !previousValue.trim() && textarea.value.trim().length >= 10;
  previousValue = textarea.value;
  if (arrivedAtOnce) {
    render(textarea.value);
    return;
  }
  if (shownText !== null && textarea.value !== shownText) {
    shownText = null;
    result.replaceChildren(el('p', { class: 'empty' }, 'The text has changed. Tap Check to see the result.'));
  }
});

$('paste').addEventListener('click', pasteAndCheck);
$('check').addEventListener('click', () => render(textarea.value));
$('clear').addEventListener('click', clearAll);
$('read-pack').addEventListener('click', readFromPack);

// ---------- Tabs ----------

const TABS = ['ingredients', 'scan', 'search'];
let stopCamera = null;

function selectTab(name) {
  for (const t of TABS) {
    const on = t === name;
    const tab = $(`tab-${t}`);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  if (name === 'scan') startScan();
  else stopScan();
}

for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => selectTab(t));
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  const i = TABS.findIndex((t) => $(`tab-${t}`).getAttribute('aria-selected') === 'true');
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const next = TABS[(i + step + TABS.length) % TABS.length];
  selectTab(next);
  $(`tab-${next}`).focus();
});

// ---------- Lookup helpers ----------

function lookupMessage(err) {
  if (!navigator.onLine) return 'No connection. Scanning and searching need the internet; you can still paste ingredients on the Ingredients tab.';
  return err instanceof LookupError ? err.message : 'Something went wrong looking the product up. Try again.';
}

// ---------- Scan tab ----------

const scanStatus = $('scan-status');
const scanActions = $('scan-actions');

function setScanStatus(message, ...extra) {
  scanStatus.replaceChildren(message, ...extra);
}

// Each camera start or lookup takes a new number; a camera start that
// finishes after something newer has begun stops itself and stays quiet.
let scanSeq = 0;

async function startScan() {
  if (stopCamera) return;
  const seq = ++scanSeq;
  const current = () => seq === scanSeq && !$('panel-scan').hidden;
  scanActions.hidden = true;
  setScanStatus('Starting the camera…');
  let scanner;
  try {
    scanner = await import('./scanner.js');
  } catch {
    if (current()) {
      setScanStatus('The barcode reader could not be loaded. Type the barcode number below instead.');
      scanActions.hidden = false;
    }
    return;
  }
  try {
    const stop = await scanner.startScanner($('video'), (code) => {
      stopCamera = null;
      lookUp(code);
    });
    if (!current()) {
      stop();
      return;
    }
    stopCamera = stop;
    setScanStatus('Looking for a barcode…');
  } catch (err) {
    if (current()) {
      setScanStatus(scanner.cameraErrorMessage(err));
      scanActions.hidden = false;
    }
  }
}

function stopScan() {
  if (stopCamera) stopCamera();
  stopCamera = null;
}

async function lookUp(rawCode) {
  scanSeq++;
  const code = normaliseBarcode(rawCode);
  if (!code) {
    setScanStatus(`“${rawCode}” is not a valid barcode number. Check the digits and try again.`);
    scanActions.hidden = false;
    return;
  }
  stopScan();
  scanActions.hidden = true;
  const saved = memory.get(code);
  if (saved) {
    setScanStatus('');
    $('barcode').value = '';
    showProduct(saved);
    return;
  }
  setScanStatus(`Barcode ${code}: looking it up…`);
  try {
    const product = await lookupBarcode(code);
    setScanStatus('');
    $('barcode').value = '';
    showProduct(product ?? {
      code,
      name: `Barcode ${code}`,
      brand: '',
      imageUrl: null,
      ingredients: '',
      type: 'beauty',
      unknown: true,
      pageUrl: addProductUrl(code),
    });
  } catch (err) {
    setScanStatus(lookupMessage(err));
    scanActions.hidden = false;
  }
}

$('rescan').addEventListener('click', () => {
  stopScan();
  startScan();
});

$('barcode-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const value = $('barcode').value.trim();
  if (value) lookUp(value);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopScan();
  else if (!$('panel-scan').hidden && scanActions.hidden) startScan();
});

// ---------- Search tab ----------

const searchStatus = $('search-status');
const searchResults = $('search-results');
let searchSeq = 0;

function verdictOf(product) {
  if (!product.ingredients || !dictionary) return 'missing';
  const { verdict } = check(product.ingredients, dictionary);
  return verdict === 'empty' ? 'missing' : verdict;
}

function resultItem(p) {
  const v = verdictOf(p);
  const meta = [p.saved ? 'Saved on this phone' : KINDS[p.type], p.brand, p.uk ? 'UK' : null].filter(Boolean).join(' · ');
  const button = el('button', { type: 'button', class: 'result-item' },
    productImage(p.imageUrl),
    el('span', { class: 'text' },
      el('span', { class: 'name' }, p.name),
      el('span', { class: 'meta' }, meta)),
    el('span', { class: `chip ${v}` }, CHIPS[v]));
  button.addEventListener('click', () => showProduct(p));
  return el('li', {}, button);
}

function webSearchLink(query) {
  return el('a', { href: `https://www.google.com/search?q=${encodeURIComponent(`${query} ingredients`)}`, target: '_blank', rel: 'noopener' }, 'search the web for its ingredients');
}

$('search-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const query = $('search').value.trim();
  if (!query) return;
  $('search').blur();
  const seq = ++searchSeq;
  // Lists saved on this phone come first, and show even with no connection.
  const saved = memory.search(query);
  searchResults.replaceChildren(...saved.map(resultItem));
  searchStatus.textContent = 'Searching…';
  try {
    const { products: found, failed } = await searchProducts(query);
    if (seq !== searchSeq) return;
    const savedCodes = new Set(saved.map((p) => p.code));
    const products = [...saved, ...found.filter((p) => !savedCodes.has(p.code))];
    const missing = failed.length
      ? ` ${failed.map((t) => SOURCE_NAMES[t]).join(' and ')} did not answer, so ${failed.length === 1 ? 'its' : 'their'} products are missing. Try again later for a full list.`
      : '';
    if (!products.length) {
      searchStatus.replaceChildren(`Nothing found for “${query}”. Try fewer or different words, scan the barcode, or `, webSearchLink(query), `.${missing}`);
      return;
    }
    const withList = products.filter((p) => p.ingredients).length;
    searchStatus.replaceChildren(`${products.length} products, ${withList} with an ingredients list. Tap one to see why. Not here? `, webSearchLink(query), `.${missing}`);
    searchResults.replaceChildren(...products.map(resultItem));
  } catch (err) {
    if (seq !== searchSeq) return;
    searchStatus.textContent = saved.length
      ? `Showing only lists saved on this phone. ${lookupMessage(err)}`
      : lookupMessage(err);
  }
});

// ---------- Start-up ----------

async function loadDictionary() {
  try {
    const res = await fetch('data/dictionary.json');
    if (!res.ok) throw new Error(String(res.status));
    dictionary = await res.json();
    $('dict-version').textContent = formatDate(`${dictionary.version}T12:00:00`);
    $('allergen-list').replaceChildren(...dictionary.allergens.map((a) => el('li', {}, a.name)));
  } catch {
    dictionary = null;
    for (const id of ['paste', 'check']) $(id).disabled = true;
    result.replaceChildren(el('p', { class: 'error' }, 'The allergen list could not be loaded, so nothing can be checked. Reload the app with a connection.'));
  }
}

loadDictionary();
updateSavedSummary();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
