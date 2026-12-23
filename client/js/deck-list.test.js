import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today, nextDeck, deckListHtml, endHtml } from './deck-list.js';

const d = (name, fresh = 0, learn = 0, review = 0) => ({ id: name.length, name, fresh, learn, review });
const cover = () => '<c></c>';
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const decks = [d('Escrita', 23, 3, 42), d('Escrita::Kanji', 5), d('Frases'), d('Claude', 0, 0, 5)];

test('subdecks do not count twice', () => {
  assert.equal(today(decks).cards, 73);
  assert.equal(today(decks).decks.length, 2);
});

test('the next deck has cards and is not the one that just ended, nor its parent', () => {
  assert.equal(nextDeck(decks).name, 'Escrita');
  assert.equal(nextDeck(decks, 'Escrita').name, 'Claude');
  assert.equal(nextDeck(decks, 'Escrita::Kanji').name, 'Claude');
  assert.equal(nextDeck([d('Frases')], 'Claude'), null);
});

test('the list puts today first and shows only the counts there are', () => {
  const out = text(deckListHtml(decks, cover));
  assert.match(out, /^73 cards para hoje em 2 decks Estudar Para hoje Escrita 23 novos 3 aprendendo 42 revisão 68/);
  assert.match(out, /Kanji em Escrita 5 novos 5/);
  assert.match(out, /Claude 5 revisão 5 Em dia Frases$/);
  assert.equal(deckListHtml([d('Frases')], cover).includes('deck-hero'), false);
});

test('names are escaped', () => {
  assert.doesNotMatch(deckListHtml([d('<b>x"')], cover), /<b>x/);
});

test('the end of a deck offers the next one, or tells what still comes back today', () => {
  assert.match(text(endHtml({ deck: d('Escrita'), answered: 68, next: decks[3], cover })), /^Escrita em dia Você respondeu 68 cards\. Próximo deck Claude 5 Continuar Parar por aqui$/);
  assert.match(text(endHtml({ deck: d('Escrita', 0, 2), answered: 9, next: null, cover })), /por agora é só 2 cards que você está aprendendo voltam em alguns minutos\. Voltar aos decks$/);
  assert.match(endHtml({ deck: d('Escrita'), answered: 1, next: null, cover, canUndo: true }), /data-undo/);
  assert.doesNotMatch(endHtml({ deck: d('Escrita'), answered: 1, next: null, cover }), /data-undo/);
  assert.match(text(endHtml({ deck: d('Escrita'), answered: 0, next: null, cover })), /Nada para revisar/);
});
