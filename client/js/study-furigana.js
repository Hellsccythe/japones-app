// The furigana button of the review: one choice for every card, in this app's
// decks and in Anki's, kept until it's changed.

import { $, windowOpen } from './api.js';

const KEY = 'studyFurigana';
let on = true;
const listeners = [];

export const furiganaOn = () => on;
/** `fn()` runs when the choice changes, for what CSS alone can't redraw. */
export const onFuriganaChange = (fn) => listeners.push(fn);

function paint() {
  $('#tab-estudar').classList.toggle('no-furigana', !on);
  document.querySelectorAll('.furi-btn').forEach((b) => {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.title = `${on ? 'Esconder' : 'Mostrar'} a furigana (F)`;
  });
}

function toggle() {
  on = !on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {}
  paint();
  listeners.forEach((fn) => fn());
}

export function init() {
  try {
    on = localStorage.getItem(KEY) !== '0';
  } catch {}
  document.querySelectorAll('.furi-btn').forEach((b) => b.addEventListener('click', toggle));
  document.addEventListener('keydown', (e) => {
    const studying = document.querySelector('#tab-estudar.active .study:not(.hidden)');
    if (!studying || windowOpen() || e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'f' || e.key === 'F') toggle();
  });
  paint();
}
