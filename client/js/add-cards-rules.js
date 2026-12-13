// "Adicionar cards" inside a deck: the typed lines become cards (pure).

const lines = (s) => (s ?? '').split('\n').map((l) => l.trim());

/** One sentence per line; the translation, if any, sits on the same line number. Blank lines are skipped. */
export function pairLines(sentences, translations) {
  const tr = lines(translations).filter(Boolean);
  return lines(sentences)
    .filter(Boolean)
    .map((text, i) => ({ text, translation: tr[i] ?? '' }));
}
