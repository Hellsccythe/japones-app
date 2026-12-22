// The words of a line paired with its translation (pure HTML/text, so node can test it).

import { segmentsHtml, escapeHtml, wordClass } from './render.js';

/** The sentence with its token colors, each word in one tappable `.ph` span. */
export function sentenceHtml(tokens, phrases) {
  const token = (t) => `<span class="w w-${wordClass(t.class)}">${segmentsHtml(t.segments)}</span>`;
  let out = '';
  let at = 0;
  phrases.forEach((p, i) => {
    out += tokens.slice(at, p.start).map(token).join('');
    out += `<span class="ph" data-k="${i}">${tokens.slice(p.start, p.end).map(token).join('')}</span>`;
    at = p.end;
  });
  return out + tokens.slice(at).map(token).join('');
}

/** The translation, each paired stretch in the color of its Japanese word. */
export const translationHtml = (pieces, phrases) =>
  pieces
    .map(({ text, phrase }) =>
      phrases[phrase]
        ? `<span class="ph w w-${wordClass(phrases[phrase].class)}" data-k="${phrase}">${escapeHtml(text)}</span>`
        : `<span>${escapeHtml(text)}</span>`,
    )
    .join('');

const jp = (s) => `<span class="jp">${escapeHtml(s)}</span>`;

const notesHtml = (notes) => notes.map((n) => `${jp(n.text)} ${escapeHtml(n.meaning)}`).join(' · ');

/** "vem de 決まる", for a conjugated word. */
const originHtml = (p) =>
  p.inflected ? `vem de ${jp(p.base)}${p.base_reading ? ` (${jp(p.base_reading)})` : ''}` : '';

/** The dictionary's English meaning, after its word when that isn't what's written in the sentence. */
const glossHtml = (p) =>
  p.gloss ? `dicionário: ${!p.inflected && p.base !== p.surface ? `${jp(p.base)} ` : ''}<span lang="en">${escapeHtml(p.gloss)}</span>` : '';

/** The little box under the sentence for the word that was tapped. */
export function popHtml(p, meaning) {
  const small = [originHtml(p), meaning ? '' : notesHtml(p.notes), glossHtml(p)].filter(Boolean);
  return `<strong>${jp(p.surface)}${meaning ? ` = ${escapeHtml(meaning)}` : ''}</strong>${small.map((s) => `<small>${s}</small>`).join('')}`;
}

/** "Detalhes": every word as it stands in the sentence, what it means here and why. */
export function phraseRowsHtml(tokens, phrases, meanings = []) {
  if (!phrases.length) return '<div class="empty">Nenhuma palavra para mostrar.</div>';
  return phrases
    .map((p, i) => {
      const word = tokens
        .slice(p.start, p.end)
        .map((t) => `<span class="w w-${wordClass(t.class)}">${escapeHtml(t.surface)}</span>`)
        .join('');
      const small = [originHtml(p), notesHtml(p.notes), glossHtml(p)].filter(Boolean);
      return `<div class="ph-row">
        <div><span class="ph-word jp">${word}</span>${p.reading ? `<span class="ph-reading jp">${escapeHtml(p.reading)}</span>` : ''}</div>
        ${meanings[i] ? `<div class="ph-meaning w w-${wordClass(p.class)}">${escapeHtml(meanings[i])}</div>` : ''}
        ${small.map((s) => `<small>${s}</small>`).join('')}
      </div>`;
    })
    .join('');
}

/** The words as vocabulary entries, for "Copiar". */
export const copyEntries = (phrases, meanings = []) =>
  phrases.map((p, i) => ({
    base: p.surface,
    reading: p.reading,
    gloss: meanings[i] || p.gloss || p.notes.map((n) => n.meaning).join('; '),
  }));
