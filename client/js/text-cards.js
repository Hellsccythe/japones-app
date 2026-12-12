// Turns the lines of the Texto tab into cards for the "Enviar" window (pure).

const CONTENT = ['noun', 'verb', 'adjective'];

/** The word a card is filed under: the first content word of the line. */
export function pickWord(vocab, sentence) {
  const list = vocab ?? [];
  return (list.find((v) => CONTENT.includes(v.class)) ?? list[0])?.base ?? sentence.trim();
}

export const cardOf = (line) => ({
  word: pickWord(line.vocab, line.text),
  sentence: line.text,
  translation: line.translation ?? '',
  note: '',
});
