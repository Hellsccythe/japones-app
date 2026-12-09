// The style choice: asked on first run, changed later in Configurações › Aparência.

import { $, escapeHtml } from './api.js';
import { STYLES, demoHtml } from './style-rules.js';

/** One button per style, with a miniature of how it looks. */
export const pickerHtml = (current) =>
  STYLES.map(
    (s) => `<button type="button" class="style-opt${s.id === current ? ' on' : ''}" data-style-id="${s.id}" aria-pressed="${s.id === current}">
      <span class="style-demo" data-style="${s.id}" aria-hidden="true">${demoHtml(s.id)}</span>
      <span class="style-name">${escapeHtml(s.name)}</span><small>${escapeHtml(s.about)}</small>
    </button>`,
  ).join('');

/** First run: tapping previews the style at once; "Continuar" keeps it. */
export function askStyle(preview, keep) {
  let chosen = 'classico';
  const render = () => ($('#styleAskGrid').innerHTML = pickerHtml(chosen));
  $('#styleAskGrid').onclick = (e) => {
    const option = e.target.closest('[data-style-id]');
    if (!option) return;
    chosen = option.dataset.styleId;
    preview(chosen);
    render();
  };
  $('#styleAskDone').onclick = () => {
    $('#styleAsk').classList.add('hidden');
    keep(chosen);
  };
  render();
  $('#styleAsk').classList.remove('hidden');
}
