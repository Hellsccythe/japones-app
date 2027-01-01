import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backAction } from './back-rules.js';

const base = { tab: 'frases' };

test('the exit question closes first', () => {
  assert.equal(backAction({ ...base, exitAsk: true, overlay: { canBack: true } }), 'cancel-exit');
});

test('an open window goes one step back, then closes', () => {
  assert.equal(backAction({ ...base, overlay: { canBack: true, canClose: true } }), 'overlay-back');
  assert.equal(backAction({ ...base, overlay: { canBack: false, canClose: true } }), 'overlay-close');
  // The first-run style question has no close: back does nothing there.
  assert.equal(backAction({ ...base, overlay: { canBack: false, canClose: false } }), 'stay');
});

test('then the deck form, the selection and the study session', () => {
  assert.equal(backAction({ ...base, deckEdit: true, selection: true }), 'close-deck-edit');
  assert.equal(backAction({ ...base, selection: true, studying: true }), 'clear-selection');
  assert.equal(backAction({ tab: 'estudar', studying: true }), 'leave-study');
});

test('a settings section goes back to the list of sections', () => {
  assert.equal(backAction({ tab: 'config', configSection: true }), 'config-list');
});

test('other tabs go back to Frases, and search results to the home screen', () => {
  assert.equal(backAction({ tab: 'texto' }), 'go-frases');
  assert.equal(backAction({ tab: 'frases', results: true }), 'clear-search');
});

test('with nothing left to close, ask before leaving the app', () => {
  assert.equal(backAction({ tab: 'frases' }), 'ask-exit');
});

test('the open details on the home screen close before leaving', () => {
  assert.equal(backAction({ tab: 'frases', homeDetails: true }), 'close-home-details');
});

test('the box of a word closes before the review', () => {
  assert.equal(backAction({ ...base, wordPop: true, studying: true }), 'close-word-pop');
});
