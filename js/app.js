// Screen behaviour. Matching lives in engine.js, product lookup in
// products.js and the camera in scanner.js.
import { check } from './engine.js';
import { normaliseBarcode, lookupBarcode, searchProducts, dataWarnings, addProductUrl, LookupError } from './products.js';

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

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'html') node.innerHTML = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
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
  nodes.push(el('p', { class: 'footnote' }, 'A checking aid, not medical advice. Always read the label.'));
  result.replaceChildren(...nodes);
  result.querySelector('.banner').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Product card ----------

function sourceName(product) {
  return { beauty: 'Open Beauty Facts', product: 'Open Products Facts', food: 'Open Food Facts' }[product.type];
}

function clearProduct() {
  productCard.hidden = true;
  productCard.replaceChildren();
}

// Show a looked-up product and check its ingredients. A product with no
// ingredients list is never checked: an empty list is not a clean result.
function showProduct(product) {
  const warnings = dataWarnings(product);
  const source = sourceName(product);
  const details = [
    product.brand ? el('p', { class: 'brand' }, product.brand) : null,
    el('p', { class: 'name' }, product.name),
    el('p', { class: 'meta' }, `Barcode ${product.code}`),
    el('p', { class: 'meta' }, `From ${source}${product.updated ? `, updated ${formatDate(product.updated, false)}` : ''}`),
  ];
  const card = [
    el('div', { class: 'product-head' },
      product.imageUrl ? el('img', { src: product.imageUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
      el('div', {}, ...details)),
  ];
  if (warnings.length) {
    card.push(el('ul', { class: 'warnings' }, ...warnings.map((w) => el('li', {}, w))));
  }
  if (product.ingredients) {
    card.push(el('p', { class: 'meta' }, 'Check the list below against the pack if you can. ',
      el('a', { href: product.pageUrl, target: '_blank', rel: 'noopener' }, `View or correct it on ${source}`)));
  } else {
    card.push(el('p', {}, 'Copy the ingredients from the pack with Live Text and paste them below, or ',
      el('a', { href: product.pageUrl, target: '_blank', rel: 'noopener' }, `add them on ${source}`), '.'));
  }
  productCard.replaceChildren(...card);
  productCard.hidden = false;

  selectTab('ingredients');
  textarea.value = product.ingredients;
  if (product.ingredients) {
    render(product.ingredients);
  } else {
    shownText = null;
    result.replaceChildren(el('p', { class: 'empty' }, 'Not checked: there is no ingredients list for this product.'));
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
  clearProduct();
  textarea.value = text;
  render(text);
}

function clearAll() {
  textarea.value = '';
  shownText = null;
  clearProduct();
  result.replaceChildren();
  showHint('');
  textarea.focus();
}

// A result must never describe text other than what is in the box, so an
// edit removes it until Check is tapped again.
textarea.addEventListener('input', () => {
  if (shownText !== null && textarea.value !== shownText) {
    shownText = null;
    result.replaceChildren(el('p', { class: 'empty' }, 'The text has changed. Tap Check to see the result.'));
  }
});

$('paste').addEventListener('click', pasteAndCheck);
$('check').addEventListener('click', () => render(textarea.value));
$('clear').addEventListener('click', clearAll);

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
  setScanStatus(`Barcode ${code}: looking it up…`);
  try {
    const product = await lookupBarcode(code);
    if (product) {
      setScanStatus('');
      $('barcode').value = '';
      showProduct(product);
    } else {
      setScanStatus(`Barcode ${code} is not in the product databases yet. Copy the ingredients from the pack with Live Text instead, or `,
        el('a', { href: addProductUrl(code), target: '_blank', rel: 'noopener' }, 'add the product on Open Beauty Facts'), '.');
      scanActions.hidden = false;
    }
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

$('search-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const query = $('search').value.trim();
  if (!query) return;
  $('search').blur();
  const seq = ++searchSeq;
  searchResults.replaceChildren();
  searchStatus.textContent = 'Searching…';
  try {
    const products = await searchProducts(query);
    if (seq !== searchSeq) return;
    if (!products.length) {
      searchStatus.textContent = `Nothing found for “${query}”. Try fewer or different words, or scan the barcode.`;
      return;
    }
    const withList = products.filter((p) => p.ingredients).length;
    searchStatus.textContent = `${products.length} products, ${withList} with an ingredients list. Tap one to see why.`;
    searchResults.replaceChildren(...products.map((p) => {
      const v = verdictOf(p);
      const button = el('button', { type: 'button', class: 'result-item' },
        p.imageUrl ? el('img', { src: p.imageUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'noimg', 'aria-hidden': 'true' }),
        el('span', { class: 'text' },
          el('span', { class: 'name' }, p.name),
          el('span', { class: 'meta' }, [p.brand, p.uk ? 'UK' : null].filter(Boolean).join(' · '))),
        el('span', { class: `chip ${v}` }, CHIPS[v]));
      button.addEventListener('click', () => showProduct(p));
      return el('li', {}, button);
    }));
  } catch (err) {
    if (seq === searchSeq) searchStatus.textContent = lookupMessage(err);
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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
