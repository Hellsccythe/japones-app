// The deck list and the end of a deck, the same for this app's decks and
// Anki's (pure HTML and rules, so node can test it). A deck here is
// `{ id, name, fresh, learn, review }`.

import { escapeHtml } from './render.js';
import { icon } from './icons.js';

export const dueOf = (d) => d.fresh + d.learn + d.review;
const isSub = (d) => d.name.includes('::');
export const hasSubs = (decks, deck) => decks.some((d) => d.name.startsWith(deck.name + '::'));

/** "Pai::Filho" as its last level, with where it is on a small line. */
export function deckNameHtml(name) {
  const levels = name.split('::');
  const leaf = levels.pop();
  return `<span class="deck-name">${escapeHtml(leaf)}</span>${levels.length ? `<small class="deck-in">em ${escapeHtml(levels.join(' › '))}</small>` : ''}`;
}

/** Cards due today and in how many decks; a subdeck's cards are already in its parent. */
export function today(decks) {
  const due = decks.filter((d) => !isSub(d) && dueOf(d));
  return { cards: due.reduce((n, d) => n + dueOf(d), 0), decks: due };
}

/** The deck to go on with after `current` (or to start with): one with cards that isn't part of it. */
export function nextDeck(decks, current = null) {
  return today(decks).decks.find((d) => d.name !== current && !current?.startsWith(d.name + '::')) ?? null;
}

const KINDS = [
  ['new', 'fresh', (n) => (n === 1 ? 'novo' : 'novos')],
  ['learn', 'learn', () => 'aprendendo'],
  ['due', 'review', () => 'revisão'],
];

function rowHtml(d, cover) {
  const n = dueOf(d);
  const kinds = KINDS.filter(([, key]) => d[key]);
  const counts = kinds.map(([cls, key, label]) => `<span class="${cls}"><b>${d[key]}</b> ${label(d[key])}</span>`).join('');
  const bar = kinds.map(([cls, key]) => `<i class="${cls}" style="flex:${d[key]}"></i>`).join('');
  return `<li class="deck-row${n ? '' : ' done'}" data-id="${d.id}" data-deck="${escapeHtml(d.name)}" tabindex="0">
      ${cover(d)}
      <div class="deck-info">${deckNameHtml(d.name)}${n ? `<div class="deck-counts">${counts}</div><div class="deck-bar">${bar}</div>` : ''}</div>
      ${n ? `<span class="deck-due">${n}</span>` : `<span class="deck-ok" title="Em dia">${icon('check', 18)}</span>`}
      <button type="button" class="btn-icon deck-more" title="Opções do deck" aria-label="Opções de ${escapeHtml(d.name)}">${icon('more', 20)}</button>
    </li>`;
}

/** The whole list: today's total, the decks with cards, then the ones up to date. `cover(d)` draws a cover. */
export function deckListHtml(decks, cover) {
  const t = today(decks);
  const section = (title, list) =>
    list.length ? `<h3 class="deck-group">${title}</h3><ul class="deck-list">${list.map((d) => rowHtml(d, cover)).join('')}</ul>` : '';
  const hero = t.cards
    ? `<div class="deck-hero"><b>${t.cards}</b><div>${t.cards === 1 ? 'card' : 'cards'} para hoje<small>em ${t.decks.length} ${t.decks.length === 1 ? 'deck' : 'decks'}</small></div><button type="button" data-study>Estudar</button></div>`
    : '';
  return hero + section('Para hoje', decks.filter(dueOf)) + section('Em dia', decks.filter((d) => !dueOf(d)));
}

/** What shows when a deck runs out: how it went and the next deck, if any. */
export function endHtml({ deck, answered, next, cover, canUndo = false }) {
  const title = escapeHtml(deck.name.split('::').pop());
  const soon = deck.learn;
  const text = soon
    ? `${soon} ${soon === 1 ? 'card que você está aprendendo volta' : 'cards que você está aprendendo voltam'} em alguns minutos.`
    : answered
      ? `Você respondeu ${answered} ${answered === 1 ? 'card' : 'cards'}.`
      : 'Nada para revisar agora.';
  const more = next
    ? `<div class="deck-row next">${cover(next)}<div class="deck-info"><small>Próximo deck</small>${deckNameHtml(next.name)}</div><span class="deck-due">${dueOf(next)}</span></div>
       <button type="button" data-next>Continuar</button><button type="button" class="link" data-stop>Parar por aqui</button>`
    : '<button type="button" data-stop>Voltar aos decks</button>';
  return `<span class="end-mark">${icon('check', 36)}</span><h2>${title}${soon ? ': por agora é só' : ' em dia'}</h2><p>${text}</p>${more}${canUndo ? `<button type="button" class="link" data-undo>${icon('undo', 16)} Mudar a última resposta</button>` : ''}`;
}
