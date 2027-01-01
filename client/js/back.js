// Android's back button: closes what is open, one step at a time, and asks
// before leaving the app. The rules are in back-rules.js.

import { $, invoke, isAndroid } from './api.js';
import { backAction } from './back-rules.js';
import { showHome } from './home.js';
import { closeWordPop } from './word-pop.js';

const shown = (el) => !!el && el.getClientRects().length > 0;
const click = (sel) => $(sel)?.click();

const CLOSE = '#sendClose, #setupClose, #quickClose, #closeLicenses, #addCardsClose, #coverClose, #modelAskClose, #deckCardsClose, #deckMenuClose, #cardEditClose, #wordPhrasesClose, #moveCardsClose';

/** The open window on top, if any (the exit question aside). */
function topOverlay() {
  const open = [...document.querySelectorAll('.overlay:not(.hidden)')].filter((o) => o.id !== 'exitAsk');
  return open.at(-1) ?? null;
}

function state() {
  const overlay = topOverlay();
  const tab = document.querySelector('.tab.active')?.dataset.tab ?? 'frases';
  return {
    exitAsk: !$('#exitAsk').classList.contains('hidden'),
    overlay: overlay && {
      canBack: shown(overlay.querySelector('#sendBack')),
      canClose: !!overlay.querySelector(CLOSE),
    },
    wordPop: shown($('#wordPop')),
    deckEdit: shown($('#deckEdit')),
    selection: shown($('#selBar')) || shown($('#textSelBar')),
    studying: shown($('#studyView')) || shown($('#ankiSession')),
    configSection: tab === 'config' && $('.cfg').classList.contains('open'),
    tab,
    results: tab === 'frases' && $('#examples').children.length > 0,
    homeDetails: shown($('#homeDetails')),
  };
}

const askExit = (open) => $('#exitAsk').classList.toggle('hidden', !open);

const ACTIONS = {
  'cancel-exit': () => askExit(false),
  'overlay-back': () => topOverlay().querySelector('#sendBack').click(),
  'overlay-close': () => topOverlay().querySelector(CLOSE).click(),
  stay: () => {},
  'close-word-pop': closeWordPop,
  'close-deck-edit': () => click('#closeDeckEdit'),
  'clear-selection': () => (shown($('#selBar')) ? click('#clearSel') : click('#textClearSel')),
  'leave-study': () => (shown($('#studyView')) ? click('#leaveStudy') : click('#ankiLeave')),
  'config-list': () => $('.cfg').classList.remove('open'),
  'go-frases': () => click('.tab[data-tab=frases]'),
  'clear-search': () => showHome(),
  'close-home-details': () => click('#home [data-title]'),
  'ask-exit': () => askExit(true),
};

export const onBack = () => ACTIONS[backAction(state())]();

export function init() {
  $('#exitStay').addEventListener('click', () => askExit(false));
  $('#exitLeave').addEventListener('click', () => invoke('exit_app'));
  if (isAndroid) window.__TAURI__.app.onBackButtonPress(onBack);
}
