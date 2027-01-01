// "No Anki" mode of the Estudar tab: the decks of a running Anki (PC) or of
// AnkiDroid (phone), reviewed here and recorded there. They sync with AnkiWeb.

import { openAddCards } from './add-cards.js';
import { $, invoke, toast, busy, escapeHtml, play, playUrl, stopAudio, isAndroid, windowOpen } from './api.js';
import { ankiMessage } from './anki.js';
import { initialMode, rateButtons, easeForKey, frameDoc, oneAtATime, latest, texts, syncRetryIn, audioType } from './anki-view.js';
import { openSection } from './config.js';
import { deckListHtml, endHtml, hasSubs, nextDeck } from './deck-list.js';
import { openMenu } from './deck-menu.js';
import { openDeckCards, openCardEdit } from './deck-cards.js';
import { drawSentence, clickWord, closeWordPop, watchFrame } from './word-pop.js';
import { openWordPhrases } from './word-phrases.js';
import { loadCovers, coverFor, openCover } from './covers.js';
import { coverKey } from './cover-rules.js';
import { leaveStudy } from './estudar.js';
import { ankiRow, speechOf } from './card-rows.js';
import { ensureReady } from './setup.js';
import { progress, progressHtml } from './study-rules.js';
import { furiganaOn, onFuriganaChange } from './study-furigana.js';

let session = null; // { deck, answered, undoable, total } of the review on screen
let card = null;
let shown = false; // is the answer on screen?
let pending = Promise.resolve();
const opening = latest(); // a deck still loading must not open after the person moved on
const say = texts(isAndroid);

const errorToast = (err, prefix = '') => {
  const m = ankiMessage(err);
  const actions = m.help ? [{ label: 'Ver como instalar', run: () => openSection('anki') }] : [];
  toast(prefix + m.text, true, actions);
};

/** A deck as the shared list draws it. */
const forList = (d) => ({ id: d.id, name: d.name, fresh: d.new, learn: d.learn, review: d.review });
const cover = (d) => coverFor(coverKey('anki', d.id), d.name);
let decks = [];

async function fetchDecks() {
  const [list] = await Promise.all([invoke('anki_decks'), loadCovers()]);
  decks = list.map(forList);
}

async function renderDecks() {
  try {
    await fetchDecks();
  } catch (err) {
    const next =
      String(err) === 'anki:droid_permission'
        ? '<button type="button" data-permit>Permitir acesso ao AnkiDroid</button>'
        : '<button type="button" class="secondary" data-retry>Tentar de novo</button>';
    $('#ankiDeckList').innerHTML = `<div class="empty">${escapeHtml(ankiMessage(err).text)}<br>${next}</div>`;
    return;
  }
  drawDecks();
}

function drawDecks() {
  $('#ankiDeckList').innerHTML = deckListHtml(decks, cover) || '<p class="empty">Nenhum deck no Anki ainda.</p>';
}

function deckMenu(deck) {
  openMenu(deck.name.split('::').join(' › '), [
    { label: 'Ver e organizar os cards', run: () => openDeckCards({ ...deck, dest: 'anki', hasSubs: hasSubs(decks, deck) }, renderDecks) },
    { label: 'Adicionar cards', run: () => openAddCards(deck.name, 'anki', renderDecks) },
    { label: 'Trocar a capa', run: () => openCover(coverKey('anki', deck.id), deck.name, renderDecks) },
  ]);
}

async function renderEnd() {
  const mine = session;
  await fetchDecks();
  const deck = decks.find((d) => d.name === mine?.deck);
  if (!deck || session !== mine) return;
  $('#ankiDone').innerHTML = endHtml({ deck, answered: mine.answered, next: nextDeck(decks, deck.name), cover, canUndo: mine.undoable.length > 0 });
}

const counting = latest();

