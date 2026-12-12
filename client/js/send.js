// "Enviar" window: where the selected sentences go (this app, Anki, a file),
// then which deck, shown as cards.

import { $, invoke, dialog, toast, busy, escapeHtml, isAndroid } from './api.js';
import { icon } from './icons.js';
import { ankiMessage } from './anki.js';
import { openSection } from './config.js';
import { renderDecks } from './estudar.js';
import { deckChoices } from './decks.js';
import { texts } from './anki-view.js';
import { destinations, needsDeck, resultText, chosenCards, chooseHint } from './send-rules.js';

const say = texts(isAndroid);
let cards = [];
let all = []; // every sentence offered, when the person may untick some
let ticks = [];
let chooser = false;
let where = 'destinations';
let finished = () => {};

const lastDeck = () => {
  try {
    return localStorage.getItem('lastDeck') ?? '';
  } catch {
    return '';
  }
};

function step(title, hint, { back, grid = true, options = true } = {}) {
  $('#sendTitle').textContent = title;
  $('#sendHint').textContent = hint;
  $('#sendBack').classList.toggle('hidden', !back);
  $('#sendBody').className = grid ? 'send-grid' : 'send-plain';
  $('#sendOptions').classList.toggle('hidden', !options);
}

const sentences = () => `${cards.length} ${cards.length === 1 ? 'frase' : 'frases'}`;

function refreshChoose() {
  const n = ticks.filter(Boolean).length;
  $('#sendHint').textContent = chooseHint(n, all.length);
  const go = $('#sendBody [data-go]');
  go.disabled = !n;
  go.querySelector('span').textContent = n ? `Continuar (${n})` : 'Continuar';
  $('#sendBody [data-all]').textContent = n === all.length ? 'Desmarcar todas' : 'Marcar todas';
}

/** The list of sentences, all ticked, before the destination. */
function showChoose() {
  where = 'choose';
  step('Quais frases enviar?', '', { grid: false, options: false });
  $('#sendBody').innerHTML = `<div class="send-lines">${all
    .map((c, i) => `<label class="send-line"><input type="checkbox" data-line="${i}"${ticks[i] ? ' checked' : ''}><span class="jp">${escapeHtml(c.sentence)}</span></label>`)
    .join('')}</div>
    <div class="row"><button type="button" class="secondary" data-all></button><button type="button" data-go><span></span></button></div>`;
  refreshChoose();
}

function showDestinations() {
  where = 'destinations';
  step('Enviar para…', sentences(), { back: chooser });
  $('#sendBody').innerHTML = destinations(isAndroid)
    .map((d) => `<button type="button" class="send-card" data-dest="${d.id}">${icon(d.icon, 22)}<b>${escapeHtml(d.name)}</b><small>${escapeHtml(d.about)}</small></button>`)
    .join('');
}

async function decksOf(dest) {
  if (dest === 'app') return (await invoke('decks')).map((d) => ({ name: d.name, cards: d.counts.total }));
  // AnkiDroid doesn't say how many cards a deck has: show nothing rather than "vazio".
  return (await invoke('anki_decks')).map((d) => ({ name: d.name, cards: isAndroid ? null : d.total }));
}

async function showDecks(dest) {
  const name = destinations(isAndroid).find((d) => d.id === dest).name;
  where = 'decks';
  step(`Deck: ${name}`, 'Toque no deck que vai receber as frases.', { back: true });
  $('#sendBody').innerHTML = '<p class="hint">Carregando os decks…</p>';
  let decks;
  try {
    decks = await decksOf(dest);
  } catch (err) {
    const m = ankiMessage(err);
    const permit = String(err) === 'anki:droid_permission';
    step(`Deck: ${name}`, '', { back: true, grid: false, options: false });
    $('#sendBody').innerHTML = `<p>${escapeHtml(dest === 'app' ? String(err) : m.text)}</p>
      <div class="row">${permit ? '<button type="button" data-permit>Permitir acesso ao AnkiDroid</button>' : '<button type="button" data-retry>Tentar de novo</button>'}
      ${m.help && !permit ? '<button type="button" class="secondary" data-install>Ver como instalar</button>' : ''}</div>`;
    return;
  }
  const last = lastDeck();
  const by = new Map(decks.map((d) => [d.name, d.cards]));
  const cardsHtml = deckChoices([...by.keys()], '')
    .map((n) => `<button type="button" class="send-card deck${n === last ? ' last' : ''}" data-deck="${escapeHtml(n)}"><b>${escapeHtml(n)}</b><small>${[by.get(n) === null ? '' : by.get(n) ? `${by.get(n)} cards` : 'vazio', n === last ? 'último usado' : ''].filter(Boolean).join(' · ') || ' '}</small></button>`)
    .join('');
  $('#sendBody').innerHTML = `${cardsHtml}<button type="button" class="send-card new" data-new>${icon('plus', 22)}<b>Novo deck</b><small>Dê um nome e use</small></button>
    <form id="sendNewDeck" class="send-new hidden"><input id="sendNewDeckName" placeholder="Ex.: Japonês::Verbos" aria-label="Nome do novo deck" autocomplete="off"><button type="submit">Usar</button></form>`;
}

