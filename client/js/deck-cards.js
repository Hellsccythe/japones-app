// "Cards do deck": every card of a deck, to look through, add, edit, move to
// another deck or delete, in this app's decks and in Anki's. The window that edits
// one card also opens by itself, from the review.

import { $, invoke, dialog, toast, busy, escapeHtml } from './api.js';
import { ankiMessage } from './anki.js';
import { openAddCards } from './add-cards.js';
import { ankiRow, appRow, filterRows, editable } from './card-rows.js';
import { icon } from './icons.js';

const PAGE = 40; // rows drawn at a time, more as you scroll: a deck may have thousands

let deck = null; // { id, name, dest: 'app' | 'anki', hasSubs, done }
let changed = false; // was any card edited, moved or deleted since the window opened?
let rows = [];
let kind = 'all';
let found = []; // the rows that pass the search and filter
let drawn = 0; // how many of them are on the page
let selecting = false;
const picked = new Set();
let editing = null;

const listOpen = () => !$('#deckCards').classList.contains('hidden');
const isAnki = () => deck.dest === 'anki';
const errorToast = (err) => toast(isAnki() ? ankiMessage(err).text : String(err), true);
const cards = (n) => `${n} ${n === 1 ? 'card' : 'cards'}`;
const field = (row, name) => row.fields.find((f) => f.name === name)?.value ?? '';

function rowHtml(r) {
  const on = picked.has(r.id);
  return `<li><button type="button" class="card-row${on ? ' on' : ''}" data-id="${r.id}"${selecting ? ` aria-pressed="${on}"` : ''}>
      <span class="tick">${icon('check', 15)}</span>
      <span class="card-text"><span class="jp">${escapeHtml(r.front) || '(sem texto)'}</span><small>${escapeHtml(r.back)}</small></span></button></li>`;
}

/** Adds the next rows at the end of the list. */
function drawMore() {
  const next = found.slice(drawn, drawn + PAGE);
  drawn += next.length;
  if (next.length) $('#deckCardsList').insertAdjacentHTML('beforeend', next.map(rowHtml).join(''));
}

/** The count and buttons of the selection. */
function paintBar() {
  $('#deckCardsCount').textContent = cards(picked.size);
  document.querySelectorAll('#deckCardsBar [data-act]').forEach((b) => (b.disabled = !picked.size));
}

