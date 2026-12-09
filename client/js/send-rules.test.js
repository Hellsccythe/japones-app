import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destinations, needsDeck, resultText } from './send-rules.js';

test('the phone names AnkiDroid, the PC names Anki', () => {
  assert.deepEqual(destinations(false).map((d) => d.id), ['app', 'anki', 'apkg', 'pdf']);
  assert.equal(destinations(false)[1].name, 'Anki');
  assert.equal(destinations(true)[1].name, 'AnkiDroid');
});

test('only the app and Anki ask for a deck', () => {
  assert.deepEqual(['app', 'anki', 'apkg', 'pdf'].map(needsDeck), [true, true, false, false]);
});

test('the result says how many went in and why some did not', () => {
  assert.equal(resultText('app', 3, 3, 'Verbos', false), '3 de 3 cards adicionados a Verbos, neste app.');
  assert.equal(resultText('anki', 2, 3, 'Verbos', false), '2 de 3 cards adicionados a Verbos, no Anki (os outros já estavam lá).');
  assert.equal(resultText('anki', 0, 2, 'Verbos', true), '0 de 2 cards adicionados a Verbos, no AnkiDroid (os outros já estavam lá).');
});
