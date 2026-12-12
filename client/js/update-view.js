// What the update notice says (pure: no Tauri, no DOM).

export const offerText = (version) => `A versão ${version} está disponível.`;

/** After "Atualizar" on the phone; on the PC the app restarts instead. */
export const afterInstall = (status) =>
  status === 'permission'
    ? 'Permita que o Japonês App instale atualizações e volte ao app: a instalação continua sozinha.'
    : 'Confirme a instalação na tela do Android.';

const SIX_HOURS = 6 * 3600_000;

/** Coming back to the app: look for a new version again, at most every six hours. */
export const lookAgain = (lastMs, nowMs) => nowMs - lastMs >= SIX_HOURS;
