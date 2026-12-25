import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isSelectAll,
  isTooLong,
  lineRanges,
  mentionText,
  sourceLines,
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

void test('lines selected in a drawn file are quoted from its source, with what the drawing leaves out', () => {
  const source =
    '# Plan\r\n\r\n- **One** of two\r\n\r\n```ts\r\nrun();\r\n```\r\n\r\nEnd';
  const quote = (lines: number[], text: string, partial = false) =>
    sourceLines({lines, text, partial}, source);
  assert.deepEqual(quote([3, 6, 9], 'One of two\nrun();\nEnd'), {
    lines: [3, 4, 5, 6, 7, 8, 9],
    text: '- **One** of two\n\n```ts\nrun();\n```\n\nEnd',
  });
  assert.deepEqual(quote([3], 'One of two'), {
    lines: [3],
    text: '- **One** of two',
  });
  assert.deepEqual(quote([3], 'One of', true), {lines: [3], text: 'One of'});
  assert.deepEqual(quote([], ''), {lines: [], text: ''});
  // Code and diffs show the text as it is, and a diff's lines can have gaps.
  assert.deepEqual(
    sourceLines({lines: [3, 6], text: 'a\nb', partial: false}, undefined),
    {lines: [3, 6], text: 'a\nb'},
  );
});

void test('a mention holds as much text as an attached file, counted in bytes', () => {
  assert.equal(isTooLong('a'.repeat(1024 * 1024)), false);
  assert.equal(isTooLong('a'.repeat(1024 * 1024 + 1)), true);
  // Three bytes each.
  assert.equal(isTooLong('字'.repeat(349_525)), false);
  assert.equal(isTooLong('字'.repeat(349_526)), true);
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

void test('a mention of text that has no lines says which slides it is on, or that it is quoted as shown', () => {
  assert.equal(
    mentionText('deck.pptx', [3], 'Revenue', true),
    '@deck.pptx (slide 3)\n```\nRevenue\n```\n',
  );
  assert.equal(
    mentionText('deck.pptx', [3, 4], 'Revenue\nCosts', true),
    '@deck.pptx (slides 3-4)\n```\nRevenue\nCosts\n```\n',
  );
  assert.equal(
    mentionText('report.pdf', [], 'Summary'),
    '@report.pdf (as shown)\n```\nSummary\n```\n',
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
    {id: '3', rel: 'q3 (final).pptx', lines: [2, 5], slides: true, text: 'a'},
    {id: '4', rel: 'report.pdf', lines: [], text: 'b'},
  ];
  for (const message of ['why?\n\nand this', '']) {
    const split = splitMentions(withMentions(message, sent));
    assert.equal(split.message, message);
    assert.deepEqual(
      split.mentions.map(mention => ({...mention, id: ''})),
      sent.map(mention => ({...mention, id: ''})),
    );
  }
  assert.deepEqual(splitMentions('@someone: hi'), {
    mentions: [],
    message: '@someone: hi',
  });
  const quoted = '@someone see this\n```\nx\n```';
  assert.deepEqual(splitMentions(quoted), {mentions: [], message: quoted});
});