/** Draws the list again; `keep` leaves it as long, and so scrolled, as it was. */
function paint({ keep = false } = {}) {
  const wanted = keep ? drawn : 0;
  const list = $('#deckCardsList');
  const at = keep ? list.scrollTop : 0;
  found = filterRows(rows, { query: $('#deckCardsSearch').value, kind });
  $('#deckCards').classList.toggle('selecting', selecting);
  $('#deckCardsSelect').textContent = selecting ? 'Cancelar' : 'Selecionar';
  $('#deckCardsSelect').classList.toggle('hidden', !rows.length);
  $('#deckCardsBar').classList.toggle('hidden', !selecting);
  paintBar();
  document.querySelectorAll('#deckCardsKinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === kind));
  const none = rows.length
    ? 'Nenhum card com esse filtro.'
    : deck.hasSubs
      ? 'Os cards deste deck estão nos subdecks. Abra cada um pelos três pontinhos.'
      : 'Este deck ainda não tem cards.';
  list.innerHTML = found.length ? '' : `<li class="empty">${none}</li>`;
  drawn = 0;
  do drawMore();
  while (drawn < wanted && drawn < found.length);
  list.scrollTop = at;
}

/** Sorts the rows into sentences and words the first time a filter needs it. */
async function tellSentences() {
  const missing = rows.filter((r) => r.sentence === undefined);
  if (!missing.length) return;
  const answers = await invoke('are_sentences', { texts: missing.map((r) => r.front) });
  missing.forEach((r, i) => (r.sentence = answers[i]));
}

async function load() {
  const mine = deck;
  const notes = isAnki() ? await invoke('anki_notes', { deck: deck.name }) : await invoke('deck_notes', { deckId: deck.id });
  if (deck !== mine) return;
  // Newest first: a note's id in Anki is when it was made.
  rows = isAnki() ? notes.map(ankiRow).sort((a, b) => b.id - a.id) : notes.map(appRow);
  if (kind === 'sentences' || kind === 'words') await tellSentences();
  for (const id of picked) if (!rows.some((r) => r.id === id)) picked.delete(id);
  $('#deckCardsSearch').placeholder = `Buscar ${rows.length === 1 ? 'no card' : `nos ${rows.length} cards`}`;
  paint({ keep: true });
}

const reload = () => load().catch(errorToast);

/** Opens the cards of `deck` ({ id, name, dest, hasSubs }); `done(changed)` runs when the window closes. */
export function openDeckCards(target, done = () => {}) {
  deck = { ...target, done };
  changed = false;
  return openList();
}

async function openList() {
  rows = [];
  kind = 'all';
  drawn = 0;
  selecting = false;
  picked.clear();
  $('#deckCardsName').textContent = deck.name.split('::').pop();
  $('#deckCardsSearch').value = '';
  // Every card of this app's decks was made here, so the filter says nothing.
  $('#deckCardsKinds [data-kind=ours]').classList.toggle('hidden', !isAnki());
  $('#deckCards').classList.remove('hidden');
  paint();
  $('#deckCardsList').innerHTML = '<li class="empty">Carregando os cards…</li>';
  try {
    await load();
  } catch (err) {
    errorToast(err);
    close();
  }
}

function close() {
  $('#deckCards').classList.add('hidden');
  finish();
}

function finish() {
  const { done } = deck;
  deck = null;
  done(changed);
}

/** Opens only the edit window, for the card being studied; `done(changed)` as in {@link openDeckCards}. */
export function openCardEdit(target, row, done = () => {}) {
  deck = { ...target, done };
  changed = false;
  openEdit(row);
}

function openEdit(row) {
  editing = row;
  $('#cardEditFields').innerHTML = editable(row)
    .map((f) => `<label class="field">${escapeHtml(f.label)}<textarea data-field="${escapeHtml(f.name)}" rows="${f.value.length > 60 ? 3 : 1}">${escapeHtml(f.value)}</textarea></label>`)
    .join('');
  $('#cardEditHint').textContent = row.ours
    ? isAnki()
      ? 'Se você mudar a frase, a furigana é refeita e o áudio antigo sai do card.'
      : ''
    : 'Este card é de outro modelo do Anki. Códigos entre < > ou [ ] fazem parte dele.';
  $('#cardEditList').classList.toggle('hidden', listOpen()); // the list is already behind it
  $('#cardEdit').classList.remove('hidden');
}

const closeEdit = () => $('#cardEdit').classList.add('hidden');

/** After the edit window: back to the list, or to the review it was opened from. */
const leaveEdit = () => {
  closeEdit();
  if (!listOpen()) finish();
};

/** After a change: the list again or, without it, back to the review. */
const afterChange = () => {
  changed = true;
  closeEdit();
  return listOpen() ? reload() : finish();
};

const typedFields = () => Object.fromEntries([...document.querySelectorAll('#cardEditFields textarea')].map((t) => [t.dataset.field, t.value]));
const dirty = () => Object.entries(typedFields()).some(([name, value]) => value !== field(editing, name).replace(/\r\n?/g, '\n'));

/** From the card to the whole deck, without losing what was typed. */
async function showList() {
  if (dirty()) {
    if (await dialog.ask('Salvar o que você mudou neste card antes de abrir o deck?', { okLabel: 'Salvar', cancelLabel: 'Descartar' })) {
      if (!(await writeEdit())) return;
      changed = true;
    }
  }
  closeEdit();
  await openList();
}

/** Writes the fields; false when it failed (and the person was told). */
async function writeEdit() {
  const typed = typedFields();
  const value = (name) => typed[name] ?? field(editing, name);
  try {
    if (isAnki()) {
      const fields = editing.fields.map((f) => ({ name: f.name, value: value(f.name) }));
      const newSentence = editing.ours && value('Sentence') !== field(editing, 'Sentence');
      await invoke('anki_save_note', { id: editing.id, fields, newSentence });
    } else {
      const note = { word: value('Word'), sentence: value('Sentence'), translation: value('Translation'), note: value('Note') };
      await invoke('save_note', { id: editing.id, note });
    }
  } catch (err) {
    errorToast(err);
    return false;
  }
  toast('Card salvo.');
  return true;
}

/** Esc puts away the window on top; what was typed is never thrown away by a key. */
function onEscape(e) {
  const top = [...document.querySelectorAll('.overlay:not(.hidden)')].at(-1);
  if (e.key !== 'Escape' || e.isComposing || !deck || !top) return;
  const action = {
    moveCards: closeMove,
    cardEdit: () => (dirty() ? toast('Há mudanças não salvas: toque em Salvar, ou no ✕ para descartar.') : leaveEdit()),
    deckCards: close,
  }[top.id];
  if (!action) return;
  e.stopPropagation(); // the review underneath leaves on Esc
  action();
}

const saveEdit = async () => {
  if (await writeEdit()) await afterChange();
};

async function remove(ids) {
  const what = ids.length === 1 ? 'este card' : `estes ${ids.length} cards`;
  const more = isAnki() ? ' Ele sai do Anki também, com o progresso. Se a mesma nota tiver outros cards, eles saem juntos.' : ' O progresso vai junto.';
  if (!(await dialog.ask(`Apagar ${what}? Não dá para desfazer.${more}`, { kind: 'warning', okLabel: 'Apagar', cancelLabel: 'Cancelar' }))) return;
  try {
    await invoke(isAnki() ? 'anki_delete_notes' : 'delete_notes', { ids });
  } catch (err) {
    return errorToast(err);
  }
  selecting = false;
  picked.clear();
  toast(`${cards(ids.length)} ${ids.length === 1 ? 'apagado' : 'apagados'}.`);
  await afterChange();
}

let moving = [];

async function openMove(ids) {
  moving = ids;
  let names;
  try {
    names = (await invoke(isAnki() ? 'anki_decks' : 'decks')).map((d) => d.name);
  } catch (err) {
    return errorToast(err);
  }
  $('#moveCardsTitle').textContent = `Mover ${cards(ids.length)} para…`;
  $('#moveCardsList').innerHTML =
    names
      .filter((n) => n !== deck.name)
      .map((n) => `<button type="button" data-to="${escapeHtml(n)}"><span>${escapeHtml(n.split('::').join(' › '))}</span></button>`)
      .join('') + `<button type="button" data-new>${icon('plus', 18)}<span>Novo deck</span></button>`;
  $('#moveCards').classList.remove('hidden');
}

const closeMove = () => $('#moveCards').classList.add('hidden');

async function moveTo(to, button) {
  await busy(button, async () => {
    let stayed = 0;
    try {
      if (isAnki()) await invoke('anki_move_notes', { ids: moving, from: deck.name, to });
      else stayed = moving.length - (await invoke('move_notes', { ids: moving, deck: to }));
    } catch (err) {
      return errorToast(err);
    }
    closeMove();
    selecting = false;
    picked.clear();
    const moved = moving.length - stayed;
    toast(`${cards(moved)} ${moved === 1 ? 'movido' : 'movidos'} para ${to}.` + (stayed ? ` ${stayed} já ${stayed === 1 ? 'existia' : 'existiam'} lá e ${stayed === 1 ? 'ficou' : 'ficaram'} aqui.` : ''));
    await afterChange();
  });
}

export function init() {
  $('#deckCardsClose').addEventListener('click', () => {
    if (!selecting) return close();
    selecting = false; // one step back: out of the selection first
    picked.clear();
    paint({ keep: true });
  });
  $('#deckCardsAdd').addEventListener('click', () => openAddCards(deck.name, deck.dest, () => {
    changed = true;
    return reload();
  }));
  $('#deckCardsSelect').addEventListener('click', () => {
    selecting = !selecting;
    picked.clear();
    paint({ keep: true });
  });
  $('#deckCardsSearch').addEventListener('input', () => paint());
  $('#deckCardsList').addEventListener('scroll', (e) => {
    const { scrollTop, clientHeight, scrollHeight } = e.target;
    if (scrollTop + clientHeight * 2 > scrollHeight) drawMore();
  }, { passive: true });
  $('#deckCardsKinds').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    kind = b.dataset.kind;
    if (kind === 'sentences' || kind === 'words') await tellSentences().catch(errorToast);
    paint();
  });
  $('#deckCardsList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    const id = Number(b.dataset.id);
    if (!selecting) return openEdit(rows.find((r) => r.id === id));
    if (!picked.delete(id)) picked.add(id);
    b.classList.toggle('on', picked.has(id));
    b.setAttribute('aria-pressed', String(picked.has(id)));
    paintBar();
  });
  $('#deckCardsBar').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'move') openMove([...picked]);
    else if (act === 'delete') remove([...picked]);
  });
  document.addEventListener('keydown', onEscape, true);
  $('#cardEditClose').addEventListener('click', leaveEdit);
  $('#cardEditList').addEventListener('click', (e) => busy(e.currentTarget, showList));
  $('#cardEditSave').addEventListener('click', (e) => busy(e.currentTarget, saveEdit));
  $('#cardEditMove').addEventListener('click', () => openMove([editing.id]));
  $('#cardEditDelete').addEventListener('click', () => remove([editing.id]));
  $('#moveCardsClose').addEventListener('click', closeMove);
  $('#moveCardsList').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const to = b.dataset.to ?? prompt('Nome do novo deck')?.trim();
    if (to) moveTo(to, b);
  });
}
