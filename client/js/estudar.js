// "Estudar" tab: decks, deck options, backup and the review session.

import { openAddCards } from './add-cards.js';
import { $, invoke, dialog, toast, busy, play, stopAudio, windowOpen } from './api.js';
import { deckListHtml, endHtml, hasSubs, nextDeck } from './deck-list.js';
import { openMenu } from './deck-menu.js';
import { oneAtATime } from './anki-view.js';
import { openDeckCards, openCardEdit } from './deck-cards.js';
import { appRow } from './card-rows.js';
import { drawSentence, clickWord, closeWordPop } from './word-pop.js';
import { openWordPhrases } from './word-phrases.js';
import { loadCovers, coverFor, openCover } from './covers.js';
import { coverKey } from './cover-rules.js';
import { progress, progressHtml } from './study-rules.js';

let decks = [];
let editing = null;
let studyDeck = null;
let studyCard = null;
let shownAt = 0;
let answered = 0; // in this session
let undoable = []; // cards answered in this session, latest last
let studyTotal = 0; // the most cards this session had

/** Seconds → "<1min", "10min", "3h", "4d", "2 meses", "1,5 ano". */
function fmtInterval(secs) {
  if (secs < 60) return '<1min';
  if (secs < 3600) return Math.round(secs / 60) + 'min';
  if (secs < 86400) return Math.round(secs / 3600) + 'h';
  const days = secs / 86400;
  if (days < 30) return Math.round(days) + 'd';
  if (days < 365) {
    const m = Math.round(days / 30);
    return m + (m === 1 ? ' mês' : ' meses');
  }
  const y = Math.round((days / 365) * 10) / 10;
  return y.toLocaleString('pt-BR') + (y < 2 ? ' ano' : ' anos');
}

/** A deck as the shared list draws it. */
const forList = (d) => ({ id: d.id, name: d.name, fresh: d.counts.new, learn: d.counts.learning, review: d.counts.review });
const cover = (d) => coverFor(coverKey('app', d.id), d.name);

export async function renderDecks() {
  try {
    [decks] = await Promise.all([invoke('decks'), loadCovers()]);
  } catch (e) {
    return toast(String(e), true);
  }
  $('#deckList').innerHTML = decks.length
    ? deckListHtml(decks.map(forList), cover)
    : '<p class="empty">Nenhum deck ainda. Adicione frases em “Frases” ou toque no + para criar um deck ou importar um .apkg.</p>';
}

function deckMenu(deck) {
  openMenu(deck.name.split('::').join(' › '), [
    { label: 'Ver e organizar os cards', hint: String(deck.counts.total), run: () => openDeckCards({ id: deck.id, name: deck.name, dest: 'app', hasSubs: hasSubs(decks, deck) }, renderDecks) },
    { label: 'Adicionar cards', run: () => openAddCards(deck.name, 'app', renderDecks) },
    { label: 'Trocar a capa', run: () => openCover(coverKey('app', deck.id), deck.name, renderDecks) },
    { label: 'Nome, limites, exportar ou apagar', run: () => openDeckEdit(deck) },
  ]);
}

function openDeckEdit(deck) {
  editing = deck;
  const f = $('#deckEdit');
  f.elements.name.value = deck.name;
  f.elements.new_per_day.value = deck.new_per_day;
  f.elements.reviews_per_day.value = deck.reviews_per_day;
  f.classList.remove('hidden');
  f.scrollIntoView({ block: 'center' });
  f.elements.name.focus();
}

function startStudy(deck) {
  studyDeck = deck;
  studyTotal = 0;
  answered = 0;
  undoable = [];
  $('#studyProgress').innerHTML = '';
  $('#studyDeck').textContent = deck.name;
  $('#deckView').classList.add('hidden');
  $('#studyView').classList.remove('hidden');
  nextCard();
}

/** After cards were added to the deck on screen: show one if the session had run out. */
function refreshStudy() {
  if (!studyDeck) return;
  if (!studyCard) nextCard();
  else renderProgress().catch(() => {});
}

/** The card on screen in the edit window; from there, the whole deck. */
function editCard() {
  if (!studyDeck || !studyCard) return;
  stopAudio();
  closeWordPop();
  const target = { id: studyDeck.id, name: studyDeck.name, dest: 'app', hasSubs: hasSubs(decks, studyDeck) };
  openCardEdit(target, appRow({ ...studyCard, id: studyCard.note_id }), (changed) => changed && redrawCard());
}

/** After an edit: the same card with its new text or, if it left the deck, the next one. */
async function redrawCard() {
  if (!studyDeck) return;
  if (!studyCard) return nextCard();
  const answerShown = !$('#cardBack').classList.contains('hidden');
  try {
    const card = await invoke('reload_card', { deckId: studyDeck.id, cardId: studyCard.card_id });
    if (!card) return nextCard();
    showCard(card);
    if (answerShown) showAnswer({ quiet: true });
  } catch (e) {
    toast(String(e), true);
  }
}

const morePhrases = (word) =>
  openWordPhrases({ word, deck: studyDeck.name, dest: 'app', skip: studyCard?.sentence, done: refreshStudy });

