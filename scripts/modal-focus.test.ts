import assert from 'node:assert/strict';
import test from 'node:test';
import {wrappedFocus} from '../src/renderer/modal-focus.ts';

const controls = ['close', 'field', 'save'];

void test('Tab goes round from the last control to the first, and back', () => {
  assert.equal(wrappedFocus(controls, 'save', false), 'close');
  assert.equal(wrappedFocus(controls, 'close', true), 'save');
});

void test('between controls, the browser finds the next one', () => {
  assert.equal(wrappedFocus(controls, 'close', false), undefined);
  assert.equal(wrappedFocus(controls, 'field', false), undefined);
  assert.equal(wrappedFocus(controls, 'field', true), undefined);
  assert.equal(wrappedFocus(controls, 'save', true), undefined);
});

void test('focus on the page behind comes into the dialog', () => {
  assert.equal(wrappedFocus(controls, undefined, false), 'close');
  assert.equal(wrappedFocus(controls, undefined, true), 'save');
  assert.equal(wrappedFocus(controls, 'page', false), 'close');
});

void test('one control keeps focus, and none leaves nowhere to go', () => {
  assert.equal(wrappedFocus(['ok'], 'ok', false), 'ok');
  assert.equal(wrappedFocus(['ok'], 'ok', true), 'ok');
  assert.equal(wrappedFocus([], undefined, false), undefined);
});
