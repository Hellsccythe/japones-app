import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialMode, rateButtons, easeForKey, frameDoc, oneAtATime } from './anki-view.js';

test('mode is remembered, and the phone stays local', () => {
  assert.equal(initialMode(null, false), 'local');
  assert.equal(initialMode('anki', false), 'anki');
  assert.equal(initialMode('anki', true), 'local');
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