export function leaveStudy() {
  closeWordPop();
  studyDeck = null;
  studyCard = null;
  stopAudio();
  $('#studyView').classList.add('hidden');
  $('#deckView').classList.remove('hidden');
  renderDecks();
}

async function renderProgress() {
  const d = studyDeck && (await invoke('decks')).find((x) => x.id === studyDeck?.id);
  if (!d) return;
  const counts = { fresh: d.counts.new, learn: d.counts.learning, review: d.counts.review };
  studyTotal = progress(studyTotal, counts).total;
  const current = { new: 'new', learning: 'learn', relearning: 'learn', review: 'due' }[studyCard?.state];
  $('#studyProgress').innerHTML = progressHtml(studyTotal, counts, current);
}

async function renderEnd() {
  const mine = studyDeck;
  [decks] = await Promise.all([invoke('decks'), loadCovers()]);
  const deck = decks.find((d) => d.id === mine?.id);
  if (!deck || studyDeck !== mine) return;
  $('#studyDone').innerHTML = endHtml({ deck: forList(deck), answered, next: nextDeck(decks.map(forList), deck.name), cover, canUndo: undoable.length > 0 });
}

async function nextCard() {
  try {
    showCard(await invoke('next_card', { deckId: studyDeck.id }));
  } catch (e) {
    toast(String(e), true);
  }
}

/** Back to the card answered last, its answer already showing, to answer it again. */
const goBack = oneAtATime(async () => {
  const cardId = undoable.at(-1);
  if (!cardId || !studyDeck) return;
  try {
    const card = await invoke('undo_answer', { cardId });
    undoable.pop();
    if (!card) return toast('Esse card não existe mais.', true);
    answered--;
    stopAudio();
    showCard(card);
    showAnswer({ quiet: true });
  } catch (e) {
    toast(String(e), true);
  }
});

function showCard(card) {
  studyCard = card;
  closeWordPop();
  $('#studyBack').disabled = !undoable.length;
  const done = !studyCard;
  $('#studyEdit').disabled = done;
  $('#card').classList.toggle('hidden', done);
  $('#showRow').classList.toggle('hidden', done);
  $('#rateRow').classList.add('hidden');
  $('#studyDone').classList.toggle('hidden', !done);
  renderProgress().catch(() => {});
  if (done) return renderEnd().catch((e) => toast(String(e), true));
  drawSentence($('#cardSentence'), studyCard.tokens, studyCard.sentence).catch(console.error);
  $('#cardTranslation').textContent = studyCard.translation;
  $('#cardNote').textContent = studyCard.note;
  $('#cardBack').classList.add('hidden');
  document.querySelectorAll('.rate').forEach((b) => {
    b.querySelector('small').textContent = fmtInterval(studyCard.intervals[b.dataset.r - 1]);
  });
  shownAt = performance.now();
}

function showAnswer({ quiet = false } = {}) {
  if (!studyCard) return;
  closeWordPop();
  $('#cardBack').classList.remove('hidden');
  $('#showRow').classList.add('hidden');
  $('#rateRow').classList.remove('hidden');
  if (!quiet && $('#autoPlay').checked) $('#cardPlay').click();
}

async function rate(r) {
  if (!studyCard || $('#rateRow').classList.contains('hidden')) return;
  // Cap it so a card left on screen during a break doesn't skew the log.
  const tookMs = Math.min(Math.round(performance.now() - shownAt), 60000);
  const cardId = studyCard.card_id;
  studyCard = null;
  try {
    await invoke('answer_card', { cardId, rating: r, tookMs });
    answered++;
    undoable.push(cardId);
  } catch (e) {
    toast(String(e), true);
  }
  nextCard();
}

async function newDeck() {
  const name = prompt('Nome do deck (use :: para subdecks, ex.: Japonês::Verbos)')?.trim();
  if (!name) return;
  await busy($('#deckNew'), () => invoke('create_deck', { name }));
  renderDecks();
}

const importApkg = () =>
  busy($('#deckNew'), async () => {
    const path = await dialog.open({ multiple: false, filters: [{ name: 'Anki', extensions: ['apkg', 'colpkg'] }] });
    if (!path) return;
    const base = String(path).split(/[\\/]/).pop().replace(/\.\w+$/, '');
    const deck = prompt('Importar para qual deck?', base)?.trim();
    if (!deck) return;
    const r = await invoke('import_apkg', { path, deck });
    toast(`${r.found} notas no arquivo, ${r.added} novas em ${deck}.`);
    renderDecks();
  });

