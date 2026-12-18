// Deck covers: the picture (or letter) beside each deck (pure: no Tauri, no DOM).

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Where a deck's cover is kept: by id, so renaming the deck keeps it. `kind` is 'app' or 'anki'. */
export const coverKey = (kind, id) => `${kind}:${id}`;

/** The letter shown when there is no picture: first letter of the last name level. */
export const initialOf = (name) => [...(String(name).split('::').pop().trim() || '?')][0].toUpperCase();

/** The cover button at the start of a deck row. */
export function coverHtml(name, image) {
  const inside = image ? `<img src="${esc(image)}" alt="">` : esc(initialOf(name));
  return `<button type="button" class="deck-cover${image ? ' has-img' : ''}" title="Trocar a capa" aria-label="Capa do deck ${esc(name)}">${inside}</button>`;
}

/** The centred square of the picture, cut on its shorter side. */
export function squareCrop(width, height) {
  const side = Math.min(width, height);
  return { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), side };
}
