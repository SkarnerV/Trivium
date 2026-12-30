import assert from 'node:assert/strict';
import test from 'node:test';
import type {SessionSummary} from '../src/shared/protocol.ts';
import {
  canSettle,
  IDLE_DAYS,
  nextThread,
  threadList,
  type ThreadMark,
} from '../src/renderer/threads.ts';

const DAY = 24 * 60 * 60_000;
const NOW = 1000 * DAY;
const daysAgo = (days: number) => NOW - days * DAY;

/** A session started, and last written to, so many days ago. */
const session = (
  path: string,
  started: number,
  written = started,
  rest: Partial<SessionSummary> = {},
): SessionSummary => ({
  path,
  id: path,
  cwd: '/project',
  title: path,
  app: 'code',
  created: daysAgo(started),
  modified: daysAgo(written),
  messageCount: 2,
  running: false,
  unread: false,
  chat: false,
  archived: false,
  ...rest,
});

/** No session has a question on screen. */
const NOBODY: ReadonlySet<string> = new Set();

const settledSince = (days: number): ThreadMark => ({
  settled: true,
  at: daysAgo(days),
});
const backSince = (days: number): ThreadMark => ({
  settled: false,
  at: daysAgo(days),
});

const shape = (
  sessions: SessionSummary[],
  marks: Record<string, ThreadMark> = {},
  pinned: Record<string, boolean> = {},
) => {
  const {active, settled} = threadList(sessions, marks, pinned, NOBODY, NOW);
  return [
    active.map(item => item.path),
    settled.map(item => [item.session.path, (NOW - item.at) / DAY]),
  ];
};

void test('active sessions start with the latest message', () => {
  const [a, b, c] = [session('a', 5), session('b', 3), session('c', 1)];
  assert.deepEqual(shape([a, b, c]), [['c', 'b', 'a'], []]);
  assert.deepEqual(shape([{...a, modified: NOW}, b, c]), [['a', 'c', 'b'], []]);
});

void test('a session is away while its agent works, and first once it is done', () => {
  const groups = (
    sessions: SessionSummary[],
    asking = NOBODY,
    pinned: Record<string, boolean> = {},
  ) => {
    const {active, working} = threadList(sessions, {}, pinned, asking, NOW);
    return [active, working].map(group => group.map(({path}) => path));
  };
  const idle = [session('new', 1), session('old', 6)];
  const works = session('works', 9, 0, {running: true});
  assert.deepEqual(groups([...idle, works]), [['new', 'old'], ['works']]);
  assert.deepEqual(groups([...idle, {...works, running: false}]), [
    ['works', 'new', 'old'],
    [],
  ]);
  // A question is the user's turn, whether the list of sessions or the question on screen says so first.
  for (const [list, asking] of [
    [[...idle, {...works, needsYou: true}], NOBODY],
    [[...idle, works], new Set(['works'])],
  ] as const) {
    assert.deepEqual(groups([...list], asking, {new: true}), [
      ['works', 'new', 'old'],
      [],
    ]);
  }
  // At work they keep their places, whichever wrote last.
  const both = [works, session('later', 2, 1, {running: true})];
  assert.deepEqual(groups(both), [[], ['later', 'works']]);
});

void test('a settled session stays settled until a message newer than that', () => {
  const marks = {a: settledSince(2)};
  assert.deepEqual(shape([session('a', 5, 3)], marks), [[], [['a', 2]]]);
  assert.deepEqual(shape([session('a', 5, 2)], marks), [[], [['a', 2]]]);
  assert.deepEqual(shape([session('a', 5, 1)], marks), [['a'], []]);
});

void test('a session settles by itself once it is idle for long enough, counted from its latest message', () => {
  const almost = IDLE_DAYS - 0.01;
  assert.deepEqual(shape([session('a', 90, almost)]), [['a'], []]);
  assert.deepEqual(shape([session('a', 90, IDLE_DAYS)]), [
    [],
    [['a', IDLE_DAYS]],
  ]);
  // Brought back by hand, it has as long again.
  const idle = [session('a', 90, 60)];
  assert.deepEqual(shape(idle, {a: backSince(almost)}), [['a'], []]);
  assert.deepEqual(shape(idle, {a: backSince(IDLE_DAYS)}), [
    [],
    [['a', IDLE_DAYS]],
  ]);
});

void test('a session that works, asks something or is pinned stays active', () => {
  const marks = {
    works: settledSince(1),
    asks: settledSince(1),
    pinned: settledSince(1),
  };
  const list = [
    session('works', 40, 30, {running: true}),
    session('asks', 41, 30, {needsYou: true}),
    session('pinned', 42, 30),
  ];
  assert.deepEqual(shape(list, marks, {pinned: true}), [
    ['asks', 'pinned'],
    [],
  ]);
  const {working} = threadList(list, marks, {}, NOBODY, NOW);
  assert.deepEqual(
    working.map(({path}) => path),
    ['works'],
  );
});

void test('a session that came back goes above those last written to before it did, below pinned ones', () => {
  const list = [
    session('old', 30, 20),
    session('new', 1),
    session('middle', 4),
    session('pinned', 6),
  ];
  assert.deepEqual(shape(list, {old: backSince(2)}, {pinned: true})[0], [
    'pinned',
    'new',
    'old',
    'middle',
  ]);
});

void test('settled sessions start with the one settled last', () => {
  const list = [session('idle', 90, 20), session('a', 9, 5), session('b', 8)];
  assert.deepEqual(shape(list, {a: settledSince(1), b: settledSince(3)}), [
    [],
    [
      ['a', 1],
      ['b', 3],
      ['idle', 20],
    ],
  ]);
});

void test('archived sessions are in neither list', () => {
  const archived = {archived: true};
  assert.deepEqual(
    shape([session('a', 1, 1, archived), session('b', 90, 90, archived)]),
    [[], []],
  );
});

void test('a session can be settled unless it works, asks something or is still empty', () => {
  assert.equal(canSettle(session('a', 1)), true);
  assert.equal(canSettle(session('a', 1, 1, {running: true})), false);
  assert.equal(canSettle(session('a', 1, 1, {needsYou: true})), false);
  assert.equal(canSettle(session('a', 1, 1, {messageCount: 0})), false);
});

void test('the next session is the one below, or the first after the last, and one at work only without another', () => {
  const active = ['a', 'b', 'c'].map(path => session(path, 1));
  const working = [session('works', 1, 1, {running: true})];
  assert.equal(nextThread({active, working}, 'a'), 'b');
  assert.equal(nextThread({active, working}, 'c'), 'a');
  const last = {active: [session('a', 1)]};
  assert.equal(nextThread({...last, working}, 'a'), 'works');
  assert.equal(nextThread({...last, working: []}, 'a'), undefined);
});
