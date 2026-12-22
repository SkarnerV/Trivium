import assert from 'node:assert/strict';
import test from 'node:test';
import {parseFence} from '../src/renderer/fences.ts';

function parse(text: string) {
  const found = parseFence(text.split('\n'), 0);
  return (
    found && [found.fence.info, found.fence.code, found.fence.closed, found.end]
  );
}

void test('code comes without its fences, up to the closing one', () => {
  assert.deepEqual(parse('```ts\na\n  b\n```\nafter'), [
    'ts',
    'a\n  b',
    true,
    4,
  ]);
  assert.deepEqual(parse('~~~\n```\n~~~'), ['', '```', true, 3]);
});

void test("the fence's indentation comes off the code, and only that much", () => {
  assert.deepEqual(parse('   ```py\n   if a:\n     b\n c\n   ```'), [
    'py',
    'if a:\n  b\nc',
    true,
    5,
  ]);
  assert.deepEqual(parse('\t```\n\t\tx\n\t```'), ['', '\tx', true, 3]);
});

void test('a longer fence holds shorter ones', () => {
  assert.deepEqual(parse('````md\n```js\nx\n```\n````'), [
    'md',
    '```js\nx\n```',
    true,
    5,
  ]);
});

void test('without a closing fence, the code runs to the end', () => {
  assert.deepEqual(parse('```js\nx\ny'), ['js', 'x\ny', false, 3]);
  assert.deepEqual(parse('```'), ['', '', false, 1]);
});

void test('inline code in three backquotes opens nothing', () => {
  assert.equal(parse('```npm ci``` installs it\nafter'), undefined);
  assert.equal(parse('text ```\nafter'), undefined);
});
