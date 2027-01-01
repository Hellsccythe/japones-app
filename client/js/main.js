// Entry point: tabs, external links and start-up.

import { $, toast, isAndroid } from './api.js';
import { icon } from './icons.js';
import { refreshStatus } from './status.js';
import * as frases from './frases.js';
import * as estudar from './estudar.js';
import * as estudarAnki from './estudar-anki.js';
import * as texto from './texto.js';
import * as config from './config.js';
import * as setup from './setup.js';
import * as insets from './insets.js';
import * as home from './home.js';
import * as send from './send.js';
import * as update from './update.js';
import * as back from './back.js';
import * as addCards from './add-cards.js';
import * as covers from './covers.js';
import * as studyFurigana from './study-furigana.js';
import * as deckMenu from './deck-menu.js';
import * as deckCards from './deck-cards.js';
import * as wordPop from './word-pop.js';
import * as wordPhrases from './word-phrases.js';
import * as zoom from './zoom.js';
import { askStyle } from './style-picker.js';

document.documentElement.classList.toggle('android', isAndroid);
insets.init();

// Icons named in the markup (data-icon) go in front of the label.
document.querySelectorAll('[data-icon]').forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

document.querySelectorAll('.tab').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
  }),
);

// External links open in the system browser (the webview doesn't open new windows).
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[target=_blank]');
  if (!a || !window.__TAURI__.opener) return;
  e.preventDefault();
  window.__TAURI__.opener.openUrl(a.href).catch((err) => toast(String(err), true));
});

for (const m of [frases, estudar, estudarAnki, texto, config, setup, home, update, send, back, addCards, covers, studyFurigana, deckMenu, deckCards, wordPop, wordPhrases, zoom]) m.init();

$('#statusDot').addEventListener('click', (e) => config.openSection(e.currentTarget.dataset.section || 'sobre'));

config
  .loadSettings()
  .catch((e) => toast(String(e), true))
  .then(() => {
    estudar.renderDecks();
    home.renderHome();
    const firstSteps = () => {
      if (!config.getLoaded().setup_done) setup.openSetup();
    };
    const loaded = config.getLoaded();
    if (loaded.ui_style) return firstSteps();
    askStyle(
      (ui_style) => config.applyAppearance({ ...loaded, ui_style }),
      (ui_style) =>
        config
          .saveSettingsNow({ ui_style })
          .then(() => config.applyAppearance(config.getLoaded()))
          .catch((e) => toast(String(e), true))
          .finally(firstSteps),
    );
  });
refreshStatus();
if (!isAndroid) $('#word').focus(); // on the phone it would raise the keyboard over the screen
