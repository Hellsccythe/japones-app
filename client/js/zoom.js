// Zoom of the whole app: Ctrl + mouse wheel, Ctrl + plus/minus/0, the buttons in
// the corner (PC) and the ones in Ajustes › Aparência.

import { $, isAndroid } from './api.js';
import { setInsetZoom } from './insets.js';
import { LEVELS, stepZoom, savedZoom, percent, zoomKey } from './zoom-rules.js';

const KEY = 'zoom';
const WHEEL_GAP = 60; // ms: a wheel sends many events per turn
let level = 1;

function apply() {
  if (isAndroid) {
    // The phone has no window zoom: a narrower page is drawn bigger.
    const width = level === 1 ? 'device-width, initial-scale=1' : Math.round(screen.width / level);
    $('meta[name=viewport]').content = `width=${width}, viewport-fit=cover`;
    setInsetZoom(level);
  } else {
    window.__TAURI__.webview.getCurrentWebview().setZoom(level).catch(console.error);
  }
  document.querySelectorAll('.zoom-box').forEach((box) => {
    box.querySelector('[data-zoom="0"]').textContent = percent(level);
    box.querySelector('[data-zoom="-1"]').disabled = level === LEVELS[0];
    box.querySelector('[data-zoom="1"]').disabled = level === LEVELS.at(-1);
  });
}

/** `by`: 1 bigger, -1 smaller, 0 back to 100%. */
function change(by) {
  const next = by ? stepZoom(level, by) : 1;
  if (next === level) return;
  level = next;
  try {
    localStorage.setItem(KEY, String(level));
  } catch {}
  apply();
}

export function init() {
  try {
    level = savedZoom(localStorage.getItem(KEY));
  } catch {}
  apply();
  // Lying down the screen is wider: work the width out again.
  if (isAndroid) screen.orientation?.addEventListener('change', () => setTimeout(apply, 100));

  document.addEventListener('click', (e) => {
    const b = e.target.closest('.zoom-box [data-zoom]');
    if (b) change(Number(b.dataset.zoom));
  });
  let last = 0;
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    if (!e.deltaY || e.timeStamp - last < WHEEL_GAP) return;
    last = e.timeStamp;
    change(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const by = zoomKey(e);
    if (by === null) return;
    e.preventDefault();
    change(by);
  });
}
