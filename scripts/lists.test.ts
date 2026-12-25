import assert from 'node:assert/strict';
import test from 'node:test';
import {type MarkdownList, parseList} from '../src/renderer/lists.ts';

/** A list on one line: its kind, then its items, each with the lists and code blocks in it. */
const shape = ({ordered, start, items}: MarkdownList): string => {
  const inside = items.map(parts =>
    parts
      .map(part => {
        switch (part.kind) {
          case 'text':
            return part.lines.join(' ');
          case 'list':
            return shape(part.list);
          case 'code':
            return `<${part.fence.info}|${part.fence.code}|${part.fence.closed ? '' : 'open'}>`;
        }
      })
      .join(' '),
  );
  return `${ordered ? `ol${start}` : 'ul'}[${inside.join(', ')}]`;
};

/** The list that starts on line `from`, and the line after it. */
function parse(text: string, from = 0) {
  const found = parseList(text.split('\n'), from);
  return found && [shape(found.list), found.end];
}

void test('items further in become lists under the item above them', () => {
  assert.deepEqual(
    parse('- a\n  - b\n    1. c\n    2. d\n  - e\n- f\n\nafter'),
    ['ul[a ul[b ol1[c, d], e], f]', 6],
  );
});

void test('an ordered list keeps its first number, and its count across a nested list', () => {
  assert.deepEqual(parse('4. a\n   - b\n5. c'), ['ol4[a ul[b], c]', 3]);
});

void test('a tab nests as four spaces do, and one space does not', () => {
  assert.deepEqual(parse('* a\n\t* b\n * c'), ['ul[a ul[b], c]', 3]);
});

void test('coming back out part of the way nests under the same item', () => {
  assert.deepEqual(parse('- a\n    - b\n  - c\n- d'), [
    'ul[a ul[b] ul[c], d]',
    4,
  ]);
});

void test('indented text goes on with its item, and anything else ends the list', () => {
  assert.deepEqual(parse('- a\n  more\n  - b\n    still b\nafter'), [
    'ul[a more ul[b still b]]',
    4,
  ]);
});

void test('a blank line ends the list unless something further in follows', () => {
  assert.deepEqual(parse('- a\n\n  - b\n\n- c'), ['ul[a ul[b]]', 3]);
  assert.deepEqual(parse('- a\n\n  more\n\nafter'), ['ul[a more]', 3]);
  assert.deepEqual(parse('- a\n\n\n'), ['ul[a]', 1]);
});

void test('each part knows the line it starts on', () => {
  const lines = ({items}: MarkdownList): unknown[] =>
    items.flat().map(part => {
      return part.kind === 'list' ? lines(part.list) : part.line;
    });
  const text =
    'text\n- a\n  more\n  - b\n\n    later\n- ```js\n  x\n  ```\n- c';
  const found = parseList(text.split('\n'), 1);
  assert.deepEqual(found && lines(found.list), [2, [4, 6], 7, 10]);
});

void test('a list can start on any line, and only where there is an item', () => {
  assert.deepEqual(parse('text\n- a', 1), ['ul[a]', 2]);
  assert.equal(parse('text\n- a'), undefined);
  assert.equal(parse('-not an item'), undefined);
  assert.equal(parse('', 3), undefined);
});

void test('a code block belongs to the item it is indented under', () => {
  assert.deepEqual(
    parse('1. a\n   ```bash\n   npm ci\n   ```\n2. b\n\nafter'),
    ['ol1[a <bash|npm ci|>, b]', 5],
  );
  assert.deepEqual(
    parse('1. a\n\n   ```bash\n   npm ci\n\n   npm test\n   ```\n\n2. b'),
    ['ol1[a <bash|npm ci\n\nnpm test|>]', 7],
  );
});

void test('text and lists after a code block stay in its item, in order', () => {
  assert.deepEqual(parse('- a\n  ```\n  x\n  ```\n  b\n  - c\n\n  d\n- e'), [
    'ul[a <|x|> b ul[c] d, e]',
    9,
  ]);
});

void test('a code block leaves the nested lists it is not indented under', () => {
  assert.deepEqual(
    parse('- a\n  - b\n    ```\n    x\n    ```\n  ```\n  y\n  ```\n  - c'),
    ['ul[a ul[b <|x|>] <|y|> ul[c]]', 9],
  );
});

void test('lines that look like items are code inside a code block', () => {
  assert.deepEqual(parse('- a\n  ```yaml\n  - x\n  1. y\n  ```\n- b'), [
    'ul[a <yaml|- x\n1. y|>, b]',
    6,
  ]);
});

void test('an item can be a code block', () => {
  assert.deepEqual(parse('- ```js\n  x\n    y\n  ```\n- b'), [
    'ul[<js|x\n  y|>, b]',
    5,
  ]);
});

void test('a code block still being written is open', () => {
  assert.deepEqual(parse('- a\n  ```js\n  x'), ['ul[a <js|x|open>]', 3]);
});

void test('a code block at the margin ends the list', () => {
  assert.deepEqual(parse('- a\n```\nx\n```'), ['ul[a]', 1]);
});