/** What is left today, as Anki counts it. A failure only leaves the old numbers. */
async function renderProgress() {
  const mine = session;
  const current = counting.take();
  const d = mine && (await invoke('anki_decks')).find((x) => x.name === mine.deck);
  if (!d || !current() || session !== mine) return;
  const counts = { fresh: d.new, learn: d.learn, review: d.review };
  mine.total = progress(mine.total ?? 0, counts).total;
  $('#ankiProgress').innerHTML = progressHtml(mine.total, counts);
}

/** The Japanese to say for a card of another note type. With the question in another
 *  language nothing is said before the answer: the voice would give it away. */
const speech = () => speechOf(card.question) || (shown ? speechOf(card.answer) : '');

/** Plays the card's own sound or, without one, says it with the app's voice. */
async function playCard(button) {
  if (!card) return;
  const ours = card.kind === 'ours';
  const text = ours ? card.sentence : speech();
  // The sound in a card of another type may be the answer: only once it shows.
  const file = ours || shown ? card.audio_file : null;
  if (!text && !file) return;
  const say = () => ensureReady('voz').then((ok) => ok && play(text, button));
  if (!file) return text && say();
  let b64 = null;
  await busy(button, async () => {
    b64 = await invoke('anki_media', { filename: file });
    if (b64) await playUrl(`data:${audioType(file)};base64,${b64}`);
  });
  if (!b64 && text) await say();
}

/** Draws the side on screen of a card made by another note type. */
function drawFrame() {
  if (!card || card.kind === 'ours') return;
  $('#ankiSpeak').classList.toggle('hidden', !speech() && !(shown && card.audio_file));
  $('#ankiFrame').srcdoc = frameDoc(card.css, shown ? card.answer : card.question, { furigana: furiganaOn() });
}

/** The deck's contents changed in Anki, whose own undo would now take that back, not the answer. */
function forgetUndo() {
  if (!isAndroid) session.undoable = [];
  $('#ankiBackCard').disabled = !session.undoable.length;
}

/** After cards were added: if the session had run out, start it again to pick them up. */
function afterAdding() {
  if (!session) return;
  forgetUndo();
  if (!card) start(session.deck);
  else renderProgress().catch(() => {});
}

const morePhrases = (word) =>
  openWordPhrases({ word, deck: session.deck, dest: 'anki', skip: card?.kind === 'ours' ? card.sentence : '', done: afterAdding });

/** The card on screen in the edit window; from there, the whole deck. */
const editCard = oneAtATime(async () => {
  if (!card || !session) return;
  const mine = card;
  stopAudio();
  closeWordPop();
  try {
    const note = await invoke('anki_card_note', { cardId: mine.card_id });
    if (card !== mine) return;
    const deck = decks.find((d) => d.name === session.deck) ?? { name: session.deck };
    openCardEdit({ ...deck, dest: 'anki', hasSubs: hasSubs(decks, deck) }, ankiRow(note), (changed) => changed && redrawCard(note.id));
  } catch (err) {
    errorToast(err);
  }
});

/** After an edit: the same card with its new text or, if it left the deck, the next one. */
async function redrawCard(noteId) {
  const mine = session;
  if (!mine) return;
  forgetUndo();
  const before = card;
  const answerShown = shown;
  try {
    // A deleted or moved card may still be on Anki's screen: only the deck's list tells.
    const here = before && (await invoke('anki_notes', { deck: mine.deck })).some((n) => n.id === noteId);
    const next = here ? await invoke('anki_review_reload') : await invoke('anki_review_start', { deck: mine.deck });
    if (session !== mine || card !== before) return;
    showCard(next);
    if (next && next.card_id === before?.card_id && answerShown) showAnswer({ quiet: true });
  } catch (err) {
    errorToast(err);
  }
}

