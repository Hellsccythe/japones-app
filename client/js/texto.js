// "Texto" tab: furigana, audio, breakdown and PDF for any text.

import { $, invoke, dialog, toast, busy, play, escapeHtml } from './api.js';
import { ensureReady, openQuickSetup } from './setup.js';
import { legendHtml, copyText } from './render.js';
import { sentenceHtml, translationHtml, popHtml, phraseRowsHtml, copyEntries } from './phrase-view.js';
import { icon } from './icons.js';
import { colorStore } from './config.js';
import { openPalette } from './palette.js';
import { needsAiSetup } from './ia.js';
import { cardOf } from './text-cards.js';
import { openSend } from './send.js';

/** Lines on screen: `{ text, tokens, phrases }`, plus `translation`, then `pieces` and `meanings` from the AI. */
let lines = [];
/** Goes up with each new text, so the translation of the old one stops. */
let run = 0;
let translating = false;
/** Lines picked with the + button, by their text. */
const picked = new Set();

function renderPicked() {
  const n = picked.size;
  $('#textSelCount').textContent = n;
  $('#textSelLabel').textContent = n === 1 ? 'selecionada' : 'selecionadas';
  $('#textSelBar').classList.toggle('hidden', !n);
  $('#tab-texto').classList.toggle('has-sel', n > 0);
  document.querySelectorAll('#textOut .t-line').forEach((row) => {
    const on = picked.has(lines[row.dataset.i].text);
    row.classList.toggle('on', on);
    const pick = row.querySelector('.pick');
    pick.classList.toggle('on', on);
    pick.setAttribute('aria-pressed', String(on));
    pick.innerHTML = icon(on ? 'check' : 'plus');
    pick.title = on ? 'Tirar da seleção' : 'Selecionar';
    pick.setAttribute('aria-label', pick.title);
  });
}

/** Cards for the lines `texts`, reusing what a line already has (vocabulary, translation). */
async function cardsFor(texts) {
  const known = new Map(lines.map((l) => [l.text, l]));
  const wanted = texts.map((text) => known.get(text) ?? { text });
  await Promise.all(wanted.filter((l) => !l.vocab).map(async (l) => (l.vocab = await invoke('vocabulary', { text: l.text }))));
  return wanted.map(cardOf);
}

const textLines = () => $('#text').value.split('\n').map((l) => l.trim()).filter(Boolean);

const lineOf = (el) => lines[el.closest('.t-line').dataset.i];
const rowOf = (line) => $(`#textOut .t-line[data-i="${lines.indexOf(line)}"]`);

/** Details of one line: every word as it stands in it, actions and the color legend. */
const detailsHtml = (line) => `
    <div class="vocab-head">
      <strong>Palavras</strong>
      <span class="grow"></span>
      <button type="button" class="pill again" title="Pedir outra tradução à IA">${icon('refresh', 16)}<span>Traduzir de novo</span></button>
      <button type="button" class="pill copy" title="Copiar a frase, a tradução e as palavras">${icon('copy', 16)}<span>Copiar</span></button>
    </div>
    <div class="ph-rows">${phraseRowsHtml(line.tokens, line.phrases, line.meanings)}</div>
    <div class="legend">${legendHtml()}</div>`;

/** The translation under the sentence, in whatever state it is. */
function translationState(line) {
  if (line.pieces) return translationHtml(line.pieces, line.phrases);
  if (line.translation) return escapeHtml(line.translation);
  if (line.waiting) return '<em>Traduzindo…</em>';
  return `<button type="button" class="secondary translate">${icon('sparkles', 16)}<span>Traduzir com IA</span></button>`;
}

/** Redraws what depends on the AI: the translation, and the details if open. */
function paintLine(line) {
  const row = rowOf(line);
  if (!row) return;
  row.querySelector('.t-tr').innerHTML = translationState(line);
  const box = row.querySelector('.vocab');
  if (!box.classList.contains('hidden')) box.innerHTML = detailsHtml(line);
  if (row.dataset.hit) highlight(row, row.dataset.hit, !row.querySelector('.t-pop').classList.contains('hidden'));
}