function showDone(dest, added, deck) {
  step('Pronto', '', { grid: false, options: false });
  $('#sendBody').innerHTML = `<p>${escapeHtml(resultText(dest, added, cards.length, deck, isAndroid))}</p>
    <div class="row">${dest === 'anki' ? `<button type="button" class="secondary" data-sync>${icon('refresh', 16)}<span>Sincronizar com o AnkiWeb</span></button>` : ''}
    <button type="button" data-done>Fechar</button></div>`;
}

function close() {
  $('#send').classList.add('hidden');
}

async function toFile(dest) {
  const withAudio = $('#sendAudio').checked;
  if (dest === 'apkg') {
    const path = await dialog.save({ defaultPath: 'japones.apkg', filters: [{ name: 'Anki', extensions: ['apkg'] }] });
    if (!path) return;
    await invoke('export_apkg', { path, cards, withAudio });
    toast('Arquivo .apkg salvo. Importe no Anki em Arquivo › Importar.');
  } else {
    const words = [...new Set(cards.map((c) => c.word))];
    const path = await dialog.save({ defaultPath: words.join('_') + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (!path) return;
    await invoke('export_pdf', { path, title: words.join('・'), cards, furigana: $('#sendFurigana').checked });
    toast('PDF salvo.');
  }
  close();
}

let destination = 'app';

function send(deck, button) {
  return busy(button, async () => {
    try {
      const added =
        destination === 'app'
          ? await invoke('add_to_deck', { deck, cards })
          : await invoke('send_to_anki', { deck, cards, withAudio: $('#sendAudio').checked });
      try {
        localStorage.setItem('lastDeck', deck);
      } catch {}
      if (destination === 'app') renderDecks();
      showDone(destination, added, deck);
    } catch (err) {
      const m = ankiMessage(err);
      const actions = m.help ? [{ label: 'Ver como instalar', run: () => (close(), openSection('anki')) }] : [];
      toast(destination === 'app' ? String(err) : m.text, true, actions);
    }
  });
}

/** `choose`: first a list with every sentence ticked, to untick the ones to leave out. */
export function openSend(selected, done, { choose = false } = {}) {
  all = selected;
  cards = selected;
  ticks = selected.map(() => true);
  chooser = choose;
  finished = done;
  if (choose) showChoose();
  else showDestinations();
  $('#send').classList.remove('hidden');
}

export function init() {
  $('#sendClose').addEventListener('click', close);
  $('#sendBack').addEventListener('click', () => (where === 'decks' ? showDestinations() : showChoose()));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  $('#sendBody').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if ('all' in t.dataset) {
      const every = ticks.every(Boolean);
      ticks = ticks.map(() => !every);
      document.querySelectorAll('#sendBody [data-line]').forEach((box) => (box.checked = !every));
      return refreshChoose();
    }
    if ('go' in t.dataset) {
      cards = chosenCards(all, ticks);
      return showDestinations();
    }
    if (t.dataset.dest) {
      destination = t.dataset.dest;
      return needsDeck(destination) ? showDecks(destination) : busy(t, () => toFile(destination));
    }
    if (t.dataset.deck) return send(t.dataset.deck, t);
    if ('new' in t.dataset) {
      $('#sendNewDeck').classList.toggle('hidden');
      return $('#sendNewDeckName').focus();
    }
    if ('retry' in t.dataset) return showDecks(destination);
    if ('install' in t.dataset) return (close(), openSection('anki'));
    if ('permit' in t.dataset)
      return busy(t, async () => {
        await invoke('anki_permission');
        showDecks(destination);
      });
    if ('sync' in t.dataset)
      return busy(t, async () => {
        try {
          toast(say.syncing);
          await invoke('anki_sync');
          toast(say.synced);
        } catch (err) {
          toast(say.syncFailed + ankiMessage(err).text, true);
        }
      });
    if ('done' in t.dataset) {
      close();
      finished();
    }
  });
  $('#sendBody').addEventListener('change', (e) => {
    if (!('line' in e.target.dataset)) return;
    ticks[Number(e.target.dataset.line)] = e.target.checked;
    refreshChoose();
  });
  $('#sendBody').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#sendNewDeckName').value.trim();
    if (name) send(name, e.submitter ?? e.target.querySelector('button'));
  });
}
