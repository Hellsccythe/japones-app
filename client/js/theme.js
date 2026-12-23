// Light/dark theme: "system" follows the OS, "light"/"dark" force one.

export function resolveTheme(setting, prefersDark) {
  if (setting === 'light' || setting === 'dark') return setting;
  return prefersDark ? 'dark' : 'light';
}

/** "#fff" → "#ffffff": Android only reads the long form. */
export const longHex = (c) => c.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');

let media;
let current = 'system';

/** Sets `data-theme` on <html>; with "system", follows OS changes live. */
export function applyTheme(setting) {
  current = setting;
  media ??= window.matchMedia('(prefers-color-scheme: dark)');
  media.onchange = () => current === 'system' && applyTheme('system');
  const theme = resolveTheme(setting, media.matches);
  document.documentElement.dataset.theme = theme;
  // Android's status bar icons, and what it shows before the page loads next time.
  window.AndroidInsets?.setLight?.(theme === 'light');
  window.AndroidInsets?.setBackground?.(longHex(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()));
}

/** The theme actually shown ("light" or "dark"). */
export const shownTheme = () => document.documentElement.dataset.theme || 'dark';
