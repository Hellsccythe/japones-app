import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectedWord, phraseAt, lineAround, searchWord } from './word-rules.js';

test('a selection is a word only if Japanese and short', () => {
  assert.equal(selectedWord(' 笑おう。\n'), '笑おう');
  assert.equal(selectedWord('ela tentou'), '');
  assert.equal(selectedWord('。'), '');
  assert.equal(selectedWord('あ'.repeat(31)), '');
  assert.equal(selectedWord(null), '');
});

const tokens = ['彼女', 'は', '笑お', 'う', '。'].map((surface) => ({ surface }));
const phrases = [{ start: 0, end: 2, surface: '彼女は', base: '彼女' }, { start: 2, end: 4, surface: '笑おう', base: '笑う' }];

test('finds the phrase under a character, over spaces the analyzer dropped', () => {
  assert.equal(phraseAt('彼女は笑おう。', tokens, phrases, 4).base, '笑う');
  assert.equal(phraseAt('彼女は 笑おう。', tokens, phrases, 4).base, '笑う');
  assert.equal(phraseAt('彼女は笑おう。', tokens, phrases, 2).base, '彼女');
  assert.equal(phraseAt('彼女は笑おう。', tokens, phrases, 6), null); // the 。
});

test('takes the line that was clicked', () => {
  assert.deepEqual(lineAround('一\n二三\n四', 3), { line: '二三', offset: 1 });
  assert.deepEqual(lineAround('一二', 0), { line: '一二', offset: 0 });
});

test('searches the dictionary form', () => {
  assert.equal(searchWord(phrases[1]), '笑う');
  assert.equal(searchWord({ base: '', surface: 'のです' }), 'のです');
});
