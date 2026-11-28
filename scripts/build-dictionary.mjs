// Builds data/dictionary.json from data/known-allergies.md.
// The Markdown file is the source of truth: never hand-edit the JSON.
//
// Usage: node scripts/build-dictionary.mjs [input.md] [output.json]

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ALLOWED_TYPES = ['exact', 'avoid', 'related'];

export class DictionaryError extends Error {}

function fail(lineNo, message) {
  throw new DictionaryError(lineNo ? `Line ${lineNo}: ${message}` : message);
}

// Remove simple Markdown inline formatting from a table cell.
function cleanCell(cell) {
  return cell
    .trim()
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .trim();
}

// A row whose first cell is wholly italic, e.g. "*none yet*", is a placeholder.
function isPlaceholder(rawCell) {
  const c = rawCell.trim();
  return /^\*[^*].*\*$/.test(c) || /^_[^_].*_$/.test(c);
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|');
}

function isSeparatorRow(cells) {
  return cells.every((c) => /^\s*:?-{3,}:?\s*$/.test(c));
}

export function slugify(name) {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Key used to detect duplicate terms: case, repeated spaces and dash style
// ignored. Deliberate spelling variants such as "Ethylhexyl glycerin" and
// "Ethylhexylglycerin" are different rows, not duplicates.
function termKey(text) {
  return text.toLowerCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim();
}

// Split the document into sections keyed by heading, each with its table rows.
function readSections(markdown) {
  const lines = markdown.split(/\r?\n/);
  const sections = [];
  let current = null;
  lines.forEach((line, i) => {
    const lineNo = i + 1;
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      current = { level: heading[1].length, title: heading[2], lineNo, header: null, rows: [], prose: [] };
      sections.push(current);
      return;
    }
    if (!current) return;
    if (!line.trim().startsWith('|')) {
      if (!current.header) current.prose.push(line);
      return;
    }
    const cells = splitRow(line);
    if (!current.header) {
      current.header = { cells: cells.map((c) => cleanCell(c).toLowerCase()), lineNo };
      return;
    }
    if (isSeparatorRow(cells)) return;
    current.rows.push({ cells, lineNo, raw: line.trim() });
  });
  return sections;
}

function columnIndex(section, name) {
  const idx = section.header.cells.indexOf(name);
  if (idx === -1) {
    fail(section.header.lineNo, `table under "${section.title}" has no "${name}" column (found: ${section.header.cells.join(', ')})`);
  }
  return idx;
}

function requireColumns(section, row, expected) {
  if (row.cells.length !== section.header.cells.length) {
    fail(row.lineNo, `expected ${section.header.cells.length} cells but found ${row.cells.length}: ${row.raw}`);
  }
  if (row.cells.some((c, i) => i < expected && cleanCell(c) === '')) {
    fail(row.lineNo, `empty cell in row: ${row.raw}`);
  }
}

// The version is the front matter "modified:" date, or failing that a line
// such as "Last updated: 2026-11-27".
function findVersion(markdown) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  const fromFront = front && /^modified:\s*(\d{4}-\d{2}-\d{2})\s*$/m.exec(front[1]);
  if (fromFront) return fromFront[1];
  const m = /(?:version|last\s+updated)\s*[:\-\u2013]?\s*\**\s*(\d{4}-\d{2}-\d{2})/i.exec(markdown);
  if (!m) fail(null, 'no version date found: add "modified: YYYY-MM-DD" to the front matter');
  return m[1];
}

function baseName(name) {
  return name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
}

// Allergens whose names appear in a piece of text.
function allergensNamedIn(text, allergens) {
  const lower = text.toLowerCase();
  return allergens.filter((a) => lower.includes(baseName(a.name).toLowerCase())).map((a) => a.id);
}