function showCard(next) {
  card = next;
  closeWordPop();
  shown = false;
  stopAudio();
  const done = !card;
  $('#ankiEdit').disabled = done;
  $('#ankiBackCard').disabled = !session.undoable.length;
  $('#ankiCard').classList.toggle('hidden', done);
  $('#ankiShowRow').classList.toggle('hidden', done);
  $('#ankiRateRow').classList.add('hidden');
  $('#ankiDone').classList.toggle('hidden', !done);
  renderProgress().catch(() => {});
  if (done) return renderEnd().catch(errorToast);

  const ours = card.kind === 'ours';
  $('#ankiOurs').classList.toggle('hidden', !ours);
  $('#ankiSpeak').classList.add('hidden');
  $('#ankiFrame').classList.toggle('hidden', ours);
  if (ours) {
    drawSentence($('#ankiSentence'), card.tokens, card.sentence).catch(console.error);
    $('#ankiTranslation').textContent = card.translation;
    $('#ankiNote').textContent = card.note;
    $('#ankiBack').classList.add('hidden');
  } else drawFrame();
  $('#ankiRateRow').innerHTML = rateButtons(card.buttons)
    .map((b) => `<button class="rate ${b.cls}" data-ease="${b.ease}"><small>${escapeHtml(b.label)}</small>${b.name}</button>`)
    .join('');
}

function showAnswer({ quiet = false } = {}) {
  if (!card || shown) return;
  shown = true;
  closeWordPop();
  if (card.kind === 'ours') {
    $('#ankiBack').classList.remove('hidden');
    if (!quiet && $('#autoPlay').checked) $('#ankiPlay').click();
  } else drawFrame();
  $('#ankiShowRow').classList.add('hidden');
  $('#ankiRateRow').classList.remove('hidden');
}

async function sendAnswer(ease) {
  if (!card || !shown) return;
  const mine = session;
  const cardId = card.card_id;
  try {
    const result = await invoke('anki_review_answer', { cardId, ease });
    // Anki on the PC undoes answer after answer; AnkiDroid, only the last one.
    mine.undoable = !result.can_undo ? [] : isAndroid ? [cardId] : [...mine.undoable, cardId];
    if (result.counted) mine.answered++;
    else toast('O card mudou no Anki; essa resposta não foi contada.', true);
    if (session !== mine) return;
    if (!result.next_error) return showCard(result.next);
    errorToast(result.next_error, 'Resposta contada, mas o próximo card não abriu. ');
    leave(); // not awaited: it waits for this answer before syncing
  } catch (err) {
    errorToast(err, 'A última resposta pode não ter sido contada. ');
    if (session !== mine) return;
    closeSession();
    await flush();
    renderDecks();
  }
}

// `pending` only changes when an answer really starts, so leaving waits for it.
const rate = oneAtATime((ease) => (pending = sendAnswer(ease)));

/** Back to the card answered last, its answer already showing, to answer it again. */
async function undoLast() {
  const mine = session;
  const cardId = mine?.undoable.at(-1);
  if (!cardId) return;
  await pending;
  try {
    const back = await invoke('anki_review_undo', { deck: mine.deck, cardId });
    if (session !== mine) return;
    mine.undoable.pop();
    if (!back) {
      $('#ankiBackCard').disabled = true;
      return toast('Essa resposta já foi gravada no AnkiDroid e não dá mais para mudar.', true);
    }
    mine.answered--;
    showCard(back);
    if (back.card_id === cardId) showAnswer({ quiet: true });
    else toast('Resposta desfeita. O Anki pôs este card na frente porque o tempo dele venceu; o anterior volta em seguida.');
  } catch (err) {
    errorToast(err);
  }
}
const goBack = oneAtATime(undoLast);

/** AnkiDroid only gets the last answer when it can't change anymore: now. */
async function flush() {
  if (!isAndroid) return;
  await pending;
  await invoke('anki_review_flush').catch((err) => errorToast(err, 'A última resposta pode não ter sido contada. '));
}

/** The sync button turns while a sync is asked, waited for or under way; it can always be tapped. */
const spin = (on) => $('#ankiSync').classList.toggle('spinning', on);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const visible = () =>
  new Promise((done) => {
    const check = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', check);
      done();
    };
    document.addEventListener('visibilitychange', check);
    check();
  });

