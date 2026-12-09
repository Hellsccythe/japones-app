// What the update notice says (pure: no Tauri, no DOM).

export const offerText = (version) => `A versão ${version} está disponível.`;

/** After "Atualizar" on the phone; on the PC the app restarts instead. */
export const afterInstall = (status) =>
  status === 'permission'
    ? 'Permita que o Japonês App instale atualizações e toque em Atualizar de novo.'
    : 'Confirme a instalação na tela do Android.';
