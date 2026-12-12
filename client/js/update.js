// New versions: a notice when the app opens, and a button in Configurações › Sobre.

import { $, invoke, toast, busy } from './api.js';
import { offerText, afterInstall, lookAgain } from './update-view.js';

let offered = null;
let lastLook = 0;
/** Sent to Android's "install unknown apps" page: go on when the person is back. */
let waitingPermission = false;

function show(update) {
  offered = update;
  $('#updateText').textContent = offerText(update.version);
  $('#updateBar').classList.remove('hidden');
}

/** `asked`: the person tapped the button, so say something either way. */
async function look(asked) {
  lastLook = Date.now();
  try {
    const update = await invoke('update_check');
    if (update) show(update);
    else if (asked) toast('Você já está na versão mais nova.');
  } catch (err) {
    // At start-up, being offline is not worth a message.
    if (asked) toast('Não consegui procurar atualização: ' + err, true);
  }
}

export function init() {
  const install = (btn, ask) =>
    busy(btn, async () => {
      const status = await invoke('update_install', { ask });
      waitingPermission = status === 'permission';
      // Back without allowing it: say nothing; the button still works.
      if (ask || status !== 'permission') toast(afterInstall(status));
    }, 'Baixando…');
  $('#updateNow').addEventListener('click', (e) => offered && install(e.currentTarget, true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (waitingPermission && offered) {
      waitingPermission = false;
      install($('#updateNow'), false);
    } else if (lookAgain(lastLook, Date.now())) look(false);
  });
  $('#updateLater').addEventListener('click', () => $('#updateBar').classList.add('hidden'));
  $('#checkUpdate').addEventListener('click', (e) => busy(e.currentTarget, () => look(true), 'Procurando…'));
  look(false);
}
