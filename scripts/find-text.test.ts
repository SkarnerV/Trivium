import assert from 'node:assert/strict';
import test from 'node:test';
import {matchesAcross} from '../src/renderer/find-text.ts';
import {finder} from '../src/renderer/json-structure.ts';

/** Each match as "piece:offset-piece:offset". */
function found(pieces: string[], text: string): string[] {
  const find = finder(text);
  assert.ok(find);
  return matchesAcross(pieces, find).map(
    ({from, to}) => `${from.piece}:${from.offset}-${to.piece}:${to.offset}`,
  );
}

void test('every match is found, whatever its case', () => {
  assert.deepEqual(found(['Read, then read'], 'read'), [
    '0:0-0:4',
    '0:11-0:15',
  ]);
});

void test('a match may run over pieces, as code colored by syntax has them', () => {
  assert.deepEqual(
    found(['const c = ', 'new', ' ', 'RpcClient', '();'], 'new Rpc'),
    ['1:0-3:3'],
  );
});

void test('a match that fills a piece starts and ends in it', () => {
  assert.deepEqual(found(['a', 'read', 'b'], 'read'), ['1:0-1:4']);
});

void test('empty pieces take no part in a match', () => {
  assert.deepEqual(found(['', 'ab', '', 'cd', ''], 'bc'), ['1:1-3:1']);
  assert.deepEqual(found([], 'a'), []);
});

void test('what is looked for is text, not a pattern', () => {
  assert.deepEqual(found(['a.c abc (x'], 'a.c'), ['0:0-0:3']);
  assert.deepEqual(found(['a.c abc (x'], '(x'), ['0:8-0:10']);
});