export function init() {
  const byId = (id) => decks.find((d) => d.id === Number(id));
  $('#deckList').addEventListener('click', (e) => {
    if (e.target.closest('[data-study]')) return startStudy(byId(nextDeck(decks.map(forList)).id));
    const row = e.target.closest('.deck-row');
    if (!row) return;
    const deck = byId(row.dataset.id);
    if (e.target.closest('.deck-cover')) openCover(coverKey('app', deck.id), deck.name, renderDecks);
    else if (e.target.closest('.deck-more')) deckMenu(deck);
    else startStudy(deck);
  });
  $('#deckList').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.deck-row')) {
      e.stopPropagation(); // it would also answer the first card
      startStudy(byId(e.target.dataset.id));
    }
  });
  $('#studyDone').addEventListener('click', (e) => {
    if (e.target.closest('[data-undo]')) goBack();
    else if (e.target.closest('[data-stop]')) leaveStudy();
    else if (e.target.closest('[data-next]')) startStudy(byId(nextDeck(decks.map(forList), studyDeck.name).id));
  });
  $('#deckNew').addEventListener('click', () => openMenu('Decks deste app', [
    { label: 'Novo deck', run: newDeck },
    { label: 'Importar .apkg', hint: 'do Anki', run: importApkg },
  ]));

  $('#closeDeckEdit').addEventListener('click', () => $('#deckEdit').classList.add('hidden'));

  $('#deckEdit').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    busy(e.submitter, async () => {
      await invoke('update_deck', {
        deck: {
          id: editing.id,
          name: f.name.value.trim(),
          new_per_day: Number(f.new_per_day.value) || 0,
          reviews_per_day: Number(f.reviews_per_day.value) || 0,
        },
      });
      $('#deckEdit').classList.add('hidden');
      toast('Deck salvo.');
      renderDecks();
    });
  });

  $('#deleteDeck').addEventListener('click', async () => {
    const ok = await dialog.ask(
      `Apagar o deck “${editing.name}” com ${editing.counts.total} cards e todo o histórico? Não dá para desfazer (a não ser por um backup).`,
      { kind: 'warning', okLabel: 'Sim', cancelLabel: 'Não' },
    );
    if (!ok) return;
    await invoke('delete_deck', { id: editing.id }).catch((err) => toast(String(err), true));
    $('#deckEdit').classList.add('hidden');
    renderDecks();
  });

  $('#exportDeck').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const name = editing.name.replace(/[\\/:*?"<>|]+/g, '_') + '.apkg';
      const path = await dialog.save({ defaultPath: name, filters: [{ name: 'Anki', extensions: ['apkg'] }] });
      if (!path) return;
      const n = await invoke('export_deck_apkg', { deckId: editing.id, path, withAudio: $('#deckAudio').checked });
      toast(`${n} cards exportados, com o progresso e o histórico de revisões. Importe no Anki em Arquivo › Importar.`);
    }),
  );

  $('#backupStudy').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const day = new Date().toISOString().slice(0, 10);
      const path = await dialog.save({ defaultPath: `japones-backup-${day}.db`, filters: [{ name: 'Backup', extensions: ['db'] }] });
      if (!path) return;
      await invoke('backup_study', { path });
      toast('Backup salvo.');
    }),
  );

  $('#restoreStudy').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const path = await dialog.open({ multiple: false, filters: [{ name: 'Backup', extensions: ['db'] }] });
      if (!path) return;
      const ok = await dialog.ask('Substituir todos os decks e o histórico deste aparelho pelo backup?', { kind: 'warning', okLabel: 'Sim', cancelLabel: 'Não' });
      if (!ok) return;
      await invoke('restore_study', { path });
      toast('Backup restaurado.');
      renderDecks();
    }),
  );

  $('#leaveStudy').addEventListener('click', leaveStudy);
  $('#showAnswer').addEventListener('click', () => showAnswer());
  $('#studyBack').addEventListener('click', goBack);
  $('#studyAdd').addEventListener('click', () => studyDeck && openAddCards(studyDeck.name, 'app', refreshStudy));
  $('#studyEdit').addEventListener('click', editCard);
  // The card turns with a tap anywhere but on a word, which opens its own box.
  $('#card').addEventListener('click', (e) => {
    if (e.target.closest('button') || !studyCard) return;
    const answered = !$('#cardBack').classList.contains('hidden');
    if (!clickWord(e, e.currentTarget, { answered, more: morePhrases }) && !answered) showAnswer();
  });
  $('#cardPlay').addEventListener('click', (e) => studyCard && play(studyCard.sentence, e.currentTarget));
  $('#autoPlay').addEventListener('change', (e) => {
    try {
      localStorage.setItem('autoPlay', e.target.checked ? '1' : '0');
    } catch {}
  });
  try {
    $('#autoPlay').checked = localStorage.getItem('autoPlay') !== '0';
  } catch {}

  $('#rateRow').addEventListener('click', (e) => {
    const b = e.target.closest('.rate');
    if (b) rate(Number(b.dataset.r));
  });

  document.addEventListener('keydown', (e) => {
    if (!studyDeck || windowOpen() || $('#localStudy').classList.contains('hidden') || e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if ($('#rateRow').classList.contains('hidden')) showAnswer();
      else rate(3);
    } else if (['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key));
    else if (e.key === 'r' || e.key === 'R') $('#cardPlay').click();
    else if (e.key === 'z' || e.key === 'Z') goBack();
    else if (e.key === 'e' || e.key === 'E') {
      e.preventDefault(); // it would be typed in the window
      editCard();
    }
    else if (e.key === 'Escape') leaveStudy();
  });
}
