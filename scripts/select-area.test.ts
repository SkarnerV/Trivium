import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isSelectAll,
  lineRanges,
  mentionText,
  splitMentions,
  withMentions,
} from '../src/renderer/select-area.ts';

const key = (
  value: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>>,
) => ({
  key: value,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

void test('Select all is Ctrl+A, or ⌘A on macOS, with no other modifier', () => {
  assert.equal(isSelectAll(key('a', {ctrlKey: true}), false), true);
  assert.equal(isSelectAll(key('A', {ctrlKey: true}), false), true);
  assert.equal(isSelectAll(key('a', {metaKey: true}), true), true);
  assert.equal(isSelectAll(key('a', {metaKey: true}), false), false);
  assert.equal(isSelectAll(key('a', {ctrlKey: true}), true), false);
  assert.equal(
    isSelectAll(key('a', {ctrlKey: true, shiftKey: true}), false),
    false,
  );
  assert.equal(isSelectAll(key('b', {ctrlKey: true}), false), false);
});

void test('line numbers read as runs', () => {
  assert.equal(lineRanges([12]), '12');
  assert.equal(lineRanges([14, 12, 13]), '12-14');
  assert.equal(lineRanges([10, 11, 12, 40, 42, 43]), '10-12, 40, 42-43');
});

void test('a mention names the file and lines, then quotes the text in a fence longer than any in it', () => {
  assert.equal(
    mentionText('src/a.ts', [3, 4], 'one\ntwo'),
    '@src/a.ts:3-4\n```\none\ntwo\n```\n',
  );
  assert.equal(
    mentionText('README.md', [7], 'use ```js'),
    '@README.md:7\n````\nuse ```js\n````\n',
  );
});

void test('a message goes out with its mentions quoted first, each apart', () => {
  const one = {id: '1', rel: 'a.ts', lines: [2], text: 'x'};
  const two = {id: '2', rel: 'b.ts', lines: [5, 6], text: 'y\nz'};
  assert.equal(
    withMentions('why?', [one, two]),
    '@a.ts:2\n```\nx\n```\n\n@b.ts:5-6\n```\ny\nz\n```\n\nwhy?',
  );
  assert.equal(withMentions('', [one]), '@a.ts:2\n```\nx\n```');
  assert.equal(withMentions('hi'), 'hi');
});

void test('a sent message comes apart into the mentions and text it went out with', () => {
  const sent = [
    {id: '1', rel: 'src/a:b.ts', lines: [2, 3, 4, 9], text: 'x\n\n```js'},
    {id: '2', rel: 'b.ts', lines: [5], text: ''},
  ];
  for (const message of ['why?\n\nand this', '']) {
    const split = splitMentions(withMentions(message, sent));
    assert.equal(split.message, message);
    assert.deepEqual(
      split.mentions.map(({rel, lines, text}) => ({rel, lines, text})),
      sent.map(({rel, lines, text}) => ({rel, lines, text})),
    );
  }
  assert.deepEqual(splitMentions('@someone: hi'), {
    mentions: [],
    message: '@someone: hi',
  });
});
