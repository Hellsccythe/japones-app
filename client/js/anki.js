// Friendly text for the Anki and AnkiDroid error codes the backend sends.

const MESSAGES = {
  'anki:not_running': 'O Anki não está aberto. Abra o Anki e tente de novo.',
  'anki:no_addon': 'Falta o add-on AnkiConnect no Anki.',
};
// No install help: that screen is about the PC's add-on.
const PLAIN = {
  'anki:busy': 'O Anki não respondeu a tempo. Veja se há uma janela aberta nele.',
  'anki:droid_missing': 'Instale o AnkiDroid e abra-o uma vez; depois tente de novo.',
  'anki:droid_permission': 'O app ainda não tem permissão para ver o AnkiDroid.',
  'anki:sync_wait': 'O AnkiDroid só aceita outro pedido de sincronização depois de 2 minutos.',
};

/** `help` says whether "Ver como instalar" is worth offering. */
export function ankiMessage(err) {
  const code = String(err);
  if (PLAIN[code]) return { text: PLAIN[code], help: false };
  if (MESSAGES[code]) return { text: MESSAGES[code], help: true };
  if (code.includes('auth not configured'))
    return { text: 'Faça login no AnkiWeb dentro do Anki (botão Sync) e tente de novo.', help: false };
  if (code.includes('valid api key must be provided'))
    return { text: 'O AnkiConnect pede uma chave (apiKey). Apague o valor de apiKey nas opções do add-on e reinicie o Anki.', help: true };
  const old = code.match(/^anki:incompatible:(\d+)$/);
  if (old) return { text: `O AnkiConnect instalado (versão ${old[1]}) é antigo. Atualize o add-on.`, help: true };
  return { text: code, help: false };
}
