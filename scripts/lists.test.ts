import assert from 'node:assert/strict';
import test from 'node:test';
import {type MarkdownList, parseList} from '../src/renderer/lists.ts';

/** A list on one line: its kind, then its items, each with the lists nested in it. */
const shape = ({ordered, start, items}: MarkdownList): string => {
  const inside = items.map(({lines, nested}) =>
    [...lines, ...nested.map(shape)].join(' '),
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

void test('a blank line ends the list unless a nested one follows', () => {
  assert.deepEqual(parse('- a\n\n  - b\n\n- c'), ['ul[a ul[b]]', 3]);
  assert.deepEqual(parse('- a\n\n\n'), ['ul[a]', 1]);
});

void test('a list can start on any line, and only where there is an item', () => {
  assert.deepEqual(parse('text\n- a', 1), ['ul[a]', 2]);
  assert.equal(parse('text\n- a'), undefined);
  assert.equal(parse('-not an item'), undefined);
  assert.equal(parse('', 3), undefined);
});
