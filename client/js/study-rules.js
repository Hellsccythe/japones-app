// The top of a review: how much is left today (pure: no Tauri, no DOM).

/**
 * Follows a session: `total` is the most cards it has had, so the bar only
 * goes back when cards are added. `counts` is `{ fresh, learn, review }`.
 */
export function progress(total, counts) {
  const left = counts.fresh + counts.learn + counts.review;
  const most = Math.max(total, left);
  return { left, total: most, percent: most ? Math.round(((most - left) / most) * 100) : 100 };
}

/** "Faltam 9 de 20", the bar and the three counts. `current` marks the kind of the card on screen. */
export function progressHtml(total, counts, current = '') {
  const p = progress(total, counts);
  const count = (cls, n, label) => `<span class="${n ? cls : 'zero'}${cls === current ? ' cur' : ''}">${n} ${label}</span>`;
  return `<div class="study-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.percent}"><i style="width:${p.percent}%"></i></div>
    <div class="study-left"><span><strong>${p.left === 1 ? 'Falta 1' : `Faltam ${p.left}`}</strong> de ${p.total}</span>
      <span class="counts">${count('new', counts.fresh, counts.fresh === 1 ? 'novo' : 'novos')}${count('learn', counts.learn, 'aprendendo')}${count('due', counts.review, 'revisão')}</span></div>`;
}
