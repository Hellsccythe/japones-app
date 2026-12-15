// "Adicionar cards" inside a deck: the typed lines become cards (pure).

const lines = (s) => (s ?? '').split('\n').map((l) => l.trim());

/** One sentence per line; the translation, if any, sits on the same line number. Blank lines are skipped. */
export function pairLines(sentences, translations) {
  const tr = lines(translations).filter(Boolean);
  return lines(sentences)
    .filter(Boolean)
    .map((text, i) => ({ text, translation: tr[i] ?? '' }));
}

/** Fills in the blank translations one line at a time (the local model runs them in turn).
 *  A line that fails stays blank; `isStop(err)` (the AI is off) ends the asking.
 *  `onStep(i, n)` reports progress. Returns how many lines stayed without a translation. */
export async function fillTranslations(lines, translate, isStop, onStep = () => {}) {
  const todo = lines.filter((l) => !l.translation);
  let left = todo.length;
  for (const [i, l] of todo.entries()) {
    onStep(i + 1, todo.length);
    try {
      l.translation = String(await translate(l.text)).trim();
      if (l.translation) left--;
    } catch (err) {
      if (isStop(err)) break;
    }
  }
  return left;
}

const SKIP = ['particle', 'auxiliary'];

/** A back for a card with no translation: the dictionary meaning (usually English) of each word. */
export function glossTranslation(vocab) {
  return (vocab ?? [])
    .filter((v) => v.gloss && !SKIP.includes(v.class))
    .map((v) => `${v.base}: ${v.gloss}`)
    .join(' · ');
}
