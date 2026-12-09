import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerText, afterInstall } from './update-view.js';

test('the notice names the new version', () => {
  assert.equal(offerText('0.4.0'), 'A versão 0.4.0 está disponível.');
});

test('on the phone, missing permission asks to tap again', () => {
  assert.match(afterInstall('permission'), /Permita .* e toque em Atualizar de novo/);
  assert.match(afterInstall('installing'), /Confirme/);
});
