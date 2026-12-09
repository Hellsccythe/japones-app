import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, styleOf, themeFor, deckShare, WORDS, wordOfDay, addRecent, demoHtml } from './style-rules.js';

test('there are the classic look and the four new ones', () => {
  assert.deepEqual(STYLES.map((s) => s.id), ['classico', 'violeta', 'washi', 'sakura', 'colorido']);
  assert.equal(styleOf(''), 'classico');
  assert.equal(styleOf('inexistente'), 'classico');
  assert.equal(styleOf('washi'), 'washi');
});

test('only the classic style follows the light/dark setting', () => {
  assert.equal(themeFor('classico', 'system'), 'system');
  assert.equal(themeFor('classico', 'light'), 'light');
  assert.equal(themeFor('violeta', 'light'), 'dark');
  assert.equal(themeFor('washi', 'dark'), 'light');
  assert.equal(themeFor('sakura', 'system'), 'dark');
  assert.equal(themeFor('colorido', 'dark'), 'light');
});

test('a deck bar splits new, learning and review', () => {
  assert.deepEqual(deckShare(1, 1, 2), { total: 4, p1: 25, p2: 50 });
  assert.deepEqual(deckShare(0, 0, 0), { total: 0, p1: 0, p2: 0 });
});

test('the word of the day changes with the day, not within it', () => {
  const morning = wordOfDay(new Date(2026, 11, 8, 0, 5));
  assert.equal(wordOfDay(new Date(2026, 11, 8, 23, 55)), morning);
  assert.notEqual(wordOfDay(new Date(2026, 11, 9, 0, 5)), morning);
  assert.ok(WORDS.every((w) => w.word && w.reading && w.meaning));
});

test('recent searches keep the newest first, without repeats', () => {
  assert.deepEqual(addRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepEqual(addRecent(['a', 'b', 'c', 'd', 'e'], 'f'), ['f', 'a', 'b', 'c', 'd']);
  assert.deepEqual(addRecent([], ''), []);
});

test('each preview shows a deck and the answer buttons, each in its own way', () => {
  const demos = STYLES.map((s) => demoHtml(s.id));
  for (const demo of demos) {
    for (const part of ['Escrita', 'Errei', 'Difícil', 'Bom', 'Fácil']) assert.ok(demo.includes(part), part);
  }
  assert.equal(new Set(demos).size, STYLES.length);
});
