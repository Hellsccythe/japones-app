// The cards of a deck as a list to look through (pure, so node can test it).
// A row is `{ id, ours, front, back, fields }`.

/** A field's text as read on screen: no HTML, sounds, or readings in brackets (食[た]べる). */
export function plain(html) {
  return String(html ?? '')
    .replace(/<style[\s\S]*?<\/style>|<rt[^>]*>[\s\S]*?<\/rt>/gi, '')
    .replace(/<br\s*\/?>|<\/(div|p|li)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\[(sound|anki):[^\]]*\]/g, '')
    .replace(/ ?([一-龯々〆ヶ]+)\[[ぁ-んァ-ヶー]+\]/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const JAPANESE = /[ぁ-んァ-ヶ一-龯]/;

/** What to say aloud for a side of a card: its first line with Japanese, "" when there is none. */
export function speechOf(html) {
  const lines = String(html ?? '').split(/<br\s*\/?>|<hr[^>]*>|<\/?(?:div|p|li|h\d|tr|td)\b[^>]*>|\n/i);
  return lines.map(plain).find((l) => JAPANESE.test(l))?.slice(0, 300) ?? '';
}

/** A note of Anki as a row: its Japanese side, then the first field that explains it. */
export function ankiRow(note) {
  const get = (name) => note.fields.find((f) => f.name === name)?.value;
  if (note.ours) return { ...note, front: plain(get('Sentence')), back: plain(get('Translation')) };
  const texts = note.fields.map((f) => plain(f.value)).filter(Boolean);
  const front = texts.find((t) => JAPANESE.test(t)) ?? texts[0] ?? '';
  const back = texts.find((t) => t !== front && /[a-zà-ú]/i.test(t) && !JAPANESE.test(t)) ?? texts.find((t) => t !== front) ?? '';
  return { ...note, front, back };
}

/** A note of this app's decks as a row. */
export const appRow = ({ id, word, sentence, translation, note }) => ({
  id,
  ours: true,
  front: sentence,
  back: translation,
  fields: [
    { name: 'Sentence', value: sentence },
    { name: 'Translation', value: translation },
    { name: 'Word', value: word },
    { name: 'Note', value: note },
  ],
});

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** `kind`: 'all', 'sentences', 'words' or 'ours'; the first two need `row.sentence` filled in. */
export function filterRows(rows, { query = '', kind = 'all' } = {}) {
  const q = fold(query.trim());
  return rows.filter(
    (r) =>
      (kind === 'all' || (kind === 'ours' ? r.ours : r.sentence === (kind === 'sentences'))) &&
      (!q || fold(`${r.front} ${r.back}`).includes(q)),
  );
}

const LABELS = { Sentence: 'Frase', Translation: 'Tradução', Word: 'Palavra', Note: 'Nota' };
const MADE = ['Furigana', 'Audio']; // the app writes these by itself

/** The fields to edit: ours with their names in Portuguese and the automatic ones left out. */
export const editable = (row) =>
  row.fields
    .filter((f) => !row.ours || !MADE.includes(f.name))
    .map((f) => ({ ...f, label: row.ours ? (LABELS[f.name] ?? f.name) : f.name }));
