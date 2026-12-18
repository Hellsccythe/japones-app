import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverKey, initialOf, coverHtml, squareCrop } from './cover-rules.js';

test('a cover is filed under the deck id, which stays when the deck is renamed', () => {
  assert.equal(coverKey('app', 3), 'app:3');
  assert.equal(coverKey('anki', 1796663183954), 'anki:1796663183954');
});

test('without a picture the cover shows the first letter of the last name level', () => {
  assert.equal(initialOf('Japonês::frases'), 'F');
  assert.equal(initialOf('  '), '?');
  assert.match(coverHtml('Escrita', ''), /<button[^>]*class="deck-cover"[^>]*>E<\/button>/);
});

test('with a picture the cover shows it, quotes escaped', () => {
  const html = coverHtml('Deck "x"', 'data:image/webp;base64,AA');
  assert.match(html, /<img src="data:image\/webp;base64,AA" alt="">/);
  assert.match(html, /aria-label="Capa do deck Deck &quot;x&quot;"/);
  assert.match(html, /class="deck-cover has-img"/);
});

test('the picture is cut to the centred square of its shorter side', () => {
  assert.deepEqual(squareCrop(400, 200), { x: 100, y: 0, side: 200 });
  assert.deepEqual(squareCrop(300, 500), { x: 0, y: 100, side: 300 });
});
