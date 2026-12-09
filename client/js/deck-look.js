// What the deck lists carry for the styles that draw them as cards.

import { escapeHtml } from './api.js';
import { deckShare } from './style-rules.js';

/** Attributes of a deck row: its initial and where its bar changes color. */
export function rowLook(name, fresh, learn, review) {
  const { total, p1, p2 } = deckShare(fresh, learn, review);
  const initial = [...(name.split('::').pop().trim() || '?')][0].toUpperCase();
  return `data-initial="${escapeHtml(initial)}" class="${total ? '' : 'done'}" style="--p1:${p1}%;--p2:${p2}%"`;
}

/** The day's totals above the list (subdecks are inside their parent). */
export function summaryHtml(decks) {
  const top = decks.filter((d) => !d.name.includes('::'));
  const [fresh, learn, review] = ['new', 'learn', 'review'].map((k) => top.reduce((n, d) => n + d[k], 0));
  const { total, p1, p2 } = deckShare(fresh, learn, review);
  if (!total) return '';
  return `<div class="ring" style="--p1:${p1}%;--p2:${p2}%"><b>${total}</b></div><div><b>cards hoje</b><span>${fresh} novos · ${learn} aprendendo · ${review} revisão</span></div>`;
}
