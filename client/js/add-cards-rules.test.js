import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairLines, fillTranslations, glossTranslation } from './add-cards-rules.js';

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

test('blank translations are filled in, typed ones are kept', async () => {
  const lines = [{ text: 'a', translation: 'typed' }, { text: 'b', translation: '' }];
  const asked = [];
  const left = await fillTranslations(lines, async (t) => (asked.push(t), ` tr-${t} `), () => false);
  assert.deepEqual(asked, ['b']);
  assert.deepEqual(lines.map((l) => l.translation), ['typed', 'tr-b']);
  assert.equal(left, 0);
});

test('a failed line stays blank and the rest still get translated', async () => {
  const lines = [{ text: 'a', translation: '' }, { text: 'b', translation: '' }];
  const left = await fillTranslations(lines, async (t) => { if (t === 'a') throw new Error('timeout'); return 'ok'; }, () => false);
  assert.deepEqual(lines.map((l) => l.translation), ['', 'ok']);
  assert.equal(left, 1);
});

test('stops asking once the AI says it is off', async () => {
  const lines = [{ text: 'a', translation: '' }, { text: 'b', translation: '' }];
  let calls = 0;
  const left = await fillTranslations(lines, async () => { calls++; throw new Error('ia:off'); }, (e) => /ia:off/.test(e));
  assert.equal(calls, 1);
  assert.equal(left, 2);
});

test('the dictionary translation lists the meaning of each word, skipping particles and endings', () => {
  const vocab = [
    { base: '久しぶり', class: 'noun', gloss: 'long time (no see)' },
    { base: 'です', class: 'auxiliary', gloss: 'be' },
    { base: 'お', class: 'other', gloss: '' },
    { base: 'が', class: 'particle', gloss: 'but' },
    { base: '元気', class: 'adjective', gloss: 'healthy' },
  ];
  assert.equal(glossTranslation(vocab), '久しぶり: long time (no see) · 元気: healthy');
  assert.equal(glossTranslation([]), '');
  assert.equal(glossTranslation(undefined), '');
});
