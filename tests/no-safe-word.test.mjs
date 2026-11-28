import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The app must never tell her a product is "safe". Every file that can put
// text in front of her is checked. The stylesheet is excluded: its only
// match is the CSS function env(safe-area-inset-*), which is never shown.
const files = ['index.html', 'manifest.webmanifest', 'sw.js', 'data/dictionary.json',
  ...readdirSync(new URL('../js', import.meta.url)).map((f) => `js/${f}`)];

test('no user-facing file contains the word "safe"', () => {
  for (const f of files) {
    const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /safe/i, f);
  }
});

test('stylesheet uses "safe" only in env(safe-area-inset-*)', () => {
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css.replace(/env\(safe-area-inset-(top|right|bottom|left)\)/g, ''), /safe/i);
});
