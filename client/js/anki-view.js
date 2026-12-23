// Rules of the "No Anki" study mode (pure: no Tauri, no DOM).

/** The study mode to show: the one chosen last time. */
export const initialMode = (stored) => (stored === 'anki' ? 'anki' : 'local');

/** What differs between a running Anki (PC) and AnkiDroid, which reports no sync result. */
export const texts = (android) =>
  android
    ? {
        hint: 'Quem guarda o progresso e sincroniza com o AnkiWeb é o AnkiDroid. Para levar um deck deste app para lá, salve o .apkg e abra no AnkiDroid.',
        syncing: 'Pedindo ao AnkiDroid para sincronizar…',
        synced: 'Pedi ao AnkiDroid para sincronizar.',
        syncLater: (s) => `O AnkiDroid espera 2 minutos entre uma sincronização e outra; peço a ele sozinho daqui a ${s} s.`,
        syncFailed: 'Não pedi a sincronização (as revisões já estão salvas no AnkiDroid). ',
      }
    : {
        hint: 'O Anki precisa estar aberto: é ele que guarda o progresso e sincroniza com o AnkiWeb. Para levar um deck deste app ao Anki, use Exportar .apkg e importe no Anki.',
        syncing: 'Sincronizando… Se o Anki pedir uma sincronização completa, responda na janela dele.',
        synced: 'Sincronizado com o AnkiWeb.',
        syncFailed: 'Não sincronizou (as revisões já estão salvas no Anki). ',
      };

// Anki's names for its buttons, by how many it offers (older schedulers offer 2 or 3).
const NAMES = {
  2: [['Errei', 'again'], ['Bom', 'good']],
  3: [['Errei', 'again'], ['Bom', 'good'], ['Fácil', 'easy']],
  4: [['Errei', 'again'], ['Difícil', 'hard'], ['Bom', 'good'], ['Fácil', 'easy']],
};

export function rateButtons(buttons) {
  const names = NAMES[buttons.length] ?? NAMES[4];
  return buttons.map((b, i) => ({ ease: b.ease, name: names[i][0], label: b.label, cls: names[i][1] }));
}

/** The ease a key answers with: Space/Enter is "Bom", a digit only if offered. */
export function easeForKey(key, buttons) {
  if (key === ' ' || key === 'Enter') {
    const good = rateButtons(buttons).find((b) => b.cls === 'good');
    return good?.ease ?? null;
  }
  return buttons.find((b) => String(b.ease) === key)?.ease ?? null;
}

/** Drops what can move the frame to another page without any script. */
function noNavigation(html) {
  let out = html;
  let before;
  do {
    before = out; // removing one tag can assemble another
    out = out.replace(/<\/?(meta|base|link)\b[^>]*>?/gi, '').replace(/([\s/"'])(xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '$1');
  } while (out !== before);
  return out;
}

/** Hands out tickets: `take()` returns "am I still the newest?"; `drop()` cancels all. */
export function latest() {
  let newest = 0;
  return {
    take() {
      const mine = ++newest;
      return () => mine === newest;
    },
    drop() {
      newest++;
    },
  };
}

/**
 * A card of another note type as a document for an `<iframe sandbox="">`: the
 * sandbox stops its scripts, and the policy stops it loading anything.
 * Without `furigana` the readings written as `<ruby>` are left out.
 */
export function frameDoc(css, html, { furigana = true } = {}) {
  const body = noNavigation(html).replace(/\[sound:[^\]]*\]|\[anki:play:[^\]]*\]/g, '');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>html{display:flex;min-height:100%}body{flex:1;min-width:0;margin:auto 0;padding:16px;text-align:center;background:#fff;color:#000;overflow-wrap:anywhere}${css}${furigana ? '' : ' rt,rp{display:none!important}'}</style>
</head><body class="card">${body}</body></html>`;
}

const AUDIO_TYPES = { mp3: 'mpeg', ogg: 'ogg', oga: 'ogg', opus: 'ogg', m4a: 'mp4', mp4: 'mp4', aac: 'aac', flac: 'flac', webm: 'webm' };

/** The MIME type of a sound file of Anki, by its extension. */
export const audioType = (file) => `audio/${AUDIO_TYPES[file.split('.').pop().toLowerCase()] ?? 'wav'}`;

/** Wraps an async `fn` so calls made while it is running are ignored. */
export function oneAtATime(fn) {
  let running = false;
  return async (...args) => {
    if (running) return undefined;
    running = true;
    try {
      return await fn(...args);
    } finally {
      running = false;
    }
  };
}

/** AnkiDroid ignores a sync asked within 2 minutes of the last one; a little margin on top. */
const DROID_SYNC_GAP = 123_000;

/** How long until AnkiDroid takes another sync request, after the last one at `lastAt` (ms); 0 = now. */
export const syncRetryIn = (lastAt, now) => (lastAt == null ? 0 : Math.max(0, DROID_SYNC_GAP - (now - lastAt)));
