import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plain, speechOf, ankiRow, appRow, filterRows, editable } from './card-rows.js';

const f = (name, value) => ({ name, value });

test('a field reads as plain text', () => {
  assert.equal(plain('<div>足&nbsp;<b>pé</b></div>[sound:a.mp3]'), '足 pé');
  assert.equal(plain(' 保存[ほぞん] 期間[きかん]の'), '保存期間の');
  assert.equal(plain('<ruby>足<rt>あし</rt></ruby> &lt;1&gt;'), '足 <1>');
  assert.equal(plain('食べる [verbo]'), '食べる [verbo]');
});

test('the voice says the Japanese line of a card, not the translation', () => {
  assert.equal(speechOf('終電<hr id=answer>último trem do dia<br><br>しゅうでん'), '終電');
  assert.equal(speechOf('<style>.a{}</style><div class="x">último trem</div><div><ruby>終電<rt>しゅうでん</rt></ruby></div>'), '終電');
  assert.equal(speechOf('só português [sound:a.mp3]'), '');
});

test('the Japanese side comes first, whatever the note type', () => {
  const row = ankiRow({ id: 1, ours: false, fields: [f('Sig', 'pé; perna'), f('Kanji', '足'), f('Kana', 'あし')] });
  assert.deepEqual([row.front, row.back], ['足', 'pé; perna']);
  assert.deepEqual([ankiRow({ id: 1, ours: false, fields: [f('A', 'só texto')] }).front], ['só texto']);
  const ours = ankiRow({ id: 1, ours: true, fields: [f('Word', '猫'), f('Sentence', '猫です。'), f('Translation', 'É um gato.')] });
  assert.deepEqual([ours.front, ours.back], ['猫です。', 'É um gato.']);
});

test('search ignores accents and case, and joins with the filter', () => {
  const rows = [
    { id: 1, ours: false, sentence: false, front: '全国', back: 'Todo o país' },
    { id: 2, ours: true, sentence: true, front: '猫です。', back: 'É um gato.' },
  ];
  const ids = (o) => filterRows(rows, o).map((r) => r.id);
  assert.deepEqual(ids({ query: 'PAIS' }), [1]);
  assert.deepEqual(ids({ kind: 'sentences' }), [2]);
  assert.deepEqual(ids({ kind: 'words' }), [1]);
  assert.deepEqual(ids({ kind: 'ours', query: '全' }), []);
  assert.deepEqual(ids(), [1, 2]);
});

test('our automatic fields are not edited by hand; other note types show everything', () => {
  const ours = { ours: true, fields: [f('Word', 'a'), f('Sentence', 'b'), f('Furigana', 'c'), f('Audio', 'd')] };
  assert.deepEqual(editable(ours).map((x) => x.label), ['Palavra', 'Frase']);
  assert.deepEqual(editable({ ...ours, ours: false }).map((x) => x.label), ['Word', 'Sentence', 'Furigana', 'Audio']);
  assert.equal(editable(appRow({ id: 1, word: '', sentence: 'x', translation: '', note: '' })).length, 4);
});
