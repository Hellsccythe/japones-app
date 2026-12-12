import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerText, afterInstall, lookAgain } from './update-view.js';

test('the notice names the new version', () => {
  assert.equal(offerText('0.4.0'), 'A versão 0.4.0 está disponível.');
});

test('on the phone, missing permission says the update goes on by itself', () => {
  assert.match(afterInstall('permission'), /Permita .* e volte ao app/);
  assert.match(afterInstall('permission'), /continua sozinha/);
  assert.match(afterInstall('installing'), /Confirme/);
});

test('back in the app, look again only after six hours', () => {
  const h = 3600_000;
  assert.equal(lookAgain(0, 5 * h), false);
  assert.equal(lookAgain(0, 6 * h), true);
  assert.equal(lookAgain(10 * h, 12 * h), false);
});
