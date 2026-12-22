import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentenceHtml, translationHtml, popHtml, phraseRowsHtml, copyEntries } from './phrase-view.js';

const tok = (surface, cls) => ({ surface, class: cls, segments: [{ text: surface }] });
const tokens = [tok('まだ', 'adjective'), tok('決まっ', 'verb'), tok('て', 'particle'), tok('い', 'verb'), tok('ない', 'auxiliary'), tok('。', 'other')];
const phrase = (o) => ({ reading: null, base_reading: null, inflected: false, gloss: '', notes: [], ...o });
const phrases = [
  phrase({ start: 0, end: 1, surface: 'まだ', class: 'adjective', base: 'まだ', gloss: 'still' }),
  phrase({
    start: 1, end: 5, surface: '決まっていない', class: 'verb', base: '決まる', base_reading: 'きまる', reading: 'きまっていない',
    inflected: true, gloss: 'to be decided', notes: [{ text: 'ない', meaning: 'negação' }],
  }),
];

test('the sentence keeps every token, with each word in one tappable span', () => {
  const html = sentenceHtml(tokens, phrases);
  assert.equal(html.replace(/<[^>]+>/g, ''), 'まだ決まっていない。');
  assert.equal(html.match(/class="ph"/g).length, 2);
  assert.match(html, /data-k="1"><span class="w w-verb">決まっ/);
});

test('the translation takes the color of the word each piece stands for', () => {
  const html = translationHtml(
    [{ text: 'Ainda', phrase: 0 }, { text: ' ', phrase: null }, { text: 'não <me> decidi', phrase: 1 }, { text: '.', phrase: 9 }],
    phrases,
  );
  assert.match(html, /class="ph w w-adjective" data-k="0">Ainda</);
  assert.match(html, /class="ph w w-verb" data-k="1">não &lt;me&gt; decidi</);
  assert.match(html, /<span>\.<\/span>$/);
});

test('the box says what the word means here and where it comes from', () => {
  const html = popHtml(phrases[1], 'não está decidido').replace(/<[^>]+>/g, '');
  assert.equal(html, '決まっていない = não está decididovem de 決まる (きまる)dicionário: to be decided');
  // Before the AI answers, the dictionary and the grammar are already there.
  assert.match(popHtml(phrases[1], '').replace(/<[^>]+>/g, ''), /^決まっていないvem de.*ない negaçãodicionário: to be decided$/);
});

test('details have one row per word, with or without the AI meaning', () => {
  const html = phraseRowsHtml(tokens, phrases, ['ainda', '']);
  assert.equal(html.match(/class="ph-row"/g).length, 2);
  assert.equal(html.match(/ph-meaning/g).length, 1);
  assert.match(phraseRowsHtml([], []), /Nenhuma palavra/);
});

test('copy prefers the meaning in the sentence, then the dictionary, then the grammar', () => {
  const grammar = phrase({ start: 0, end: 1, surface: 'のです', class: 'noun', base: '', notes: [{ text: 'のです', meaning: 'explica' }] });
  assert.deepEqual(copyEntries([...phrases, grammar], ['ainda']).map((e) => e.gloss), ['ainda', 'to be decided', 'explica']);
});
