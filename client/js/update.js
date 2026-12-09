// New versions: a notice when the app opens, and a button in Configurações › Sobre.

import { $, invoke, toast, busy } from './api.js';
import { offerText, afterInstall } from './update-view.js';

let offered = null;

function show(update) {
  offered = update;
  $('#updateText').textContent = offerText(update.version);
  $('#updateBar').classList.remove('hidden');
}

/** `asked`: the person tapped the button, so say something either way. */
async function look(asked) {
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
  $('#updateNow').addEventListener('click', (e) => {
    if (!offered) return;
    busy(e.currentTarget, async () => toast(afterInstall(await invoke('update_install'))), 'Baixando…');
  });
  $('#updateLater').addEventListener('click', () => $('#updateBar').classList.add('hidden'));
  $('#checkUpdate').addEventListener('click', (e) => busy(e.currentTarget, () => look(true), 'Procurando…'));
  look(false);
}
