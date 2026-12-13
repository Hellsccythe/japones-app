import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairLines } from './add-cards-rules.js';

test('one sentence per line, with the translation on the same line number', () => {
  assert.deepEqual(pairLines('猫です。\n\n 水を飲む。 ', 'É um gato.\n\nBebo água.'), [
    { text: '猫です。', translation: 'É um gato.' },
    { text: '水を飲む。', translation: 'Bebo água.' },
  ]);
});

test('translations are optional', () => {
  assert.deepEqual(pairLines('猫です。\n水を飲む。', ''), [
    { text: '猫です。', translation: '' },
    { text: '水を飲む。', translation: '' },
  ]);
});

test('nothing typed gives no cards', () => {
  assert.deepEqual(pairLines('  \n ', 'algo'), []);
});
