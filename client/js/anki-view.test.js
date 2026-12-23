import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialMode, rateButtons, easeForKey, frameDoc, oneAtATime, latest, texts, syncRetryIn, audioType } from './anki-view.js';

test('mode is remembered, on the PC and on the phone', () => {
  assert.equal(initialMode(null), 'local');
  assert.equal(initialMode('anki'), 'anki');
});

test('the phone only says it asked AnkiDroid to sync', () => {
  assert.match(texts(true).synced, /Pedi ao AnkiDroid/);
  assert.doesNotMatch(texts(true).synced, /^Sincronizado/);
  assert.match(texts(true).hint, /AnkiDroid/);
  assert.match(texts(true).syncFailed, /AnkiDroid/);
  assert.equal(texts(false).synced, 'Sincronizado com o AnkiWeb.');
});

test('button names follow how many Anki offers', () => {
  const names = (n) => rateButtons(Array.from({ length: n }, (_, i) => ({ ease: i + 1, label: 'x' }))).map((r) => r.name);
  assert.deepEqual(names(2), ['Errei', 'Bom']);
  assert.deepEqual(names(3), ['Errei', 'Bom', 'Fácil']);
  assert.deepEqual(names(4), ['Errei', 'Difícil', 'Bom', 'Fácil']);
});

test('buttons keep the ease and interval, with the local study colors', () => {
  const [again, good] = rateButtons([{ ease: 1, label: '<1m' }, { ease: 2, label: '4d' }]);
  assert.deepEqual(again, { ease: 1, name: 'Errei', label: '<1m', cls: 'again' });
  assert.deepEqual(good, { ease: 2, name: 'Bom', label: '4d', cls: 'good' });
});

test('space answers "Bom" and digits only what is offered', () => {
  const two = [{ ease: 1 }, { ease: 2 }];
  const four = [1, 2, 3, 4].map((ease) => ({ ease }));
  assert.equal(easeForKey(' ', two), 2);
  assert.equal(easeForKey('Enter', four), 3);
  assert.equal(easeForKey('1', four), 1);
  assert.equal(easeForKey('4', two), null);
  assert.equal(easeForKey('x', four), null);
});

test('the frame blocks remote loads and drops sound tags', () => {
  const doc = frameDoc('.card{color:red}', '<b>oi</b> [sound:a.mp3][anki:play:q:0]');
  assert.match(doc, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.match(doc, /\.card\{color:red\}/);
  assert.match(doc, /<body class="card"><b>oi<\/b>/);
  assert.doesNotMatch(doc, /\[sound:|\[anki:play/);
});

test('without furigana the readings are hidden, whatever the card says', () => {
  assert.doesNotMatch(frameDoc('', '<ruby>猫<rt>ねこ</rt></ruby>'), /rt,rp/);
  assert.match(frameDoc('rt{display:block}', '猫', { furigana: false }), /rt\{display:block\} rt,rp\{display:none!important\}<\/style>/);
});

test('sounds of any common format get their type', () => {
  assert.deepEqual(['a.MP3', 'b.c.ogg', 'd.wav', 'e'].map(audioType), ['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/wav']);
});

test('a double press answers once, and the next press works again', async () => {
  let calls = 0;
  let release;
  const f = oneAtATime(() => {
    calls++;
    return new Promise((r) => (release = r));
  });
  const first = f();
  f();
  release();
  await first;
  assert.equal(calls, 1);
  const second = f();
  release();
  await second;
  assert.equal(calls, 2);
});

test('only the newest request may open its session', () => {
  const claim = latest();
  const first = claim.take();
  const second = claim.take();
  assert.equal(first(), false);
  assert.equal(second(), true);
  claim.drop(); // the person left the screen while it was loading
  assert.equal(second(), false);
});

test('a card cannot send the frame to another page', () => {
  const doc = frameDoc('', [
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
    '<<meta>meta http-equiv=refresh content="0;url=https://evil.example">',
    '<base href=https://evil.example><link rel=prefetch href="https://evil.example">',
    "<a href='https://evil.example'>um</a><a/href=https://evil.example>dois</a>",
    '<svg><a xlink:href="https://evil.example">tres</a></svg>',
  ].join(''));
  assert.equal(doc.match(/<meta/g).length, 2); // only ours: charset and policy
  assert.doesNotMatch(doc, /<base|<link|href\s*=/i);
  for (const text of ['um', 'dois', 'tres']) assert.ok(doc.includes(text));
});

test('a second sync request soon after the first is asked again once AnkiDroid accepts it', () => {
  assert.equal(syncRetryIn(null, 1000), 0);
  assert.equal(syncRetryIn(0, 30_000), 93_000);
  assert.equal(syncRetryIn(0, 123_000), 0);
  assert.equal(syncRetryIn(0, 500_000), 0);
});
