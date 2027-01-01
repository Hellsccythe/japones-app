// The words of the card on the study screen: a click on one (or a selection with
// the mouse) opens a small box with its meaning and "Mais frases".

import { $, invoke, toast, escapeHtml } from './api.js';
import { icon } from './icons.js';
import { sentenceHtml, popHtml } from './phrase-view.js';
import { tokensHtml } from './render.js';
import { lineAround, phraseAt, searchWord, selectedWord } from './word-rules.js';

const sentences = new WeakMap(); // sentence element -> its phrases
let open = null; // { word, more, hit, picked }: `picked` when it came from a selection

/** Draws the sentence; its words can be clicked as soon as they are known. */
export async function drawSentence(el, tokens, text) {
  sentences.delete(el);
  el.innerHTML = tokensHtml(tokens);
  const mine = el.firstChild;
  const phrases = await invoke('phrases', { text });
  if (el.firstChild !== mine) return; // another card by now
  el.innerHTML = sentenceHtml(tokens, phrases);
  sentences.set(el, phrases);
}

export function closeWordPop() {
  if (!open) return false;
  open.hit?.classList.remove('hit');
  open = null;
  $('#wordPop').classList.add('hidden');
  return true;
}

/** Keeps the box inside the screen (and off the notch), under the word or above it. */
function place(rect) {
  const box = $('#wordPop');
  const safe = getComputedStyle(document.documentElement);
  const inset = (side) => (parseFloat(safe.getPropertyValue(`--sa-${side}`)) || 0) + 8;
  const { width, height } = box.getBoundingClientRect();
  const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, inset('left')), innerWidth - width - inset('right'));
  const below = rect.bottom + 10;
  const fits = below + height <= innerHeight - inset('bottom');
  const top = fits ? below : Math.max(rect.top - height - 10, inset('top'));
  box.style.left = `${Math.round(left)}px`;
  box.style.top = `${Math.round(top)}px`;
}

/** `meaning`: HTML, or a promise of it. It stays behind a button until the answer shows. */
function show({ word, rect, meaning, answered, more, hit, picked = false }) {
  closeWordPop();
  hit?.classList.add('hit');
  const mine = (open = { word, more, hit, picked });
  const box = $('#wordPop');
  const draw = (body) => {
    if (open !== mine) return;
    box.innerHTML = `${body}
      <div class="wp-actions"><button type="button" data-more>${icon('search', 16)}<span>Mais frases com <span class="jp">${escapeHtml(word)}</span></span></button></div>`;
    box.classList.remove('hidden');
    place(rect);
  };
  const title = `<strong class="jp">${escapeHtml(word)}</strong>`;
  mine.reveal = async () => draw((await meaning().catch(() => '')) || `${title}<small>Sem significado no dicionário.</small>`);
  if (answered) mine.reveal();
  else draw(`${title}<button type="button" class="link" data-reveal>Ver significado</button>`);
}

async function dictionary(word) {
  const info = await invoke('word_info', { word });
  const sense = info.entries[0]?.senses[0];
  if (!sense) return '';
  return `<strong class="jp">${escapeHtml(word)}</strong>${info.reading && info.reading !== word ? `<small class="jp">${escapeHtml(info.reading)}</small>` : ''}<small lang="en">${escapeHtml(sense.glosses.join('; '))}</small>`;
}

const NO_TEXT = 'rt, rp, style, script';

/** What is selected in `doc`, without the furigana. */
function selection(doc, inside) {
  const s = doc.getSelection();
  if (!s || s.isCollapsed || !s.rangeCount) return null;
  const range = s.getRangeAt(0);
  if (!inside.contains(range.commonAncestorContainer)) return null;
  const part = range.cloneContents();
  part.querySelectorAll(NO_TEXT).forEach((el) => el.remove());
  return { word: selectedWord(part.textContent), rect: range.getBoundingClientRect() };
}

/** A click after a selection: shows its box or, if that one is already open, puts both away. */
function clickSelection(doc, { word, rect }, opts) {
  const again = open?.picked && open.word === word;
  if (!word || again) doc.getSelection().removeAllRanges();
  if (again) closeWordPop();
  else if (word) show({ ...opts, word, rect, picked: true, meaning: () => dictionary(word) });
}

/**
 * Handles a click on the card: true if it was about a word (or a selection), so
 * the card must not turn. `opts`: { answered, more(word) }.
 */
