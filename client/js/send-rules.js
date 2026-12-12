// The "Para onde?" window: its destinations and wording (pure: no DOM).

export const destinations = (android) => [
  { id: 'app', name: 'Neste app', about: 'Os decks de estudo do próprio app', icon: 'book' },
  {
    id: 'anki',
    name: android ? 'AnkiDroid' : 'Anki',
    about: android ? 'Grava direto no AnkiDroid' : 'Grava direto no Anki aberto',
    icon: 'archive',
  },
  { id: 'apkg', name: 'Arquivo .apkg', about: 'Para importar no Anki', icon: 'download' },
  { id: 'pdf', name: 'PDF', about: 'Folha para imprimir', icon: 'file' },
];

/** Whether the destination keeps cards in decks, so a deck must be chosen. */
export const needsDeck = (id) => id === 'app' || id === 'anki';

export function resultText(destination, added, total, deck, android) {
  const where = destination === 'app' ? 'neste app' : android ? 'no AnkiDroid' : 'no Anki';
  const rest = added < total && destination !== 'app' ? ' (os outros já estavam lá)' : '';
  const restApp = added < total && destination === 'app' ? ' (os outros já estavam no deck)' : '';
  return `${added} de ${total} cards adicionados a ${deck}, ${where}${rest}${restApp}.`;
}

/** The cards whose box is ticked in the list. */
export const chosenCards = (cards, ticks) => cards.filter((_, i) => ticks[i]);

export function chooseHint(ticked, total) {
  if (!ticked) return 'Nenhuma frase marcada.';
  if (total === 1) return 'A frase está marcada.';
  return ticked === total ? `Todas as ${total} frases estão marcadas. Desmarque as que não quiser.` : `${ticked} de ${total} frases marcadas.`;
}
