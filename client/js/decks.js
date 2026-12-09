// Which decks the "add to deck" menu offers (pure: no DOM).

/** The existing decks plus the one chosen now, sorted. */
export const deckChoices = (names, current) =>
  [...new Set([...names, current].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
