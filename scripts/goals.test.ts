import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createEventBus} from '@earendil-works/pi-coding-agent';
import {
  GoalIndex,
  goalPrompt,
  nudgeText,
  pausedGoal,
  settleGoal,
  workflowHeld,
} from '../src/main/goals.ts';
import {
  GOAL_CONTINUATIONS,
  isGoalCommand,
  type SessionGoal,
} from '../src/shared/goals.ts';

const active: SessionGoal = {
  text: 'Ship the parser',
  status: 'active',
  continuations: 2,
};
/** A run that ended by itself with nothing left to wait for. */
const ended = {
  outcome: 'completed',
  continuing: false,
  hold: undefined,
  told: active.text,
} as const;

function inFolder(work: (file: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-goals-'));
    try {
      await work(join(dir, 'session-goals.json'));
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  };
}

void test('without a goal the system prompt stays byte-identical', () => {
  const prompt = 'Existing pi prompt\r\n\nUnicode: 日本語 中文\t  ';
  assert.equal(goalPrompt(prompt, undefined, false), prompt);
  assert.equal(goalPrompt(prompt, undefined, true), prompt);
});

void test('only an active goal outside Plan mode tells the agent to keep working', () => {
  const working = goalPrompt('Base.', active, false);
  assert.ok(working.startsWith('Base.\n\n'));
  assert.match(working, /Ship the parser[\s\S]*update_goal/);
  for (const other of [
    goalPrompt('Base.', active, true),
    goalPrompt('Base.', pausedGoal(active, 'user'), false),
    goalPrompt('Base.', {...active, status: 'complete'}, false),
  ]) {
    assert.match(other, /^Base\.\n\n.*Ship the parser$/);
    assert.doesNotMatch(other, /update_goal/);
  }
});

void test('a run that ends early goes on, counted, without repeating a goal the model knows', () => {
  const next = settleGoal(active, ended);
  assert.deepEqual(next?.goal, {...active, continuations: 3});
  assert.equal(next.nudge, nudgeText(3));
  assert.doesNotMatch(next.nudge ?? '', /Ship the parser/);
  assert.match(
    settleGoal(active, {...ended, told: 'Something else'})?.nudge ?? '',
    /Ship the parser/,
  );
});

void test('a goal does not go on past the limit, after an error, or over anything else', () => {
  assert.deepEqual(
    settleGoal({...active, continuations: GOAL_CONTINUATIONS}, ended),
    {
      goal: {
        text: active.text,
        status: 'paused',
        reason: 'limit',
        continuations: GOAL_CONTINUATIONS,
      },
    },
  );
  assert.deepEqual(settleGoal(active, {...ended, outcome: 'error'}), {
    goal: pausedGoal(active, 'error'),
  });
  for (const run of [
    {...ended, outcome: 'aborted'},
    {...ended, continuing: true},
    {...ended, hold: 'background'},
    {...ended, hold: 'plan'},
    {...ended, hold: 'queued'},
  ] as const) {
    assert.equal(settleGoal(active, run), undefined);
  }
  assert.equal(settleGoal(pausedGoal(active, 'user'), ended), undefined);
  assert.equal(settleGoal({...active, status: 'complete'}, ended), undefined);
});

void test('a workflow holds a session only for that session, and only while it says so', () => {
  const events = createEventBus();
  const session = {};
  assert.equal(workflowHeld(events, session), false);
  let holds = true;
  events.on('workflow:mutex:v1', attempt => {
    if (
      attempt &&
      typeof attempt === 'object' &&
      'session' in attempt &&
      attempt.session === session
    ) {
      Object.assign(attempt, {busy: holds});
    }
  });
  assert.equal(workflowHeld(events, session), true);
  assert.equal(workflowHeld(events, {}), false);
  holds = false;
  assert.equal(workflowHeld(events, session), false);
});

void test('only /goal itself counts as the goal command', () => {
  assert.deepEqual(
    ['/goal', '/goal clear', '/goal\nShip it', '/goals', 'Set a /goal'].map(
      isGoalCommand,
    ),
    [true, true, true, false, false],
  );
});

void test(
  'goals are saved per session, and damaged ones are left out',
  inFolder(async file => {
    const index = new GoalIndex(file);
    await index.set('a', active);
    await index.set('b', pausedGoal(active, 'blocked', 'Needs a key'));
    const again = new GoalIndex(file);
    assert.deepEqual(again.get('a'), active);
    assert.equal(again.get('b')?.note, 'Needs a key');
    await again.delete('a');
    await again.delete('never there');
    const saved: unknown = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(saved, {b: again.get('b')});
    writeFileSync(
      file,
      JSON.stringify({
        good: active,
        empty: {...active, text: ' '},
        status: {...active, status: 'running'},
        reason: {...active, reason: 'because'},
        count: {...active, continuations: 'two'},
        none: null,
      }),
    );
    const mixed = new GoalIndex(file);
    assert.deepEqual(
      ['good', 'empty', 'status', 'reason', 'count', 'none'].filter(id =>
        mixed.get(id),
      ),
      ['good'],
    );
    writeFileSync(file, 'not JSON');
    assert.equal(new GoalIndex(file).get('good'), undefined);
  }),
);

void test(
  'loading a session pauses a goal nothing works on any more, and only that',
  inFolder(async file => {
    const index = new GoalIndex(file);
    await index.set('active', active);
    await index.set('limit', pausedGoal(active, 'limit'));
    await index.set('done', {...active, status: 'complete', note: 'Shipped'});
    for (const id of ['active', 'limit', 'done', 'none']) {
      await index.loaded(id);
    }
    assert.deepEqual(index.get('active'), pausedGoal(active, 'interrupted'));
    assert.equal(index.get('limit')?.reason, 'limit');
    assert.equal(index.get('done')?.status, 'complete');
    assert.equal(index.get('none'), undefined);
  }),
);

void test(
  'a fork gets the goal paused and afresh, and a reopened session gets it as it was',
  inFolder(async file => {
    const index = new GoalIndex(file);
    const done: SessionGoal = {...active, status: 'complete', note: 'Shipped'};
    await index.set('active', active);
    await index.set('done', done);
    for (const from of ['active', 'done']) {
      await index.forked(from, `${from} fork`);
      assert.deepEqual(index.get(`${from} fork`), {
        text: active.text,
        status: 'paused',
        reason: 'forked',
        continuations: 0,
      });
    }
    assert.deepEqual([index.get('active'), index.get('done')], [active, done]);
    await index.forked('none', 'none fork');
    assert.equal(index.get('none fork'), undefined);
    await index.reopened('new id', done);
    assert.deepEqual(index.get('new id'), done);
    await index.reopened('another', undefined);
    assert.equal(index.get('another'), undefined);
  }),
);