export function buildDictionary(markdown) {
  const sections = readSections(markdown);
  const allergens = [];
  const seenTerms = new Map(); // termKey -> description of first occurrence

  const claim = (text, where, lineNo) => {
    const key = termKey(text);
    if (seenTerms.has(key)) fail(lineNo, `duplicate term "${text}" (already listed ${seenTerms.get(key)})`);
    seenTerms.set(key, where);
  };

  // Numbered allergen sections, e.g. "### 1. Paraphenylenediamine (PPD)".
  for (const section of sections) {
    const m = /^\d+\.\s+(.+)$/.exec(section.title);
    if (!m) continue;
    const name = m[1].trim();
    const id = slugify(name);
    if (!section.header) fail(section.lineNo, `allergen "${name}" has no table`);
    const nameCol = columnIndex(section, 'name');
    const typeCol = columnIndex(section, 'type');
    const sourceCol = columnIndex(section, 'source');

    const terms = [];
    for (const row of section.rows) {
      if (isPlaceholder(row.cells[0])) continue;
      requireColumns(section, row, section.header.cells.length);
      const text = cleanCell(row.cells[nameCol]);
      const type = cleanCell(row.cells[typeCol]).toLowerCase();
      const source = cleanCell(row.cells[sourceCol]);
      if (!ALLOWED_TYPES.includes(type)) {
        fail(row.lineNo, `unknown type "${type}" in row: ${row.raw} (allowed types: ${ALLOWED_TYPES.join(', ')})`);
      }
      claim(text, `under "${name}"`, row.lineNo);
      terms.push({ text, type, source });
    }

    // The heading name (without any bracketed abbreviation) and the
    // abbreviation itself are always exact terms.
    const headingTerms = [baseName(name)];
    for (const abbr of name.matchAll(/\(([^)]+)\)/g)) headingTerms.push(abbr[1].trim());
    for (const text of headingTerms.reverse()) {
      if (terms.some((t) => termKey(t.text) === termKey(text))) continue;
      claim(text, `as the heading of "${name}"`, section.lineNo);
      terms.unshift({ text, type: 'exact', source: 'heading' });
    }

    if (allergens.some((a) => a.id === id)) fail(section.lineNo, `duplicate allergen "${name}"`);
    allergens.push({ id, name, terms });
  }

  if (allergens.length === 0) fail(null, 'no numbered allergen sections found (expected headings like "### 1. Name")');

  // Umbrella terms (fragrance).
  const umbrellaTerms = [];
  const umbrella = sections.find((s) => /umbrella terms/i.test(s.title));
  if (!umbrella) fail(null, 'no "Umbrella Terms" section found');
  // The section's own text (e.g. "Apply to Cinnamyl Alcohol and Amyl
  // Cinnamal.") sets which allergens its terms can hide; a row's Verdict
  // cell can name further allergens.
  const sectionScope = allergensNamedIn(umbrella.prose.join(' '), allergens);
  if (umbrella.header) {
    const termCol = columnIndex(umbrella, 'term');
    const verdictCol = columnIndex(umbrella, 'verdict');
    const sourceCol = columnIndex(umbrella, 'source');
    for (const row of umbrella.rows) {
      if (isPlaceholder(row.cells[0])) continue;
      requireColumns(umbrella, row, umbrella.header.cells.length);
      const text = cleanCell(row.cells[termCol]);
      const verdictText = cleanCell(row.cells[verdictCol]);
      const rowScope = allergensNamedIn(verdictText, allergens);
      const appliesTo = allergens.map((a) => a.id).filter((id) => sectionScope.includes(id) || rowScope.includes(id));
      if (appliesTo.length === 0) {
        fail(row.lineNo, `umbrella term "${text}" applies to no allergen: name them under the section heading (e.g. "Apply to ...") or in the Verdict cell`);
      }
      claim(text, 'as an umbrella term', row.lineNo);
      umbrellaTerms.push({ text, verdict: verdictText, appliesTo, source: cleanCell(row.cells[sourceCol]) });
    }
  }

  // Suspected irritants.
  const suspects = [];
  const suspectSection = sections.find((s) => /suspected irritants/i.test(s.title));
  if (!suspectSection) fail(null, 'no "Suspected Irritants" section found');
  if (suspectSection.header) {
    const nameCol = columnIndex(suspectSection, 'name');
    const notesCol = columnIndex(suspectSection, 'notes');
    for (const row of suspectSection.rows) {
      if (isPlaceholder(row.cells[0])) continue;
      if (row.cells.length !== suspectSection.header.cells.length) {
        fail(row.lineNo, `expected ${suspectSection.header.cells.length} cells but found ${row.cells.length}: ${row.raw}`);
      }
      const text = cleanCell(row.cells[nameCol]);
      if (!text) fail(row.lineNo, `empty name in row: ${row.raw}`);
      claim(text, 'as a suspected irritant', row.lineNo);
      suspects.push({ text, notes: cleanCell(row.cells[notesCol]) });
    }
  }

  return { version: findVersion(markdown), allergens, umbrellaTerms, suspects };
}

export function countTerms(dict) {
  return dict.allergens.reduce((n, a) => n + a.terms.length, 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const input = process.argv[2] ?? path.join(root, 'data', 'known-allergies.md');
  const output = process.argv[3] ?? path.join(root, 'data', 'dictionary.json');
  try {
    const dict = buildDictionary(readFileSync(input, 'utf8'));
    writeFileSync(output, JSON.stringify(dict, null, 2) + '\n');
    console.log(`Wrote ${path.relative(process.cwd(), output)} (version ${dict.version})`);
    for (const a of dict.allergens) console.log(`  ${a.name}: ${a.terms.length} terms`);
    console.log(`  Allergens: ${dict.allergens.length}, allergen terms: ${countTerms(dict)}, umbrella terms: ${dict.umbrellaTerms.length}, suspects: ${dict.suspects.length}`);
  } catch (err) {
    console.error(`Dictionary build failed: ${err.message}`);
    process.exit(1);
  }
}
