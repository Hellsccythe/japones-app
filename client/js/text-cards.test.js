import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickWord, cardOf } from './text-cards.js';

const e = (base, cls) => ({ base, class: cls, reading: null, gloss: '' });

test('the card word is the first content word, not a particle', () => {
  assert.equal(pickWord([e('は', 'particle'), e('食べる', 'verb'), e('パン', 'noun')], 'x'), '食べる');
  assert.equal(pickWord([e('お', 'other'), e('久しぶり', 'adjective')], 'x'), '久しぶり');
});

test('without a content word, the first entry; without any, the sentence', () => {
  assert.equal(pickWord([e('です', 'auxiliary'), e('か', 'particle')], 'x'), 'です');
  assert.equal(pickWord([], 'おはよう。'), 'おはよう。');
  assert.equal(pickWord(undefined, ' 今日は '), '今日は');
});

test('a card carries the sentence, and the translation once it exists', () => {
  const line = { text: 'パンを食べる。', vocab: [e('パン', 'noun')], translation: 'Como pão.' };
  assert.deepEqual(cardOf(line), { word: 'パン', sentence: 'パンを食べる。', translation: 'Como pão.', note: '' });
  assert.equal(cardOf({ text: 'あ', vocab: [] }).translation, '');
});
