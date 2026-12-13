// What the Frases tab shows before the first search; each style has its own.

import { $, invoke, escapeHtml, busy } from './api.js';
import { wordRuby, vocabHtml, legendHtml } from './render.js';
import { cardOf } from './text-cards.js';
import { openSend } from './send.js';
import { icon } from './icons.js';
import { WORDS, wordOfDay, addRecent } from './style-rules.js';

let searched = false;

/** The Washi home title, a phrase of its own: tap it for its details. */
const TITLE = { text: '今日の言葉', translation: 'palavra do dia' };
/** Meanings for the title's words when the dictionary is not downloaded yet. */
const TITLE_GLOSS = { 今日: 'hoje', の: 'de (posse)', 言葉: 'palavra' };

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
      return `<div class="home-stamp jp" aria-hidden="true">学</div><h2><button type="button" class="home-title" data-title aria-expanded="false" title="Detalhes"><b class="jp">${TITLE.text}</b></button></h2><p class="home-sub">palavra do dia</p><div id="homeDetails" class="vocab home-detail hidden"></div>
        <button type="button" class="home-wod" data-word="${w.word}"><b class="jp">${w.word}</b><span>${w.meaning}</span><em>${icon('search', 16)}Ver frases com esta palavra</em></button>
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

/** Readings over the kanji of every word on screen (the analyzer is built in). */
function addFurigana() {
  document.querySelectorAll('#home [data-word] b.jp, #home [data-title] b.jp').forEach(async (b) => {
    try {
      const html = wordRuby((await invoke('furigana', { text: b.textContent })).tokens);
      if (b.isConnected) b.innerHTML = html;
    } catch {} // the word without readings is still fine
  });
}

const detailsHtml = (line) => `
  <div class="t-tr">${escapeHtml(line.translation)}</div>
  <div class="vocab-head"><strong>Estrutura</strong></div>
  <div class="v-grid">${vocabHtml(line.vocab)}</div>
  <div class="legend">${legendHtml()}</div>
  <div class="row home-detail-actions">
    <button type="button" data-more>${icon('search', 16)}<span>Mais frases assim</span></button>
    <button type="button" class="secondary" data-send>${icon('upload', 16)}<span>Enviar</span></button>
  </div>`;

/** Opens or closes the title's details: translation, words and what to do with it. */
async function toggleTitle(btn) {
  const box = $('#homeDetails');
  const open = box.classList.contains('hidden');
  if (open && !TITLE.vocab) {
    await busy(btn, async () => {
      const vocab = await invoke('vocabulary', { text: TITLE.text });
      TITLE.vocab = vocab.map((e) => ({ ...e, gloss: e.gloss || TITLE_GLOSS[e.base] || e.gloss }));
    });
    if (!TITLE.vocab) return;
  }
  if (open) box.innerHTML = detailsHtml(TITLE);
  box.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', String(open));
}

export async function renderHome() {
  if (searched) return;
  $('#home').innerHTML = html(document.documentElement.dataset.style);
  addFurigana();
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
    const title = e.target.closest('[data-title]');
    if (title) return toggleTitle(title);
    if (e.target.closest('[data-send]')) return openSend([cardOf(TITLE)], () => {});
    if (e.target.closest('[data-more]')) {
      $('#word').value = TITLE.text;
      return $('#search').requestSubmit();
    }
    const word = e.target.closest('[data-word]');
    if (!word) return;
    $('#word').value = word.dataset.word;
    $('#search').requestSubmit();
  });
  document.querySelector('.tab[data-tab=frases]').addEventListener('click', renderHome);
}

/** Back from the search results to the home screen. */
export function showHome() {
  searched = false;
  $('#examples').innerHTML = '';
  $('#word').value = '';
  renderHome();
}
