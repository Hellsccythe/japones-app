// Zoom levels of the whole app (pure: no Tauri, no DOM).

export const LEVELS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5];

/** The next level up (`by` 1) or down (-1), stopping at the ends. */
export function stepZoom(level, by) {
  const next = by > 0 ? LEVELS.find((l) => l > level + 0.001) : LEVELS.findLast((l) => l < level - 0.001);
  return next ?? level;
}

/** What was saved, if it's still a level. */
export const savedZoom = (text) => (LEVELS.includes(Number(text)) ? Number(text) : 1);

export const percent = (level) => `${Math.round(level * 100)}%`;

/** What a key does with Ctrl held: 1, -1, 0 (back to 100%) or null. */
export function zoomKey({ key, code }) {
  if (key === '+' || key === '=' || code === 'NumpadAdd') return 1;
  if (key === '-' || key === '_' || code === 'NumpadSubtract') return -1;
  if (key === '0' || code === 'Numpad0') return 0;
  return null;
}
