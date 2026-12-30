import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  backgroundSubagents,
  type SessionSubagent,
  sessionSubagents,
} from '../src/renderer/session-subagents.ts';
import type {
  Run,
  Step,
  Subagent,
  SubagentChild,
} from '../src/shared/protocol.ts';

const child = (
  task: string,
  status: SubagentChild['status'],
  changes: Partial<SubagentChild> = {},
): SubagentChild => ({
  agent: 'worker',
  task,
  status,
  steps: [],
  tools: 0,
  sessionFile: `/${task}.jsonl`,
  ...changes,
});

const step = (
  id: string,
  subagent: Partial<Subagent> & Pick<Subagent, 'children'>,
  status: Step['status'] = 'done',
): Step => ({
  id,
  tool: 'subagent',
  target: '',
  meta: '',
  tone: 'plain',
  status,
  subagent: {background: false, ...subagent},
});

const run = (id: string, steps: Step[], changes: Partial<Run> = {}): Run => ({
  id,
  prompt: '',
  steps,
  answer: '',
  status: 'done',
  ...changes,
});

const tasks = (entries: SessionSubagent[]) =>
  entries.map(entry => `${entry.child.task}: ${entry.child.status}`);

void test('subagents since the last message come first, and earlier ones are apart, the latest first', () => {
  const list = sessionSubagents([
    run('1', [step('a', {children: [child('oldest', 'done')]})]),
    run('2', [step('b', {children: [child('older', 'error')]})]),
    run('3', [
      step(
        'c',
        {
          children: [
            child('map', 'done'),
            child('write', 'running'),
            child('review', 'pending'),
          ],
        },
        'running',
      ),
    ]),
  ]);
  assert.deepEqual(tasks(list.now), [
    'map: done',
    'write: running',
    'review: pending',
  ]);
  assert.deepEqual(tasks(list.earlier), ['older: error', 'oldest: done']);
  assert.equal(list.working, 1, 'one that waits to start is not at work');
  assert.deepEqual(
    list.now.map(entry => entry.key),
    ['c:0', 'c:1', 'c:2'],
  );
});

void test('a background subagent stays listed while it works, and once its result arrived until the next message', () => {
  const launch = run('1', [
    step('a', {
      background: true,
      asyncId: 'bg',
      children: [child('watch', 'done')],
    }),
  ]);
  const working = sessionSubagents([launch, run('2', [])]);
  assert.deepEqual(tasks(working.now), ['watch: running']);
  assert.equal(working.working, 1);

  const reported = [
    launch,
    run('2', [], {
      notice: {
        runIds: ['bg'],
        agent: 'worker',
        status: 'completed',
        text: 'Nothing changed',
      },
    }),
  ];
  const ended = sessionSubagents(reported);
  assert.deepEqual(tasks(ended.now), ['watch: done']);
  assert.equal(ended.working, 0);
  const next = sessionSubagents([...reported, run('3', [])]);
  assert.deepEqual(tasks(next.now), []);
  assert.deepEqual(tasks(next.earlier), ['watch: done']);
  assert.equal(
    backgroundSubagents(reported).get('/watch.jsonl')?.output,
    'Nothing changed',
  );
});

void test('one that waits for the main agent, or whose call never started it, is not at work', () => {
  const list = sessionSubagents([
    run('1', [
      step('a', {children: [child('refused', 'pending')]}, 'error'),
      step(
        'b',
        {children: [child('ask', 'running', {waitingOn: 'main'})]},
        'running',
      ),
    ]),
    run('2', []),
  ]);
  assert.equal(list.working, 0);
  assert.deepEqual(tasks(list.now), ['ask: running']);
  assert.deepEqual(tasks(list.earlier), ['refused: pending']);
});

void test('only background subagents, and those a call left running, are looked up by their session file', () => {
  const found = backgroundSubagents([
    run('1', [
      step('a', {
        children: [
          child('plain', 'done'),
          child('left', 'running', {detached: true}),
        ],
      }),
      step('b', {background: true, children: [child('bg', 'running')]}),
    ]),
  ]);
  assert.deepEqual([...found.keys()], ['/left.jsonl', '/bg.jsonl']);
});