// AnkiDroid ignores a sync asked too soon after the last one. The person doesn't
// have to know: the request waits here and goes as soon as AnkiDroid takes it.
let lastDroidSync = null;
let droidRetry = null;
const watching = latest();

/** AnkiDroid doesn't say when it finishes, so the list is looked at again for a while. */
async function watchDroidSync() {
  const current = watching.take();
  await wait(500); // AnkiDroid is coming to the front
  await visible();
  for (const [i, ms] of [1500, 2000, 3000, 4000, 6000, 10000, 15000].entries()) {
    await wait(ms);
    if (!current()) return;
    if (session || mode() !== 'anki') break;
    const before = JSON.stringify(decks);
    await fetchDecks().catch(() => {});
    if (!current() || session) break;
    const changed = JSON.stringify(decks) !== before;
    if (changed) drawDecks();
    if (changed || i === 3) spin(!!droidRetry);
  }
  if (current()) spin(!!droidRetry);
}

async function askDroid() {
  clearTimeout(droidRetry);
  droidRetry = null;
  spin(true);
  const later = syncRetryIn(lastDroidSync, Date.now());
  if (later) {
    droidRetry = setTimeout(() => {
      droidRetry = null;
      // Never over a review: it would take the card off the screen.
      if (session || document.hidden) return spin(false);
      askDroid();
    }, later);
    return renderDecks();
  }
  try {
    lastDroidSync = Date.now();
    await invoke('anki_sync');
    watchDroidSync();
  } catch (err) {
    lastDroidSync = null;
    spin(false);
    errorToast(err, say.syncFailed);
  }
}

const syncPc = oneAtATime(async () => {
  spin(true);
  toast(say.syncing);
  try {
    await invoke('anki_sync');
    toast(say.synced);
  } catch (err) {
    errorToast(err, say.syncFailed);
  }
  spin(false);
  if (!session) renderDecks();
});

const sync = () => (isAndroid ? askDroid() : syncPc());

async function permit() {
  try {
    if (!(await invoke('anki_permission')))
      toast('Sem a permissão o app não vê os decks. Dá para liberar nas configurações do Android, em Apps › Japonês App › Permissões.', true);
  } catch (err) {
    errorToast(err);
  }
  renderDecks();
}

async function start(name) {
  const current = opening.take();
  try {
    const first = await invoke('anki_review_start', { deck: name });
    if (!current()) return;
    // Going on to the next deck: what was answered before still has to be synced.
    const unsynced = !!session && (session.unsynced || session.answered > 0);
    session = { deck: name, answered: 0, undoable: [], unsynced };
    $('#ankiProgress').innerHTML = '';
    $('#ankiDeckName').textContent = name.split('::').pop();
    $('#ankiDecks').classList.add('hidden');
    $('#ankiSession').classList.remove('hidden');
    showCard(first);
  } catch (err) {
    if (current()) errorToast(err);
  }
}

function closeSession() {
  opening.drop();
  session = null;
  card = null;
  closeWordPop();
  stopAudio();
  $('#ankiSession').classList.add('hidden');
  $('#ankiDecks').classList.remove('hidden');
}

/** Leaves the review and, if something was answered, asks Anki to sync. */
async function leave() {
  const mine = session;
  closeSession();
  if (!mine) return;
  await pending;
  await flush();
  if (mine.answered || mine.unsynced) await sync();
  renderDecks();
}

function showMode(mode) {
  for (const b of document.querySelectorAll('#studyMode button')) b.classList.toggle('on', b.dataset.v === mode);
  $('#localStudy').classList.toggle('hidden', mode !== 'local');
  $('#ankiStudy').classList.toggle('hidden', mode !== 'anki');
  $('#deckNew').classList.toggle('hidden', mode !== 'local');
  $('#ankiSync').classList.toggle('hidden', mode !== 'anki');
  if (mode === 'anki') {
    leaveStudy();
    renderDecks();
  } else leave();
}

const mode = () => ($('#ankiStudy').classList.contains('hidden') ? 'local' : 'anki');