export function clickWord(e, card, opts) {
  const picked = selection(document, card);
  if (picked) {
    clickSelection(document, picked, opts);
    return true;
  }
  const el = e.target.closest('.ph');
  const phrase = el && sentences.get(el.closest('.sentence'))?.[el.dataset.k];
  const same = open?.hit === el;
  if (closeWordPop() && (same || !phrase)) return true;
  if (!phrase) return false;
  // A word broken over two lines has two boxes: the one that was clicked.
  const rect = [...el.getClientRects()].find((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 20 && e.clientY <= r.bottom) ?? el.getBoundingClientRect();
  show({ ...opts, word: searchWord(phrase), rect, hit: el, meaning: async () => popHtml(phrase) });
  return true;
}

// ---- cards of other Anki note types, drawn inside a frame ----

const isInline = (el) => /^(inline|ruby|contents)/.test(el.ownerDocument.defaultView.getComputedStyle(el).display);

/** The text of the block around `node` without furigana, and where `at` falls in it. */
function blockText(node, at) {
  let block = node.parentElement;
  while (isInline(block) && block.parentElement) block = block.parentElement;
  let text = '';
  let offset = -1;
  const walk = (parent) => {
    for (const n of parent.childNodes) {
      if (n === node) offset = text.length + at;
      if (n.nodeType === 3) text += n.data.replace(/\n/g, ' ');
      else if (n.nodeType !== 1 || n.matches(NO_TEXT)) continue;
      else if (n.tagName === 'BR') text += '\n';
      else if (isInline(n)) walk(n);
      else {
        text += '\n';
        walk(n);
        text += '\n';
      }
    }
  };
  walk(block);
  return offset < 0 ? null : lineAround(text, offset);
}

/** The character under the mouse; `null` when the click was beside the text. */
function characterAt(doc, x, y) {
  let { startContainer: node, startOffset: at } = doc.caretRangeFromPoint(x, y) ?? {};
  if (node?.nodeType !== 3) return null;
  const rt = node.parentElement.closest('rt');
  if (rt) return { node: [...rt.closest('ruby').childNodes].find((n) => n.nodeType === 3 && n.data.trim()), at: 0 };
  // The caret falls before or after the character, whichever side is nearer.
  for (const i of [at, at - 1]) {
    if (i < 0 || i >= node.length) continue;
    const range = doc.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    if ([...range.getClientRects()].some((r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2 && y <= r.bottom + 2)) return { node, at: i };
  }
  return null;
}

const shift = (r, by) => new DOMRect(r.left + by.left, r.top + by.top, r.width, r.height);

/**
 * Makes the page in `frame` (no scripts run there) answer clicks like the rest
 * of the card. `opts()`: { answered, more(word) }; `flip()` turns the card.
 */
export function watchFrame(frame, opts, flip) {
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  doc.addEventListener('click', async (e) => {
    if (e.target.closest?.('a, area')) e.preventDefault(); // a link would open inside the card
    const by = frame.getBoundingClientRect();
    const picked = selection(doc, doc.documentElement);
    if (picked) return clickSelection(doc, { word: picked.word, rect: shift(picked.rect, by) }, opts());
    if (closeWordPop()) return;
    const hit = characterAt(doc, e.clientX, e.clientY);
    const at = hit?.node && blockText(hit.node, hit.at);
    if (!at || !selectedWord(at.line[at.offset])) return flip();
    try {
      const [f, phrases] = await Promise.all([invoke('furigana', { text: at.line }), invoke('phrases', { text: at.line })]);
      if (frame.contentDocument !== doc) return;
      const phrase = phraseAt(at.line, f.tokens, phrases, at.offset);
      if (!phrase) return flip();
      const rect = new DOMRect(by.left + e.clientX, by.top + e.clientY - 16, 0, 32);
      show({ ...opts(), word: searchWord(phrase), rect, meaning: async () => popHtml(phrase) });
    } catch (err) {
      toast(String(err), true);
    }
  });
  // The app's shortcuts (answers, zoom) still work after a click in there.
  const pass = (Kind) => (e) => {
    if (!frame.dispatchEvent(new Kind(e.type, e))) e.preventDefault();
  };
  doc.addEventListener('keydown', pass(KeyboardEvent));
  doc.addEventListener('wheel', (e) => e.ctrlKey && pass(WheelEvent)(e), { passive: false });
}

export function init() {
  $('#wordPop').addEventListener('click', (e) => {
    if (e.target.closest('[data-reveal]')) return open?.reveal();
    if (!e.target.closest('[data-more]') || !open) return;
    const { word, more } = open;
    closeWordPop();
    more(word);
  });
  // Before the study screen's own Esc, which leaves the review.
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeWordPop() && e.stopPropagation(), true);
  // The path, not the parents: the button pressed may be gone by now, with the box redrawn.
  const keeps = (el) => el.id === 'wordPop' || el.matches?.('.study .card');
  document.addEventListener('click', (e) => !e.composedPath().some(keeps) && closeWordPop());
  addEventListener('resize', closeWordPop);
  addEventListener('scroll', closeWordPop, { capture: true, passive: true });
}
