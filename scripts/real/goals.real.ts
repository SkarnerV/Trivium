/**
 * Session goals with the packages they have to give way to: the real pi-subagents and Plan mode. Opt-in, as
 * pi-subagents.real.ts is and for the same reasons: `npm run test:real`.
 *
 * Run it after changing the version of either package. That Plan mode answers the workflow protocol is its own promise;
 * without it goals would go on while the user reviews a plan.
 */
import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {GOAL_TOOL} from '../../src/shared/goals.ts';
import {type Real, startReal, until} from './harness.ts';
import {messageText, type Step} from './model-server.ts';

let real: Real;

before(async () => {
  real = await startReal();
});
after(async () => {
  await real.close();
});

const call =
  (name: string, input: Record<string, unknown>): Step =>
  () => ({tools: [{name, input}]});
const say =
  (text: string, delayMs?: number): Step =>
  () => ({text, delayMs});
/** The agent's requests for a script. Naming a session quotes the prompt too, but offers no tools. */
const asked = (script: string) =>
  real.model.seen.filter(
    request => request.script === script && request.tools.length > 0,
  );
const told = (script: string) =>
  asked(script).map(request =>
    messageText(request.messages.at(-1) ?? {role: ''}),
  );
const finish = call(GOAL_TOOL, {status: 'complete', summary: 'It is done.'});

void test('a goal waits for the subagents it started, and goes on from what they report', async () => {
  real.model.scripts.set('delegate', [
    call('subagent', {agent: 'scout', task: '@@look@@', async: true}),
    say('A scout is looking.'),
    say('The scout found it.'),
    finish,
    say('Done.'),
  ]);
  real.model.scripts.set('look', [say('Found it.', 4000)]);
  const path = await real.open();
  await real.prompt(path, '/goal @@delegate@@');
  await until(
    'the goal to wait',
    async () => (await real.view(path)).goalWaiting === 'background',
  );
  await real.settled(path);
  assert.equal(asked('delegate').length, 2, 'nothing went on meanwhile');
  assert.equal((await real.view(path)).goal?.continuations, 0);

  await until(
    'the goal',
    async () => (await real.view(path)).goal?.status === 'complete',
  );
  await real.settled(path);
  const {goal, goalWaiting} = await real.view(path);
  assert.deepEqual([goal?.continuations, goalWaiting], [1, undefined]);
  assert.equal(asked('delegate').length, 5);
  assert.equal(
    told('delegate').filter(text => text.includes('Automatic continuation'))
      .length,
    1,
  );
  // Subagents work on their task, not on the goal.
  const [child] = asked('look');
  assert.ok(child);
  assert.equal(child.tools.includes(GOAL_TOOL), false);
  assert.doesNotMatch(JSON.stringify(child.messages[0]), /session goal/i);
});

void test('a goal waits while Plan mode is on, then works on the accepted plan', async () => {
  real.model.scripts.set('plan', [
    call('plan_mode_complete', {plan: '# Ship it\n\n1. Write the parser.'}),
    say('Wrote half of it.'),
    finish,
    say('Done.'),
  ]);
  const path = await real.open(false);
  await real.host.send(path, '/plan start', 'prompt');
  const before = real.dialogs.length;
  await real.host.send(path, '/goal @@plan@@', 'prompt');
  // Its review needs an idle session, so nothing may go on before it.
  const review = await until('the review', () => real.dialogs[before]);
  assert.equal(asked('plan').length, 1);
  const waiting = await real.view(path);
  assert.deepEqual(
    [waiting.goal?.status, waiting.goal?.continuations, waiting.goalWaiting],
    ['active', 0, 'plan'],
  );

  real.reply(review, 'Implement here');
  await until(
    'the goal',
    async () => (await real.view(path)).goal?.status === 'complete',
  );
  await real.settled(path);
  assert.equal((await real.view(path)).goal?.continuations, 1);
  assert.deepEqual(
    asked('plan').map(request => request.tools.includes(GOAL_TOOL)),
    [false, true, true, true],
  );
  assert.match(told('plan')[2] ?? '', /Automatic continuation 1 of 5/);
});

void test('leaving Plan mode without a plan leaves the goal to the user', async () => {
  real.model.scripts.set('explore', [say('I looked around.')]);
  const path = await real.open(false);
  await real.host.send(path, '/plan start', 'prompt');
  await real.prompt(path, '/goal @@explore@@');
  await real.settled(path);
  assert.equal((await real.view(path)).goalWaiting, 'plan');
  assert.equal(asked('explore').length, 1);
  await real.host.send(path, '/plan exit', 'prompt');
  await until(
    'the goal to rest',
    async () => (await real.view(path)).goal?.status === 'paused',
  );
  assert.equal((await real.view(path)).goalWaiting, undefined);
  assert.equal(asked('explore').length, 1);
});
