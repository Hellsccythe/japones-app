// What Android's back button does, from the innermost thing on screen out
// (pure: the screen is described by `state`, see back.js).

/**
 * `state`: { exitAsk, overlay: {canBack, canClose} | null, deckEdit, selection,
 * wordPop, studying, configSection, tab, results, homeDetails }.
 */
export function backAction(s) {
  if (s.exitAsk) return 'cancel-exit';
  if (s.overlay) return s.overlay.canBack ? 'overlay-back' : s.overlay.canClose ? 'overlay-close' : 'stay';
  if (s.wordPop) return 'close-word-pop';
  if (s.deckEdit) return 'close-deck-edit';
  if (s.selection) return 'clear-selection';
  if (s.studying) return 'leave-study';
  if (s.configSection) return 'config-list';
  if (s.tab !== 'frases') return 'go-frases';
  if (s.results) return 'clear-search';
  if (s.homeDetails) return 'close-home-details';
  return 'ask-exit';
}
