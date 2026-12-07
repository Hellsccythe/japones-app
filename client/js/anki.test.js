import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ankiMessage } from './anki.js';

test('known codes get a friendly message and the install help', () => {
  assert.deepEqual(ankiMessage('anki:not_running'), { text: 'O Anki não está aberto. Abra o Anki e tente de novo.', help: true });
  assert.deepEqual(ankiMessage('anki:no_addon'), { text: 'Falta o add-on AnkiConnect no Anki.', help: true });
  assert.equal(ankiMessage('anki:incompatible:5').text, 'O AnkiConnect instalado (versão 5) é antigo. Atualize o add-on.');
});

test('any other error passes through without help', () => {
  assert.deepEqual(ankiMessage('Error: disco cheio'), { text: 'Error: disco cheio', help: false });
});

test('an add-on protected by apiKey says what to do', () => {
  const m = ankiMessage('AnkiConnect: valid api key must be provided');
  assert.match(m.text, /apiKey/);
  assert.equal(m.help, true);
});

test('syncing without an AnkiWeb login says where to log in', () => {
  const m = ankiMessage('AnkiConnect: sync: auth not configured');
  assert.match(m.text, /login no AnkiWeb dentro do Anki/);
  assert.equal(m.help, false);
});

test('a busy Anki is not reported as closed', () => {
  assert.deepEqual(ankiMessage('anki:busy'), { text: 'O Anki não respondeu a tempo. Veja se há uma janela aberta nele.', help: false });
});

test('AnkiDroid problems say what to do, without the add-on help', () => {
  for (const code of ['anki:droid_missing', 'anki:droid_permission', 'anki:sync_wait']) {
    assert.equal(ankiMessage(code).help, false);
  }
  assert.match(ankiMessage('anki:droid_missing').text, /Instale o AnkiDroid e abra-o uma vez/);
  assert.match(ankiMessage('anki:droid_permission').text, /permissão/);
  assert.match(ankiMessage('anki:sync_wait').text, /2 minutos/);
});