/** Translates the lines that have no translation yet, in order, then pairs
 *  their words. One at a time: the local model takes them in turn anyway. */
async function translateAll({ ask = false } = {}) {
  lines.forEach((l) => (l.waiting = !l.translation));
  lines.forEach(paintLine);
  if (translating) return; // the running one starts over with these lines when it ends
  translating = true;
  const mine = run;
  const stale = () => mine !== run;
  let failed = 0;
  try {
    for (const line of lines.filter((l) => !l.translation)) {
      const translation = await invoke('translate_sentence', { text: line.text });
      if (stale()) return;
      Object.assign(line, { translation, waiting: false });
      paintLine(line);
    }
    for (const line of lines.filter((l) => !l.pieces)) {
      try {
        const linked = await invoke('link_translation', { text: line.text, translation: line.translation });
        if (stale()) return;
        Object.assign(line, linked);
        paintLine(line);
      } catch (err) {
        // One odd answer leaves that line without colors; two in a row is a real problem.
        if (needsAiSetup(err) || ++failed > 1) throw err;
      }
    }
  } catch (err) {
    // The rest would fail the same way (no AI, no network, no credit).
    if (stale()) return;
    if (!needsAiSetup(err)) toast('IA: ' + err, true);
    else if (ask) openQuickSetup('ia');
  } finally {
    translating = false;
    if (stale()) translateAll();
    else {
      lines.forEach((l) => (l.waiting = false));
      lines.forEach(paintLine);
    }
  }
}

/** Another translation for one line, when the first wasn't good. */
function translateAgain(btn) {
  const line = lineOf(btn);
  return busy(btn, async () => {
    try {
      const translation = await invoke('translate_sentence', { text: line.text, fresh: true });
      Object.assign(line, { translation, pieces: null, meanings: null });
      Object.assign(line, await invoke('link_translation', { text: line.text, translation }));
    } catch (err) {
      if (needsAiSetup(err)) openQuickSetup('ia');
      else toast('IA: ' + err, true);
    }
    paintLine(line);
  }, 'Traduzindo…');
}

/** Marks a word and what it became in the other language; `pop` also explains it. */
function highlight(row, k, pop) {
  const line = lines[row.dataset.i];
  row.dataset.hit = k;
  row.classList.add('dim');
  row.querySelectorAll('.ph').forEach((el) => el.classList.toggle('hit', el.dataset.k === k));
  const box = row.querySelector('.t-pop');
  if (pop) box.innerHTML = popHtml(line.phrases[k], line.meanings?.[k]);
  box.classList.toggle('hidden', !pop);
}

function clearHighlight(row) {
  delete row.dataset.hit;
  row.classList.remove('dim');
  row.querySelectorAll('.hit').forEach((el) => el.classList.remove('hit'));
  row.querySelector('.t-pop').classList.add('hidden');
}

const popOpen = (row) => !row.querySelector('.t-pop').classList.contains('hidden');

function toggleDetails(btn) {
  const box = btn.closest('.t-line').querySelector('.vocab');
  const open = box.classList.contains('hidden');
  if (open) box.innerHTML = detailsHtml(lineOf(btn));
  box.classList.toggle('hidden', !open);
  btn.classList.toggle('on', open);
  btn.setAttribute('aria-expanded', String(open));
  btn.querySelector('.ic').outerHTML = icon(open ? 'chevron-up' : 'chevron-down');
}

function copyLine(btn) {
  const line = lineOf(btn);
  navigator.clipboard
    .writeText(copyText(line.text, line.translation ?? '', copyEntries(line.phrases, line.meanings)))
    .then(() => toast('Copiado.'))
    .catch((e) => toast(String(e), true));
}

const lineHtml = (line, i) => `<div class="t-line" data-i="${i}">
    <p class="t-jp jp">${sentenceHtml(line.tokens, line.phrases)}</p>
    <div class="t-tr">${translationState(line)}</div>
    <div class="t-pop hidden" role="status"></div>
    <div class="t-bar">
      <button type="button" class="secondary play">${icon('volume', 16)}<span>Ouvir</span></button>
      <span class="grow"></span>
      <button type="button" class="secondary details" aria-expanded="false">${icon('chevron-down', 16)}<span>Detalhes</span></button>
      <button type="button" class="secondary pick" title="Selecionar" aria-label="Selecionar" aria-pressed="false">${icon('plus')}</button>
    </div>
    <div class="vocab hidden"></div>
  </div>`;

