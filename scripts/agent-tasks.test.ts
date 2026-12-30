import assert from 'node:assert/strict';
import {join} from 'node:path';
import test from 'node:test';
import {
  resolveTask,
  ruleFor,
  taskDescription,
} from '../src/main/agent-tasks.ts';
import type {AgentCall} from '../src/main/acp-events.ts';
import {decide, noApprovals} from '../src/main/permission-gate.ts';
import {writerOf} from '../src/main/writer-lock.ts';
import type {AgentInfo} from '../src/shared/acp-agents.ts';
import type {PermissionModeId} from '../src/shared/permissions.ts';

/** Tasks for another agent: who may be asked, for what, and what the agent may then do. The sessions are in host-agents.test.ts. */

const choices = (...values: string[]) =>
  values.map(value => ({value, name: value.toUpperCase()}));
const codex: AgentInfo = {
  id: 'codex-acp',
  name: 'Codex',
  command: 'npx',
  args: [],
  env: {},
  defaults: {},
  signIn: [],
  images: false,
  levels: {},
  state: 'ready',
  tasks: true,
  options: [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      value: 'gpt-6-luna',
      choices: choices('gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-luna'),
    },
    {
      id: 'effort',
      name: 'Effort',
      category: 'thought_level',
      value: 'low',
      choices: choices('low', 'medium'),
    },
  ],
};
const claude: AgentInfo = {
  ...codex,
  id: 'claude',
  name: 'Claude Code',
  tasks: false,
};

void test('the tool names who takes tasks, on which models, and who may not yet', () => {
  assert.equal(taskDescription([]), undefined);
  const text = taskDescription([codex, claude]) ?? '';
  assert.match(
    text,
    /- Codex; models gpt-6-sol, gpt-6-luna, gpt-5\.6-luna; thinking low, medium/,
  );
  assert.match(text, /hasn't allowed to take tasks: Claude Code\./);
});

void test('a task names an agent, a model and a level as people write them, and nothing else is guessed', () => {
  const ask = (input: Partial<Parameters<typeof resolveTask>[1]>) =>
    resolveTask([codex, claude], {agent: 'codex', ...input});
  assert.equal(ask({}).chosen, undefined);
  assert.deepEqual(ask({model: 'GPT-6-Luna', thinking: 'Medium'}).chosen, {
    model: 'gpt-6-luna',
    thinkingLevel: 'medium',
  });
  // A level alone goes with the model that new sessions start with.
  assert.deepEqual(ask({thinking: 'medium'}).chosen, {
    model: 'gpt-6-luna',
    thinkingLevel: 'medium',
  });
  // What the main agent first tried: close to two models, so it has to say which.
  assert.throws(
    () => ask({model: '6-luna:medium'}),
    /Did you mean: gpt-6-luna, gpt-5\.6-luna\. The thinking level goes in "thinking"/,
  );
  assert.throws(() => ask({model: 'opus'}), /It has: gpt-6-sol/);
  assert.throws(() => ask({thinking: 'max'}), /It has: low, medium/);
  assert.throws(
    () => ask({agent: 'gemini'}),
    /The user added: Codex, Claude Code/,
  );
  assert.throws(() => ask({agent: 'Claude Code'}), /isn't allowed/);
  assert.throws(
    () => resolveTask([{...codex, state: 'needs-auth'}], {agent: 'Codex'}),
    /sign in first/,
  );
});

void test("what an agent asks leave for goes by the permission mode's own rules", () => {
  const cwd = join(import.meta.dirname, 'project');
  const run = (command: string): AgentCall => ({
    toolCallId: '1',
    title: command,
    kind: 'execute',
    rawInput: {command},
  });
  const edit = (path: string): AgentCall => ({
    toolCallId: '2',
    title: 'Edit',
    kind: 'edit',
    content: [{type: 'diff', path, oldText: 'a', newText: 'b'}],
  });
  const remove = (path: string): AgentCall => ({
    toolCallId: '3',
    title: 'Delete',
    kind: 'delete',
    locations: [{path}],
  });
  const other: AgentCall = {
    toolCallId: '4',
    title: 'Call a server',
    kind: 'other',
  };
  const inside = join(cwd, 'a.ts');
  const outside = join(import.meta.dirname, 'b.ts');
  const rules = (call: AgentCall) =>
    (['plan', 'ask', 'edits', 'auto', 'bypass'] as PermissionModeId[]).map(
      mode => ruleFor(mode, call, cwd),
    );
  assert.deepEqual(rules(run('npm test')), [
    'ask',
    'ask',
    'ask',
    'allow',
    'allow',
  ]);
  assert.deepEqual(rules(run('git push')), [
    'ask',
    'ask',
    'ask',
    'ask',
    'allow',
  ]);
  assert.deepEqual(rules(edit(inside)), [
    'deny',
    'ask',
    'allow',
    'allow',
    'allow',
  ]);
  assert.deepEqual(rules(edit(outside)), [
    'deny',
    'ask',
    'ask',
    'ask',
    'allow',
  ]);
  assert.deepEqual(rules(remove(inside)), [
    'deny',
    'ask',
    'allow',
    'allow',
    'allow',
  ]);
  assert.deepEqual(rules(remove(outside)), [
    'deny',
    'ask',
    'ask',
    'ask',
    'allow',
  ]);
  assert.deepEqual(rules(other), ['ask', 'ask', 'ask', 'ask', 'allow']);
  for (const call of [run('cat .env'), edit(join(cwd, '.env'))]) {
    assert.deepEqual(rules(call), Array(5).fill('deny'));
  }
});

void test('handing over a task is asked about where commands are, and it may write', () => {
  const input = {agent: 'Codex', task: 'Fix it'};
  const approved = noApprovals();
  const action = (mode: PermissionModeId) =>
    decide(mode, 'agent_task', input, '/project', approved).action;
  assert.deepEqual(
    (['plan', 'ask', 'edits', 'auto', 'bypass'] as const).map(action),
    ['deny', 'ask', 'ask', 'allow', 'allow'],
  );
  const asked = decide('ask', 'agent_task', input, '/project', approved);
  assert.ok(asked.action === 'ask' && asked.remember?.kind === 'command');
  approved.commands.add(asked.remember.prefix);
  assert.equal(action('ask'), 'allow');
  assert.equal(action('plan'), 'deny');
  assert.equal(writerOf('agent_task', input, '/project'), 'Codex');
});
