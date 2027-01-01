// "Mais frases com …": sentences with a word of the card, added to the deck being
// studied with one tap, without leaving the review.

import { $, invoke, toast, busy, escapeHtml, play } from './api.js';
import { ankiMessage } from './anki.js';
import { glossTranslation } from './add-cards-rules.js';
import { icon } from './icons.js';
import { tokensHtml } from './render.js';
import { ensureReady } from './setup.js';

const STEP = 10; // sentences at a time
const AI_STEP = 3;

let now = null; // { word, deck, dest: 'app' | 'anki', skip, done, asked, added }
let list = [];

const row = (ex, i) => `<article class="ex" data-i="${i}">
    <div class="sentence jp">${tokensHtml(ex.tokens)}</div>
    <input class="translation" value="${escapeHtml(ex.translation)}" placeholder="(sem tradução: digite uma ou vai a do dicionário)" aria-label="Tradução">
    <div class="ex-actions">
      <button type="button" class="btn-icon play" title="Ouvir" aria-label="Ouvir">${icon('volume')}</button>
      <span class="tag muted">${ex.source.kind === 'tatoeba' ? 'Tatoeba' : 'IA'}</span>
      <span class="grow"></span>
      <button type="button" class="secondary add">${icon('plus', 16)}<span>Adicionar</span></button>
    </div>
  </article>`;

/** Puts the new sentences at the end of the list. */
function append(found) {
  const known = new Set([now.skip, ...list.map((ex) => ex.japanese)]);
  const fresh = found.filter((ex) => !known.has(ex.japanese)).map((ex) => ({ ...ex, translation: ex.translation ?? '' }));
  const from = list.length;
  list.push(...fresh);
  $('#wordPhrasesList').insertAdjacentHTML('beforeend', fresh.map((ex, i) => row(ex, from + i)).join(''));
  return fresh.length;
}

async function loadMore() {
  const mine = now;
  mine.asked += STEP;
  // One more than wanted: the sentence of the card itself is left out.
  const found = await invoke('corpus_examples', { word: mine.word, count: mine.asked + 1 });
  if (now !== mine) return;
  append(found);
  $('#wordPhrasesMore').classList.toggle('hidden', found.length <= mine.asked);
  $('#wordPhrasesNone').classList.toggle('hidden', list.length > 0);
}

/** `skip`: the sentence already on screen. `done()` runs on closing if cards were added. */
export async function openWordPhrases({ word, deck, dest, skip = '', done = () => {} }) {
  now = { word, deck, dest, skip, done, asked: 0, added: 0 };
  list = [];
  $('#wordPhrasesWord').textContent = word;
  $('#wordPhrasesDeck').textContent = deck.split('::').join(' › ');
  $('#wordPhrasesList').innerHTML = '';
  $('#wordPhrasesNone').classList.add('hidden');
  $('#wordPhrasesMore').classList.add('hidden');
  $('#wordPhrasesAudioRow').classList.toggle('hidden', dest !== 'anki');
  const mine = now;
  if (!(await ensureReady('frases')) || now !== mine) return;
  $('#wordPhrases').classList.remove('hidden');
  await loadMore().catch((err) => toast(String(err), true));
}

function close() {
  const { added, done } = now;
  $('#wordPhrases').classList.add('hidden');
  now = null;
  if (added) done();
}

async function add(button) {
  const ex = list[button.closest('.ex').dataset.i];
  const { word, deck, dest } = now;
  const mine = now;
  let added;
  await busy(button, async () => {
    try {
      const translation = ex.translation.trim() || glossTranslation(await invoke('vocabulary', { text: ex.japanese }));
      const cards = [{ word, sentence: ex.japanese, translation, note: ex.note ?? '' }];
      added =
        dest === 'app'
          ? await invoke('add_to_deck', { deck, cards })
          : await invoke('send_to_anki', { deck, cards, withAudio: $('#wordPhrasesAudio').checked });
    } catch (err) {
      toast(dest === 'app' ? String(err) : ankiMessage(err).text, true);
    }
  });
  if (added === undefined) return;
  mine.added += added;
  button.disabled = true;
  button.classList.add('done');
  button.innerHTML = `${icon('check', 16)}<span>${added ? 'Adicionada' : 'Já tinha'}</span>`;
}

export function init() {
  $('#wordPhrasesClose').addEventListener('click', close);
  $('#wordPhrasesMore').addEventListener('click', (e) => busy(e.currentTarget, loadMore));
  $('#wordPhrasesAi').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const mine = now;
      if (!(await ensureReady('ia')) || now !== mine) return;
      const found = await invoke('generated_examples', { word: mine.word, count: AI_STEP });
      if (now !== mine) return;
      const n = append(found);
      $('#wordPhrasesNone').classList.toggle('hidden', list.length > 0);
      if (!n) return toast('A IA só trouxe frases que já estão aqui. Tente de novo.');
      $('#wordPhrasesList').children[list.length - n].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 'Gerando…'),
  );
  $('#wordPhrasesList').addEventListener('input', (e) => {
    if (e.target.matches('.translation')) list[e.target.closest('.ex').dataset.i].translation = e.target.value;
  });
  $('#wordPhrasesList').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.matches('.play')) ensureReady('voz').then((ok) => ok && play(list[b.closest('.ex').dataset.i].japanese, b));
    else if (b?.matches('.add')) add(b);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !now || $('#wordPhrases').classList.contains('hidden')) return;
    e.stopPropagation(); // the review underneath leaves on Esc
    close();
  }, true);
}