export function init() {
  $('#studyMode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.dataset.v === mode()) return;
    try {
      localStorage.setItem('studyMode', b.dataset.v);
    } catch {}
    showMode(b.dataset.v);
  });
  document.querySelector('.tab[data-tab=estudar]').addEventListener('click', () => {
    if (mode() === 'anki' && !session) renderDecks();
  });
  // Coming back after opening Anki: try again if the list is showing an error.
  window.addEventListener('focus', () => {
    if (mode() === 'anki' && !session && $('#ankiDeckList [data-retry], #ankiDeckList [data-permit]')) renderDecks();
  });

  $('#ankiDeckList').addEventListener('click', (e) => {
    if (e.target.closest('[data-retry]')) renderDecks();
    else if (e.target.closest('[data-permit]')) permit();
    else if (e.target.closest('[data-study]')) start(nextDeck(decks).name);
    else {
      const row = e.target.closest('.deck-row');
      const deck = row && decks.find((d) => d.name === row.dataset.deck);
      if (!deck) return;
      if (e.target.closest('.deck-cover')) openCover(coverKey('anki', deck.id), deck.name, renderDecks);
      else if (e.target.closest('.deck-more')) deckMenu(deck);
      else start(deck.name);
    }
  });
  $('#ankiDeckList').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.deck-row')) {
      e.stopPropagation(); // it would also turn the first card
      start(e.target.dataset.deck);
    }
  });
  $('#ankiDone').addEventListener('click', (e) => {
    if (e.target.closest('[data-undo]')) goBack();
    else if (e.target.closest('[data-stop]')) leave();
    else if (e.target.closest('[data-next]')) start(nextDeck(decks, session.deck).name);
  });
  $('#ankiSync').addEventListener('click', sync);
  $('#ankiLeave').addEventListener('click', leave);
  $('#ankiShow').addEventListener('click', () => showAnswer());
  $('#ankiBackCard').addEventListener('click', goBack);
  // Leaving the app may be for good: the held answer goes now.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !isAndroid || !session?.undoable.length) return;
    session.undoable = [];
    $('#ankiBackCard').disabled = true;
    $('#ankiDone [data-undo]')?.remove();
    flush();
  });
  $('#ankiAdd').addEventListener('click', () => session && openAddCards(session.deck, 'anki', afterAdding));
  $('#ankiEdit').addEventListener('click', editCard);
  // The card turns with a tap anywhere but on a word, which opens its own box.
  const wordOpts = () => ({ answered: shown, more: morePhrases });
  $('#ankiCard').addEventListener('click', (e) => {
    if (!e.target.closest('button') && !clickWord(e, e.currentTarget, wordOpts())) showAnswer();
  });
  $('#ankiFrame').addEventListener('load', (e) => watchFrame(e.currentTarget, wordOpts, () => showAnswer()));
  $('#ankiRateRow').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ease]');
    if (b) rate(Number(b.dataset.ease));
  });
  onFuriganaChange(drawFrame);
  $('#ankiPlay').addEventListener('click', (e) => playCard(e.currentTarget));
  $('#ankiSpeak').addEventListener('click', (e) => playCard(e.currentTarget));

  document.addEventListener('keydown', (e) => {
    if (!session || windowOpen() || mode() !== 'anki' || !$('#tab-estudar').classList.contains('active')) return;
    if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') leave();
    else if (e.key === 'r' || e.key === 'R') playCard($(card?.kind === 'ours' ? '#ankiPlay' : '#ankiSpeak'));
    else if (e.key === 'z' || e.key === 'Z') goBack();
    else if (e.key === 'e' || e.key === 'E') {
      e.preventDefault(); // it would be typed in the window
      editCard();
    }
    else if (!card) return;
    else if (!shown && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      showAnswer();
    } else if (shown) {
      const ease = easeForKey(e.key, card.buttons);
      if (ease) {
        e.preventDefault();
        rate(ease);
      }
    }
  });

  let stored = null;
  try {
    stored = localStorage.getItem('studyMode');
  } catch {}
  showMode(initialMode(stored));
}
