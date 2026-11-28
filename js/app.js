// Check screen. All matching lives in engine.js.
import { check } from './engine.js';

const $ = (id) => document.getElementById(id);
const textarea = $('ingredients');
const hint = $('hint');
const result = $('result');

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

let dictionary = null;
let shownText = null;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function showHint(message) {
  hint.textContent = message;
  hint.hidden = !message;
}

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

function runCheck() {
  render(textarea.value);
}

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
  textarea.value = text;
  runCheck();
}

function clearAll() {
  textarea.value = '';
  shownText = null;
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
$('check').addEventListener('click', runCheck);
$('clear').addEventListener('click', clearAll);

async function loadDictionary() {
  try {
    const res = await fetch('data/dictionary.json');
    if (!res.ok) throw new Error(String(res.status));
    dictionary = await res.json();
    $('dict-version').textContent = new Date(`${dictionary.version}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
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
