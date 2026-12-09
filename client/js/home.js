// What the Frases tab shows before the first search; each style has its own.

import { $, invoke, escapeHtml } from './api.js';
import { WORDS, wordOfDay, addRecent } from './style-rules.js';

let searched = false;

const recent = () => {
  try {
    return JSON.parse(localStorage.getItem('recentWords')) ?? [];
  } catch {
    return [];
  }
};

/** A search happened: keep the word and make room for the results. */
export function leaveHome(word) {
  searched = true;
  try {
    localStorage.setItem('recentWords', JSON.stringify(addRecent(recent(), word)));
  } catch {}
  $('#home').innerHTML = '';
}

/** Cards waiting today, in whichever study mode is in use. */
async function dueToday() {
  const sum = (decks, count) => decks.reduce((n, d) => n + count(d), 0);
  try {
    if (localStorage.getItem('studyMode') === 'anki') {
      // Subdecks are already counted in their parent.
      const decks = (await invoke('anki_decks')).filter((d) => !d.name.includes('::'));
      return sum(decks, (d) => d.new + d.learn + d.review);
    }
    return sum(await invoke('decks'), (d) => d.counts.new + d.counts.learning + d.counts.review);
  } catch {
    return null; // no number is better than a wrong one
  }
}

const words = (list) =>
  list
    .map((w) => `<button type="button" data-word="${escapeHtml(w.word)}"><b class="jp">${escapeHtml(w.word)}</b><span>${escapeHtml(w.meaning ?? '')}</span></button>`)
    .join('');

const today = (title) =>
  `<div class="home-today hidden"><div><strong>${title}</strong><span><b id="homeDue"></b> cards para hoje</span></div><button type="button" data-study>Estudar</button></div>`;

function html(style) {
  const some = WORDS.slice(0, 5);
  switch (style) {
    case 'violeta':
      return `<div class="home-hero jp">日本語</div><p class="home-sub">Digite uma palavra e veja frases de verdade</p><div class="home-words chips">${words(some)}</div>`;
    case 'washi': {
      const w = wordOfDay(new Date());
      const again = recent().map((word) => WORDS.find((x) => x.word === word) ?? { word });
      return `<div class="home-stamp jp" aria-hidden="true">学</div><h2 class="jp">今日の言葉</h2><p class="home-sub">palavra do dia</p>
        <button type="button" class="home-wod" data-word="${w.word}"><b class="jp">${w.word}</b><small class="jp">${w.reading}</small><span>${w.meaning}</span></button>
        <p class="home-label">${again.length ? 'Buscar de novo' : 'Experimente'}</p><div class="home-words list">${words(again.length ? again.slice(0, 3) : some.slice(0, 3))}</div>`;
    }
    case 'sakura':
      return `<p class="home-hello jp">こんにちは</p>${today('Seu estudo')}<p class="home-label">Sugestões</p><div class="home-words grid">${words(some.slice(0, 4))}</div>`;
    case 'colorido':
      return `<div class="home-mascot" aria-hidden="true">🦊</div><h2>Que palavra hoje?</h2><div class="home-words chips">${words(some)}</div>${today('🔥 Meta de hoje')}`;
    default:
      return '';
  }
}

export async function renderHome() {
  if (searched) return;
  $('#home').innerHTML = html(document.documentElement.dataset.style);
  if (!$('#home .home-today')) return;
  const due = await dueToday();
  const box = $('#home .home-today');
  if (!box || due === null) return;
  $('#homeDue').textContent = due;
  box.classList.toggle('hidden', !due);
}

export function init() {
  $('#home').addEventListener('click', (e) => {
    if (e.target.closest('[data-study]')) return document.querySelector('.tab[data-tab=estudar]').click();
    const word = e.target.closest('[data-word]');
    if (!word) return;
    $('#word').value = word.dataset.word;
    $('#search').requestSubmit();
  });
  document.querySelector('.tab[data-tab=frases]').addEventListener('click', renderHome);
}
