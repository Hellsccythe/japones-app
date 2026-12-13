// "Adicionar cards" inside a deck: type sentences and they go straight into it,
// in this app's decks or in Anki/AnkiDroid.

import { $, invoke, toast, busy, isAndroid } from './api.js';
import { ankiMessage } from './anki.js';
import { cardOf } from './text-cards.js';
import { pairLines } from './add-cards-rules.js';

let target = null; // { deck, dest: 'app' | 'anki', done }

const close = () => $('#addCards').classList.add('hidden');

/** Opens the window for `deck`; `done()` runs after cards were added. */
export function openAddCards(deck, dest, done = () => {}) {
  target = { deck, dest, done };
  $('#addCardsDeck').textContent = deck;
  $('#addCardsAudioRow').classList.toggle('hidden', dest !== 'anki');
  $('#addCardsText').value = '';
  $('#addCardsTr').value = '';
  $('#addCards').classList.remove('hidden');
  $('#addCardsText').focus();
}

async function add(button) {
  const lines = pairLines($('#addCardsText').value, $('#addCardsTr').value);
  if (!lines.length) return toast('Escreva pelo menos uma frase em japonês.', true);
  await busy(button, async () => {
    try {
      await Promise.all(lines.map(async (l) => (l.vocab = await invoke('vocabulary', { text: l.text }))));
      const cards = lines.map(cardOf);
      const { deck, dest, done } = target;
      const added =
        dest === 'app'
          ? await invoke('add_to_deck', { deck, cards })
          : await invoke('send_to_anki', { deck, cards, withAudio: $('#addCardsAudio').checked });
      const skipped = cards.length - added;
      toast(
        `${added} ${added === 1 ? 'card adicionado' : 'cards adicionados'} a ${deck}${isAndroid && dest === 'anki' ? ', no AnkiDroid' : ''}.` +
          (skipped ? ` ${skipped} já ${skipped === 1 ? 'estava' : 'estavam'} lá.` : ''),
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
}
