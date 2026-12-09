// The visual styles and what their screens need (pure: no DOM).

export const STYLES = [
  { id: 'classico', name: 'Clássico', about: 'O visual de sempre, claro ou escuro' },
  { id: 'violeta', name: 'Violeta', about: 'Escuro, roxo e rosa', theme: 'dark' },
  { id: 'washi', name: 'Washi', about: 'Papel japonês e vermelho', theme: 'light' },
  { id: 'sakura', name: 'Sakura', about: 'Azul índigo e rosa', theme: 'dark' },
  { id: 'colorido', name: 'Colorido', about: 'Claro, alegre, botões grandes', theme: 'light' },
];

/** A saved value as a known style; nothing chosen is the classic one. */
export const styleOf = (saved) => (STYLES.some((s) => s.id === saved) ? saved : 'classico');

/** The new styles are either light or dark; the classic one follows the setting. */
export const themeFor = (style, setting) => STYLES.find((s) => s.id === styleOf(style)).theme ?? setting;

/** Where a deck's bar changes color: new up to `p1`%, learning up to `p2`%. */
export function deckShare(fresh, learn, review) {
  const total = fresh + learn + review;
  const at = (n) => (total ? Math.round((n / total) * 100) : 0);
  return { total, p1: at(fresh), p2: at(fresh + learn) };
}

const w = (word, reading, meaning) => ({ word, reading, meaning });
export const WORDS = [
  w('食べる', 'たべる', 'comer'),
  w('勉強', 'べんきょう', 'estudo'),
  w('きれい', 'きれい', 'bonito, limpo'),
  w('行く', 'いく', 'ir'),
  w('友達', 'ともだち', 'amigo'),
  w('木漏れ日', 'こもれび', 'luz do sol entre as folhas'),
  w('飲む', 'のむ', 'beber'),
  w('雨', 'あめ', 'chuva'),
  w('読む', 'よむ', 'ler'),
  w('猫', 'ねこ', 'gato'),
  w('空', 'そら', 'céu'),
  w('書く', 'かく', 'escrever'),
  w('朝', 'あさ', 'manhã'),
  w('旅行', 'りょこう', 'viagem'),
  w('話す', 'はなす', 'falar'),
  w('花', 'はな', 'flor'),
  w('静か', 'しずか', 'calmo, silencioso'),
  w('待つ', 'まつ', 'esperar'),
  w('海', 'うみ', 'mar'),
  w('楽しい', 'たのしい', 'divertido'),
  w('夢', 'ゆめ', 'sonho'),
  w('歩く', 'あるく', 'andar a pé'),
  w('先生', 'せんせい', 'professor'),
  w('難しい', 'むずかしい', 'difícil'),
  w('月', 'つき', 'lua'),
  w('見る', 'みる', 'ver'),
  w('季節', 'きせつ', 'estação do ano'),
  w('新しい', 'あたらしい', 'novo'),
  w('家族', 'かぞく', 'família'),
  w('笑う', 'わらう', 'rir'),
];

/** The same word all day (local time). */
export function wordOfDay(date) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return WORDS[day % WORDS.length];
}

/** The last searches, newest first. */
export const addRecent = (list, word) => (word ? [word, ...list.filter((x) => x !== word)].slice(0, 5) : list);

// A miniature of each style: the top of the home screen, a deck and the answer buttons.
const TOPS = {
  classico: '<span class="d-search">⌕ Palavra</span>',
  violeta: '<span class="d-hero jp">日本語</span>',
  washi: '<span class="d-stamp jp">学</span><span class="d-title jp">今日の言葉</span>',
  sakura: '<span class="d-ring">49</span><span class="d-title jp">こんにちは</span>',
  colorido: '<span class="d-fox">🦊</span><span class="d-title">Que palavra?</span>',
};

export const demoHtml = (id) => `<span class="d-top">${TOPS[styleOf(id)]}</span>
  <span class="d-deck"><b>Escrita japonesa</b><span class="d-counts"><i>23</i><i>7</i><i>19</i></span></span>
  <span class="d-rates"><i>Errei</i><i>Difícil</i><i>Bom</i><i>Fácil</i></span>`;
