// Matching engine. Pure JavaScript: no DOM or browser APIs, so it runs the
// same in Node tests and in the browser.
//
//   check(text, dictionary) -> { verdict, hits }
//
// The guiding rule: never give a false all-clear. When in doubt, flag.

const ALNUM = /[\p{L}\p{N}]/u;
const COMBINING = /[\u0300-\u036F]/g;
const DASHES = /[\u2010-\u2015\u2212\u2043\uFE58\uFE63\uFF0D]/;
const SINGLE_QUOTES = /[\u2018\u2019\u201A\u201B\u2032\u2035\u00B4`]/;
const DOUBLE_QUOTES = /[\u201C\u201D\u201E\u201F\u2033\u2036\u00AB\u00BB]/;
const SYMBOLS = /[\u2122\u00AE\u00A9]/;
const BULLETS = /[\u2022\u00B7\u25CF\u25AA\u2023\u25E6\u2219\u25A0\u25AB\u2027]/;
const STRENGTH = { contains: 2, possible: 1 };

// Normalise text, keeping for each output character the range of the
// original text it came from, so hits can be reported as written.
function normaliseWithMap(text) {
  const chars = []; // { c, s, e } : character, original start, original end
  let i = 0;
  for (const ch of String(text ?? '')) {
    const s = i;
    i += ch.length;
    let out;
    if (/\s/.test(ch)) out = /[\n\r\u2028\u2029\v\f]/.test(ch) ? '\n' : ' ';
    else if (DASHES.test(ch)) out = '-';
    else if (SINGLE_QUOTES.test(ch)) out = "'";
    else if (DOUBLE_QUOTES.test(ch)) out = '"';
    else if (SYMBOLS.test(ch)) out = ' ';
    else out = ch.normalize('NFKD').replace(COMBINING, '').toLowerCase();
    for (const c of out) chars.push({ c, s, e: i });
  }

  // Collapse runs of whitespace; a run containing a line break becomes "\n".
  const collapsed = [];
  for (const ch of chars) {
    const ws = ch.c === ' ' || ch.c === '\n';
    const prev = collapsed[collapsed.length - 1];
    if (ws && (!prev || prev.c === ' ' || prev.c === '\n')) {
      if (prev && ch.c === '\n') prev.c = '\n';
      continue;
    }
    collapsed.push({ ...ch });
  }
  while (collapsed.length && /[ \n]/.test(collapsed[collapsed.length - 1].c)) collapsed.pop();

  // Colour index numbers: "C.I. 11005", "CI11005", "C I 11005" -> "ci 11005".
  let str = collapsed.map((x) => x.c).join('');
  const result = [];
  let last = 0;
  for (const m of str.matchAll(/(?<![\p{L}\p{N}])c[ .]*i[ .]*(?=\d)/gu)) {
    result.push(...collapsed.slice(last, m.index));
    const span = collapsed.slice(m.index, m.index + m[0].length);
    const iChar = span.findLast((x) => x.c === 'i');
    result.push({ ...span[0], c: 'c' }, { ...iChar, c: 'i' }, { ...span[span.length - 1], c: ' ' });
    last = m.index + m[0].length;
  }
  result.push(...collapsed.slice(last));
  str = result.map((x) => x.c).join('');
  return { str, map: result };
}

export function normalise(text) {
  return normaliseWithMap(text).str;
}

// Remove spaces, line breaks and hyphens so that "Ethylhexyl glycerin",
// "Ethylhexyl-glycerin" and "Ethylhexylglycerin" compare equal.
function compact(str) {
  let out = '';
  const map = [];
  for (let i = 0; i < str.length; i++) {
    if (str[i] === ' ' || str[i] === '\n' || str[i] === '-') continue;
    out += str[i];
    map.push(i);
  }
  return { out, map };
}

// Optimal string alignment distance (a swap of two letters counts as one).
// Stops early and returns max + 1 once the distance must exceed max.
export function editDistance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function baseName(name) {
  return name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
}

// Prepare every dictionary term once per dictionary.
const prepared = new WeakMap();

function prepare(dict) {
  if (prepared.has(dict)) return prepared.get(dict);
  const byId = new Map(dict.allergens.map((a) => [a.id, a]));
  const entries = [];
  const add = (text, info) => {
    // A trailing bracketed note after a space, e.g. "Myroxylon Pereirae
    // (Balsam of Peru)", is an alternative name: match either part too.
    const forms = [text];
    const alias = /^(.*[^\s(])\s+\(([^()]+)\)$/.exec(text);
    if (alias && !alias[1].includes('(')) forms.push(alias[1], alias[2]);
    for (const form of forms) {
      const c = compact(normalise(form)).out;
      if (c) entries.push({ ...info, text, compact: c, normForm: normalise(form) });
    }
  };
  for (const a of dict.allergens) {
    for (const t of a.terms) {
      add(t.text, { type: t.type, key: a.id, allergenId: a.id, allergenName: a.name });
    }
  }
  for (const u of dict.umbrellaTerms ?? []) {
    const names = u.appliesTo.map((id) => baseName(byId.get(id)?.name ?? id));
    add(u.text, { type: 'umbrella', key: 'umbrella', allergenId: null, allergenName: 'Fragrance term', mayHide: names });
  }
  for (const s of dict.suspects ?? []) {
    add(s.text, { type: 'suspect', key: `suspect:${s.text}`, allergenId: null, allergenName: 'Suspected irritant', notes: s.notes });
  }
  prepared.set(dict, entries);
  return entries;
}

// Split normalised text into ingredients: on commas, semicolons, line breaks,
// bullets and " / ", except inside brackets. A comma between digits
// ("2,5-Diamine") is part of a name. A line break always splits.
function splitIngredients(str) {
  const pieces = [];
  let depth = 0;
  let start = 0;
  const push = (end) => {
    let s = start;
    let e = end;
    while (s < e && /[\s\-*:.]/.test(str[s])) s++;
    while (e > s && /\s/.test(str[e - 1])) e--;
    if (e > s) pieces.push({ s, e });
  };
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    let sepLen = 0;
    if (ch === '\n') { sepLen = 1; depth = 0; }
    else if (depth === 0) {
      if (ch === ';' || BULLETS.test(ch)) sepLen = 1;
      else if (ch === ',' && !(/\d/.test(str[i - 1] ?? '') && /\d/.test(str[i + 1] ?? ''))) sepLen = 1;
      else if (ch === '/' && str[i - 1] === ' ' && str[i + 1] === ' ') sepLen = 1;
    }
    if (sepLen) {
      push(i);
      start = i + sepLen;
    }
  }
  push(str.length);
  return pieces;
}

function reasonFor(h) {
  const term = `"${h.matchedTerm}"`;
  switch (h.type) {
    case 'exact':
      return baseName(h.allergenName).toLowerCase() === h.matchedTerm.toLowerCase()
        ? `${term} is one of your allergens`
        : `${term} is listed under your allergen ${h.allergenName}`;
    case 'avoid':
      return `Your ${h.allergenName} leaflet says avoid ${term}`;
    case 'related':
      return `${term} is related to ${h.allergenName} and may cross-react`;
    case 'umbrella':
      return `${term} may hide ${h.mayHide.join(' and ')}`;
    case 'suspect':
      return `${term} is a suspected irritant${h.notes ? ` (${h.notes})` : ''}`;
    case 'fuzzy':
      return `Looks similar to ${term}, listed under ${h.allergenName}. Check the spelling on the label`;
    default:
      return '';
  }
}

function verdictFor(type) {
  return type === 'exact' || type === 'avoid' ? 'contains' : 'possible';
}

// Better hit first: stronger verdict, then a direct match over a fuzzy one,
// then the longer term, then the term written exactly as in the text.
function better(a, b) {
  return (
    STRENGTH[b.verdict] - STRENGTH[a.verdict] ||
    (a.type === 'fuzzy') - (b.type === 'fuzzy') ||
    b.termLength - a.termLength ||
    b.writtenExactly - a.writtenExactly ||
    a.position - b.position
  );
}

export function check(text, dict) {
  const { str, map } = normaliseWithMap(text);
  const letters = (str.match(/\p{L}/gu) ?? []).length;
  if (letters === 0) return { verdict: 'empty', hits: [] };

  const original = String(text);
  const entries = prepare(dict);
  const pieces = splitIngredients(str);
  const comp = compact(str);
  const candidates = [];

  const ingredientOf = (ns, ne) => {
    const first = pieces.findIndex((p) => p.e > ns);
    let last = first;
    while (last + 1 < pieces.length && pieces[last + 1].s <= ne) last++;
    const p0 = pieces[first] ?? { s: ns, e: ne + 1 };
    const p1 = pieces[last] ?? p0;
    return {
      key: `${first}-${last}`,
      ingredient: original.slice(map[p0.s].s, map[p1.e - 1].e).trim(),
    };
  };

  const addCandidate = (entry, type, ns, ne) => {
    const { key, ingredient } = ingredientOf(ns, ne);
    candidates.push({
      ingredient,
      allergenId: entry.allergenId,
      allergenName: entry.allergenName,
      matchedTerm: entry.text,
      type,
      verdict: verdictFor(type),
      ...(entry.mayHide ? { mayHide: entry.mayHide } : {}),
      ...(entry.notes ? { notes: entry.notes } : {}),
      group: `${key}|${entry.key}`,
      position: ns,
      termLength: entry.compact.length,
      writtenExactly: str.slice(ns, ne + 1) === entry.normForm,
    });
  };

  // Whole-term matches anywhere in the text, ignoring spaces and hyphens,
  // only where not preceded or followed by a letter or digit.
  for (const entry of entries) {
    let at = comp.out.indexOf(entry.compact);
    while (at !== -1) {
      const ns = comp.map[at];
      const ne = comp.map[at + entry.compact.length - 1];
      if (!ALNUM.test(str[ns - 1] ?? '') && !ALNUM.test(str[ne + 1] ?? '')) {
        addCandidate(entry, entry.type, ns, ne);
      }
      at = comp.out.indexOf(entry.compact, at + 1);
    }
  }

  // Fuzzy matches for Live Text and typing errors: runs of whole words
  // within one ingredient, against terms of 10 or more characters.
  const fuzzyEntries = entries.filter((e) => e.compact.length >= 10);
  for (const piece of pieces) {
    const words = [];
    for (const m of str.slice(piece.s, piece.e).matchAll(/[^ ]+/g)) {
      const token = m[0];
      const lead = token.length - token.replace(/^[^\p{L}\p{N}]+/u, '').length;
      const core = token.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '');
      if (core) words.push({ text: core, s: piece.s + m.index + lead, e: piece.s + m.index + lead + core.length - 1 });
    }
    for (let i = 0; i < words.length; i++) {
      let joined = '';
      for (let j = i; j < Math.min(words.length, i + 6); j++) {
        joined += words[j].text.replace(/-/g, '');
        for (const entry of fuzzyEntries) {
          const max = entry.compact.length >= 15 ? 2 : 1;
          if (Math.abs(joined.length - entry.compact.length) > max) continue;
          if (editDistance(joined, entry.compact, max) <= max) {
            addCandidate(entry, 'fuzzy', words[i].s, words[j].e);
          }
        }
      }
    }
  }

  // One hit per (ingredient, allergen): keep the best.
  const best = new Map();
  for (const c of candidates) {
    const cur = best.get(c.group);
    if (!cur || better(c, cur) < 0) best.set(c.group, c);
  }

  const hits = [...best.values()]
    .sort((a, b) => STRENGTH[b.verdict] - STRENGTH[a.verdict] || a.position - b.position)
    .map(({ group, position, termLength, writtenExactly, ...h }) => ({ ...h, reason: reasonFor(h) }));

  // Fewer than 3 letters is "empty", unless something matched (e.g. "CI 11005").
  if (hits.length === 0 && letters < 3) return { verdict: 'empty', hits: [] };
  const verdict = hits.some((h) => h.verdict === 'contains') ? 'contains' : hits.length ? 'possible' : 'none';
  return { verdict, hits };
}