export function init() {
  $('#showFurigana').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const texts = textLines();
      const next = await Promise.all(
        texts.map(async (text) => {
          const [f, phrases] = await Promise.all([invoke('furigana', { text }), invoke('phrases', { text })]);
          return { text, tokens: f.tokens, phrases };
        }),
      );
      lines = next;
      run++;
      $('#textOut').innerHTML = lines.map(lineHtml).join('');
      renderPicked();
      translateAll(); // not awaited: each translation shows up when it's ready
    }),
  );

  $('#textOut').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) {
      const word = e.target.closest('.ph');
      const row = e.target.closest('.t-line');
      if (!word) return row && popOpen(row) && !e.target.closest('.t-pop, .vocab') && clearHighlight(row);
      if (popOpen(row) && row.dataset.hit === word.dataset.k) return clearHighlight(row);
      document.querySelectorAll('#textOut .t-line[data-hit]').forEach((r) => r !== row && clearHighlight(r));
      return highlight(row, word.dataset.k, true);
    }
    if (b.classList.contains('play')) {
      const text = lineOf(b).text;
      return ensureReady('voz').then((ok) => ok && play(text, b));
    }
    if (b.classList.contains('details')) return toggleDetails(b);
    if (b.classList.contains('pick')) {
      const text = lineOf(b).text;
      if (!picked.delete(text)) picked.add(text);
      return renderPicked();
    }
    if (b.classList.contains('translate')) return translateAll({ ask: true });
    if (b.classList.contains('again')) return translateAgain(b);
    if (b.classList.contains('copy')) return copyLine(b);
    if (b.dataset.class) return openPalette(b, b.dataset.class, colorStore);
  });

  // With a mouse, passing over a word is enough to see its pair.
  if (matchMedia('(hover: hover)').matches) {
    $('#textOut').addEventListener('mouseover', (e) => {
      const row = e.target.closest('.t-line');
      if (!row || popOpen(row)) return;
      const word = e.target.closest('.ph');
      if (word) highlight(row, word.dataset.k, false);
      else if (row.dataset.hit) clearHighlight(row);
    });
    $('#textOut').addEventListener('mouseout', (e) => {
      const row = e.target.closest('.t-line');
      if (row?.dataset.hit && !popOpen(row) && !row.contains(e.relatedTarget)) clearHighlight(row);
    });
  }

  $('#playText').addEventListener('click', (e) => {
    const text = $('#text').value.trim();
    const btn = e.currentTarget;
    if (text) ensureReady('voz').then((ok) => ok && play(text, btn));
  });

  $('#hideRt').addEventListener('change', (e) => $('#textOut').classList.toggle('hide-rt', e.target.checked));

  // The same "Enviar" window as the Frases tab. The button offers every line,
  // all ticked; the + on a line (and the bar) sends just the picked ones.
  $('#sendText').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const texts = textLines();
      if (!texts.length) return toast('Digite um texto.', true);
      openSend(await cardsFor(texts), () => {}, { choose: true });
    }),
  );
  $('#textSendBtn').addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const cards = await cardsFor([...picked]);
      openSend(cards, () => {
        picked.clear(); // done: the bar goes away
        renderPicked();
      });
    }),
  );
  $('#textClearSel').addEventListener('click', () => {
    picked.clear();
    renderPicked();
  });

  $('#textPdf').addEventListener('click', (e) => {
    const text = $('#text').value.trim();
    if (!text) return toast('Digite um texto.', true);
    busy(e.currentTarget, async () => {
      const path = await dialog.save({ defaultPath: 'texto.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (!path) return;
      await invoke('export_text_pdf', { path, title: 'Texto', text, furigana: $('#textPdfFurigana').checked });
      toast('PDF salvo.');
    });
  });
}
