// Which word of a sentence was pointed at (pure: no Tauri, no DOM).

const JAPANESE = /[ぁ-んァ-ヶ一-龯々〆]/;
const LONGEST = 30; // characters: more than that is a sentence, not a word

/** A selected stretch as something to search for; "" when it isn't a Japanese word. */
export function selectedWord(text) {
  const word = String(text ?? '').replace(/\s+/g, '').replace(/^[。、！？「」『』…・]+|[。、！？「」『』…・]+$/g, '');
  return JAPANESE.test(word) && word.length <= LONGEST ? word : '';
}

/** The phrase with the character at `offset` of `text`. The analyzer drops spaces, so tokens are looked up in order. */
export function phraseAt(text, tokens, phrases, offset) {
  let from = 0;
  for (const [i, t] of tokens.entries()) {
    const at = text.indexOf(t.surface, from);
    if (at < 0) continue;
    from = at + t.surface.length;
    if (offset >= at && offset < from) return phrases.find((p) => i >= p.start && i < p.end) ?? null;
  }
  return null;
}

/** The line of `text` around `offset`, and where `offset` falls in it. */
export function lineAround(text, offset) {
  const start = text.lastIndexOf('\n', offset - 1) + 1;
  const end = text.indexOf('\n', offset);
  return { line: text.slice(start, end < 0 ? undefined : end), offset: offset - start };
}

/** What to search for: the dictionary form, or the text itself when it is only grammar. */
export const searchWord = (phrase) => phrase.base || phrase.surface;
