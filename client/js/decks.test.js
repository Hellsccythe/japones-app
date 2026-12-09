import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deckChoices } from './decks.js';

test('every deck can be picked, whatever the current one is', () => {
  assert.deepEqual(deckChoices(['Verbos', 'Japonês::Frases', 'Árvores'], 'Japonês::Frases'), ['Árvores', 'Japonês::Frases', 'Verbos']);
});

test('a deck just typed is listed even before it exists', () => {
  assert.deepEqual(deckChoices(['Verbos'], 'Japonês'), ['Japonês', 'Verbos']);
  assert.deepEqual(deckChoices([], ''), []);
});
