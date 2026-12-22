// A small menu that comes up from the bottom: a title and a few choices.

import { $, escapeHtml } from './api.js';

let items = [];
const close = () => $('#deckMenu').classList.add('hidden');

/** `choices`: `[{ label, hint, run }]`. */
export function openMenu(title, choices) {
  items = choices;
  $('#deckMenuTitle').textContent = title;
  $('#deckMenuList').innerHTML = choices
    .map((c, i) => `<button type="button" data-i="${i}"><span>${escapeHtml(c.label)}</span>${c.hint ? `<small>${escapeHtml(c.hint)}</small>` : ''}</button>`)
    .join('');
  $('#deckMenu').classList.remove('hidden');
}

export function init() {
  $('#deckMenuClose').addEventListener('click', close);
  $('#deckMenu').addEventListener('click', (e) => {
    if (e.target.id === 'deckMenu') return close();
    const b = e.target.closest('[data-i]');
    if (!b) return;
    close();
    items[b.dataset.i].run();
  });
}
