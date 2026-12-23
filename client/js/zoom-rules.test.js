import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, stepZoom, savedZoom, percent, zoomKey } from './zoom-rules.js';

test('zoom goes level by level and stops at the ends', () => {
  assert.equal(stepZoom(1, 1), 1.1);
  assert.equal(stepZoom(1, -1), 0.9);
  assert.equal(stepZoom(LEVELS.at(-1), 1), LEVELS.at(-1));
  assert.equal(stepZoom(LEVELS[0], -1), LEVELS[0]);
});

test('an unknown saved level is 100%', () => {
  assert.equal(savedZoom('1.25'), 1.25);
  assert.equal(savedZoom(null), 1);
  assert.equal(savedZoom('9'), 1);
  assert.equal(percent(0.67), '67%');
});

test('Ctrl with plus, minus or zero, on the keyboard and the number pad', () => {
  assert.equal(zoomKey({ key: '=', code: 'Equal' }), 1);
  assert.equal(zoomKey({ key: '+', code: 'NumpadAdd' }), 1);
  assert.equal(zoomKey({ key: '-', code: 'Minus' }), -1);
  assert.equal(zoomKey({ key: '0', code: 'Digit0' }), 0);
  assert.equal(zoomKey({ key: 'c', code: 'KeyC' }), null);
});
