// Pure HTML/text builders for sentences and their vocabulary (no Tauri here, so node can test them).

import { CLASSES, CLASS_NAMES } from './colors.js';

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

/** Bytes as "3,5 GB". */
export const gb = (bytes) => (bytes / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' GB';

/** A download size: whole MB under 1 GB ("36 MB"), else GB ("3,3 GB"). */
export const size = (bytes) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : gb(bytes));

/** The CSS class name of a word class (`w-<name>`). */
export const wordClass = (c) => (CLASSES.includes(c) ? c : 'other');
const cls = wordClass;

/** Furigana segments as HTML with `<ruby>` on the ones that have a reading. */
export function segmentsHtml(segments) {
  return (segments ?? [])
    .map((s) => (s.reading ? `<ruby>${escapeHtml(s.text)}<rt>${escapeHtml(s.reading)}</rt></ruby>` : escapeHtml(s.text)))
    .join('');
}

/** A sentence as one colored `<span class="w w-<class>">` per token; `ruby: false` leaves the readings out. */
export function tokensHtml(tokens, { ruby = true } = {}) {
  return (tokens ?? [])
    .map((t) => `<span class="w w-${cls(t.class)}">${ruby ? segmentsHtml(t.segments) : escapeHtml(t.surface)}</span>`)
    .join('');
}

const noBrackets = (s) => String(s ?? '').replace(/\[/g, '(').replace(/\]/g, ')');

/** Plain text for the clipboard: sentence, translation, blank line, one `word (reading) = meaning` per line. */
export function copyText(sentence, translation, vocab) {
  const lines = (vocab ?? []).map(
    (e) => `${e.base}${e.reading ? ` (${e.reading})` : ''} = ${e.gloss ? e.gloss : '—'}`,
  );
  return noBrackets(`${sentence}\n${translation}\n\n${lines.join('\n')}`);
}

/** Vocabulary grid rows: dictionary form in its class color, reading, meaning (or —). */
export function vocabHtml(vocab) {
  if (!vocab?.length) return '<div class="empty">Nenhuma palavra para mostrar.</div>';
  return vocab
    .map(
      (e) => `<div class="v-row">
        <span class="v-base jp w w-${cls(e.class)}">${escapeHtml(e.base)}</span>
        <span class="v-reading jp">${e.reading ? escapeHtml(e.reading) : ''}</span>
        <span class="v-gloss${e.gloss ? '' : ' none'}">${e.gloss ? escapeHtml(e.gloss) : '—'}</span>
      </div>`,
    )
    .join('');
}

/** Clickable color dots, one per word class. */
export function legendHtml() {
  return CLASSES.map(
    (c) =>
      `<button type="button" class="legend-item" data-class="${c}" title="Trocar a cor" aria-label="Trocar a cor de ${CLASS_NAMES[c]}"><i class="dot-${c}"></i>${CLASS_NAMES[c]}</button>`,
  ).join('');
}

/** One word with furigana and nothing else (no word colors), e.g. on the home screen. */
export const wordRuby = (tokens) =>
  segmentsHtml((tokens ?? []).flatMap((t) => t.segments ?? [{ text: t.surface }]));
