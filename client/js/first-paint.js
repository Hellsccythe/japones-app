// Runs before anything is drawn: the look chosen last time, so the app doesn't
// open in one style and switch to another. The settings, which load later, are
// what counts; config.js keeps this copy up to date.
(() => {
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'dark' : 'light';
  try {
    const look = JSON.parse(localStorage.getItem('look'));
    if (look) {
      root.dataset.style = look.style;
      if (look.theme !== 'system') root.dataset.theme = look.theme;
    }
    if (window.AndroidInsets) {
      root.classList.add('android');
      const zoom = Number(localStorage.getItem('zoom')) || 1;
      if (zoom !== 1)
        document.querySelector('meta[name=viewport]').content = `width=${Math.round(screen.width / zoom)}, viewport-fit=cover`;
      // Keeps clear of the notch from the first frame; insets.js takes over.
      const insets = JSON.parse(window.AndroidInsets.get());
      for (const side in insets) root.style.setProperty(`--sa-${side}`, `${insets[side] / zoom}px`);
    }
  } catch {}
})();
