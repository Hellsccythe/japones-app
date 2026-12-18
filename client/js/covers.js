// Deck covers: tap the picture (or letter) of a deck to change it.
// Kept in the study database by deck id, so a renamed deck keeps its cover.

import { $, invoke, toast } from './api.js';
import { coverHtml, squareCrop } from './cover-rules.js';

const SIZE = 192; // pixels of the saved square
let covers = {};
let target = null; // { key, name, done }

/** Reads every cover; call before drawing a deck list. */
export async function loadCovers() {
  try {
    covers = await invoke('deck_covers');
  } catch {
    covers = {};
  }
}

/** The cover button for a deck row. */
export const coverFor = (key, name) => coverHtml(name, covers[key] ?? '');

const close = () => $('#coverAsk').classList.add('hidden');

/** Opens the "Capa do deck" window; `done()` redraws the list after a change. */
export function openCover(key, name, done = () => {}) {
  target = { key, name, done };
  $('#coverDeck').textContent = name;
  $('#coverPreview').innerHTML = coverFor(key, name);
  $('#coverRemove').classList.toggle('hidden', !covers[key]);
  $('#coverPick').textContent = covers[key] ? 'Trocar foto' : 'Escolher foto';
  $('#coverAsk').classList.remove('hidden');
}

/** The file as a data URL (Android's WebView won't draw a blob: URL of a picked photo). */
const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** The picture cut to a centred square of SIZE pixels, as a data URL. */
async function squareImage(file) {
  const src = await readAsDataUrl(file);
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('Não consegui abrir essa imagem.'));
    img.src = src;
  });
  const { x, y, side } = squareCrop(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d').drawImage(img, x, y, side, side, 0, 0, SIZE, SIZE);
  const webp = canvas.toDataURL('image/webp', 0.85);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
}

async function save(file) {
  const { key, name, done } = target;
  try {
    const image = await squareImage(file);
    await invoke('set_deck_cover', { key, image });
    covers[key] = image;
    close();
    toast(`Capa de ${name} trocada. Ela continua mesmo se você renomear o deck.`);
    done();
  } catch (err) {
    toast(String(err?.message ?? err), true);
  }
}

async function remove() {
  const { key, name, done } = target;
  try {
    await invoke('remove_deck_cover', { key });
    delete covers[key];
    close();
    toast(`Capa de ${name} removida.`);
    done();
  } catch (err) {
    toast(String(err), true);
  }
}

export function init() {
  $('#coverClose').addEventListener('click', close);
  $('#coverCancel').addEventListener('click', close);
  $('#coverRemove').addEventListener('click', remove);
  $('#coverPick').addEventListener('click', () => $('#coverFile').click());
  $('#coverFile').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) save(file);
  });
}
