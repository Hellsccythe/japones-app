// Safe areas (status bar, notch, gesture bar). Android's WebView reports 0 for
// env(safe-area-inset-*), so MainActivity hands the real ones over: read once
// at start-up (window.AndroidInsets.get()) and pushed again when they change
// (window.__setInsets). Elsewhere the CSS falls back to env().

const SIDES = ['top', 'right', 'bottom', 'left'];

/** `{"top":48,...}` (CSS px at 100%) → `{'--sa-top': '48px', ...}`; bad values are left out.
 *  With the app zoomed each CSS px is bigger, so fewer cover the same bar. */
export function insetVars(json, zoom = 1) {
  let insets;
  try {
    insets = JSON.parse(json);
  } catch {
    return {};
  }
  const vars = {};
  for (const side of SIDES) {
    const v = insets?.[side];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) vars[`--sa-${side}`] = `${v / zoom}px`;
  }
  return vars;
}

let last = '{}';
let zoom = 1;

/** The app's zoom changed (zoom.js). */
export function setInsetZoom(level) {
  zoom = level;
  apply(last);
}

function apply(json) {
  last = json;
  for (const [name, value] of Object.entries(insetVars(json, zoom))) document.documentElement.style.setProperty(name, value);
}

/** Wires the Android bridge; does nothing on other platforms. */
export function init() {
  window.__setInsets = apply;
  if (window.AndroidInsets) apply(window.AndroidInsets.get());
}
