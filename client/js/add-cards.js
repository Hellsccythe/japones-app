// "Adicionar cards" inside a deck: type sentences and they go straight into it,
// in this app's decks or in Anki/AnkiDroid.

import { $, invoke, toast, busy, isAndroid } from './api.js';
import { ankiMessage } from './anki.js';
import { cardOf } from './text-cards.js';
import { pairLines, fillTranslations, glossTranslation } from './add-cards-rules.js';
import { needsAiSetup } from './ia.js';

let target = null; // { deck, dest: 'app' | 'anki', done }

/** Where a blank translation comes from: 'dict' (word meanings, usually English) or 'ia'. */
const trFrom = () => (localStorage.getItem('addCardsTrFrom') === 'ia' ? 'ia' : 'dict');
function showTrFrom() {
  for (const b of $('#addCardsTrFrom').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === trFrom());
}

const close = () => $('#addCards').classList.add('hidden');

/** Opens the window for `deck`; `done()` runs after cards were added. */
export function openAddCards(deck, dest, done = () => {}) {
  target = { deck, dest, done };
  $('#addCardsDeck').textContent = deck;
  $('#addCardsAudioRow').classList.toggle('hidden', dest !== 'anki');
  $('#addCardsText').value = '';
  $('#addCardsTr').value = '';
  showTrFrom();
  $('#addCards').classList.remove('hidden');
  $('#addCardsText').focus();
}

/** Translates the lines left blank, showing the progress on the button. */
async function translateMissing(lines, button) {
  const label = button.textContent;
  try {
    return await fillTranslations(
      lines,
      (text) => invoke('translate_sentence', { text }),
      needsAiSetup,
      (i, n) => (button.textContent = `Traduzindo ${i}/${n}…`),
    );
  } finally {
    button.textContent = label;
  }
}

async function add(button) {
  const lines = pairLines($('#addCardsText').value, $('#addCardsTr').value);
  if (!lines.length) return toast('Escreva pelo menos uma frase em japonês.', true);
  await busy(button, async () => {
    try {
      await Promise.all(lines.map(async (l) => (l.vocab = await invoke('vocabulary', { text: l.text }))));
      const untranslated = trFrom() === 'ia' ? await translateMissing(lines, button) : 0;
      for (const l of lines) if (!l.translation) l.translation = glossTranslation(l.vocab);
      const cards = lines.map(cardOf);
      const { deck, dest, done } = target;
      const added =
        dest === 'app'
          ? await invoke('add_to_deck', { deck, cards })
          : await invoke('send_to_anki', { deck, cards, withAudio: $('#addCardsAudio').checked });
      const skipped = cards.length - added;
      toast(
        `${added} ${added === 1 ? 'card adicionado' : 'cards adicionados'} a ${deck}${isAndroid && dest === 'anki' ? ', no AnkiDroid' : ''}.` +
          (skipped ? ` ${skipped} já ${skipped === 1 ? 'estava' : 'estavam'} lá.` : '') +
          (untranslated ? ` A IA não traduziu ${untranslated === 1 ? '1 frase' : `${untranslated} frases`}; ${untranslated === 1 ? 'ela levou' : 'elas levaram'} o dicionário (veja Ajustes › IA).` : ''),
      );
      close();
      done();
    } catch (err) {
      toast(target.dest === 'app' ? String(err) : ankiMessage(err).text, true);
    }
  });
}

export function init() {
  $('#addCardsClose').addEventListener('click', close);
  $('#addCardsGo').addEventListener('click', (e) => add(e.currentTarget));
  $('#addCardsTrFrom').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    localStorage.setItem('addCardsTrFrom', b.dataset.v);
    showTrFrom();
  });
}
