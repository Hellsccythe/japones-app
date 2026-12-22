import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progress, progressHtml } from './study-rules.js';

const counts = (fresh, learn, review) => ({ fresh, learn, review });

test('what is left goes down against the most cards the session had', () => {
  assert.deepEqual(progress(0, counts(2, 1, 17)), { left: 20, total: 20, percent: 0 });
  assert.deepEqual(progress(20, counts(2, 1, 6)), { left: 9, total: 20, percent: 55 });
  assert.deepEqual(progress(20, counts(0, 0, 0)), { left: 0, total: 20, percent: 100 });
});

test('adding cards in the middle grows the total', () => {
  assert.equal(progress(20, counts(25, 0, 0)).total, 25);
  assert.equal(progress(0, counts(0, 0, 0)).percent, 100);
});

test('the text agrees in number and marks the kind of the card on screen', () => {
  const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(text(progressHtml(20, counts(2, 1, 6))), 'Faltam 9 de 20 2 novos 1 aprendendo 6 revisão');
  assert.equal(text(progressHtml(20, counts(1, 0, 0))), 'Falta 1 de 20 1 novo 0 aprendendo 0 revisão');
  assert.match(progressHtml(20, counts(2, 1, 6), 'due'), /class="due cur">6/);
});
