import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test, {after} from 'node:test';
import type {
  ToolCall,
  ToolCallContent,
  ToolCallUpdate,
} from '@agentclientprotocol/sdk';
import {
  type AgentSessionEvent,
  SessionManager,
} from '@earendil-works/pi-coding-agent';
import {
  editedPaths,
  permissionAnswers,
  permissionQuestion,
  readOptions,
  toolParts,
  toolResult,
} from '../src/main/acp-events.ts';
import {AcpReply} from '../src/main/acp-reply.ts';
import {branchMessages, RunTracker} from '../src/main/transcript.ts';
import {SESSION_MODES} from '../src/shared/acp-agents.ts';

/** What an agent says over ACP, as the steps, answers and questions the window shows. */

const cwd = mkdtempSync(join(tmpdir(), 'trivium-acp-events-'));
after(() => rm(cwd, {recursive: true, force: true}));

const text = (value: string): ToolCallContent => ({
  type: 'content',
  content: {type: 'text', text: value},
});
const call = (value: Partial<ToolCall>): ToolCall => ({
  toolCallId: 'a',
  title: 'Do it',
  ...value,
});

/** One reply, shown as it comes in and saved as a session file has it. */
function setUp(files: Record<string, string> = {}) {
  const manager = SessionManager.inMemory(cwd);
  const tracker = new RunTracker([]);
  const events: AgentSessionEvent[] = [];
  const emit = (event: AgentSessionEvent) => {
    events.push(event);
    tracker.apply(event);
  };
  const reply = new AcpReply({
    cwd,
    provider: 'custom.test',
    model: 'large',
    emit,
    save: message => {
      manager.appendMessage(message);
    },
    read: path => files[path],
  });
  const message = {
    role: 'user' as const,
    content: [{type: 'text' as const, text: 'Go'}],
    timestamp: Date.now(),
  };
  emit({type: 'message_start', message});
  manager.appendMessage(message);
  return {
    reply,
    events,
    manager,
    say: (value: string, from?: string) =>
      reply.say('text', {type: 'text', text: value}, from),
    think: (value: string) =>
      reply.say('thinking', {type: 'text', text: value}),
    tool: (value: Partial<ToolCall> & {toolCallId: string}) =>
      reply.tool(value satisfies ToolCallUpdate),
    settle: (aborted = false) => emit({type: 'agent_settled', aborted}),
    run: () => tracker.current()?.run ?? assert.fail(),
    /** The run as a session opened again shows it. */
    again: () =>
      new RunTracker(branchMessages(manager.getBranch())).current()?.run ??
      assert.fail(),
  };
}

/** What a step says, without what only a run that is going has. */
const said = ({steps, answer}: {steps: object[]; answer: string}) => ({
  answer,
  steps: steps.map(step => ({
    ...step,
    startedAt: undefined,
    durationMs: undefined,
  })),
});

void test('a reply reads the same while it comes in and once its session is opened again', () => {
  const {think, say, tool, reply, settle, run, again, manager} = setUp();
  think('First, ');
  think('the greeting.');
  assert.equal(run().steps[0]?.status, 'running');
  say('Let me ');
  assert.equal(run().steps[0]?.status, 'done', 'thinking is over');
  say('look.');
  assert.equal(run().answer, 'Let me look.');
  const path = join(cwd, 'greeting.txt');
  tool({
    toolCallId: '1',
    title: 'Read greeting.txt',
    kind: 'read',
    status: 'in_progress',
    locations: [{path}],
  });
  assert.equal(run().answer, '', 'what came before a tool is a step');
  tool({toolCallId: '1', status: 'completed', content: [text('Hello\nBye')]});
  tool({
    toolCallId: '2',
    title: '`npm test`',
    kind: 'execute',
    status: 'pending',
    rawInput: {command: 'npm test'},
  });
  tool({toolCallId: '2', status: 'in_progress'});
  tool({toolCallId: '2', content: [text('```console\none\ntwo\n```')]});
  assert.equal(run().steps[3]?.tail, 'one\ntwo');
  tool({toolCallId: '2', status: 'completed'});
  say('It works', 'm1');
  say(' now.', 'm1');
  say('Anything else?', 'm2');
  reply.end('stop');
  settle();
  assert.equal(run().status, 'done');
  assert.deepEqual(
    run().steps.map(({tool, target, meta, status}) => [
      tool,
      target,
      meta,
      status,
    ]),
    [
      ['think', 'First, the greeting.', '', 'done'],
      ['note', 'Let me look.', '', 'done'],
      ['read', 'greeting.txt', '2 lines', 'done'],
      ['bash', 'npm test', '', 'done'],
    ],
  );
  // The agent's messages stay paragraphs of their own.
  assert.equal(run().answer, 'It works now.\n\nAnything else?');
  assert.deepEqual(said(again()), said(run()));
  // As in pi's files, results follow the message that asked for them.
  assert.deepEqual(
    branchMessages(manager.getBranch()).map(message =>
      message.role === 'assistant' ? message.stopReason : message.role,
    ),
    ['user', 'toolUse', 'toolResult', 'toolUse', 'toolResult', 'stop'],
  );
});

void test('tools that run at once keep their order, and their message waits for all of them', () => {
  const {say, tool, reply, settle, run, again, manager} = setUp();
  tool({toolCallId: 'slow', title: 'Slow', kind: 'search', status: 'pending'});
  tool({toolCallId: 'fast', title: 'Fast', kind: 'search', status: 'pending'});
  tool({toolCallId: 'fast', status: 'completed'});
  say('Meanwhile.');
  assert.equal(manager.getBranch().length, 1, 'nothing is saved out of order');
  tool({toolCallId: 'slow', status: 'completed', title: 'Slow, found 3'});
  reply.end('stop');
  settle();
  assert.deepEqual(
    run().steps.map(step => step.target),
    ['Slow, found 3', 'Fast'],
  );
  assert.equal(run().answer, 'Meanwhile.');
  assert.deepEqual(said(again()), said(run()));
  // What comes once a call has ended changes nothing.
  tool({toolCallId: 'slow', title: 'Too late'});
  assert.equal(run().steps[0]?.target, 'Slow, found 3');
});

void test('an edit shows its lines where they are in the file, before it is allowed and after', () => {
  const before = 'a\nb\nc\nd\ne\nf\ng\nh\n';
  const path = join(cwd, 'letters.txt');
  const files = {[path]: before};
  const {tool, reply, settle, run, again} = setUp(files);
  // Some agents send whole files, and some only the lines around the change.
  tool({
    toolCallId: '1',
    title: 'Edit letters.txt',
    kind: 'edit',
    status: 'pending',
    content: [{type: 'diff', path, oldText: 'f\ng', newText: 'f\nG'}],
  });
  const [step] = run().steps;
  assert.deepEqual(
    step?.diff?.filter(line => line.kind !== 'hunk'),
    [
      {kind: 'ctx', oldNo: 6, newNo: 6, text: 'f'},
      {kind: 'del', oldNo: 7, text: 'g'},
      {kind: 'add', newNo: 7, text: 'G'},
    ],
  );
  files[path] = before.replace('g', 'G');
  tool({toolCallId: '1', status: 'completed'});
  reply.end('stop');
  settle();
  assert.deepEqual(run().steps[0]?.diff, step?.diff);
  assert.equal(run().steps[0]?.meta, '+1 −1');
  assert.equal(run().steps[0]?.target, 'letters.txt');
  assert.deepEqual(said(again()), said(run()));
  assert.deepEqual(reply.edited(), [path]);
});

void test('a call that edits several files is a step for each, and one that fails changed none', () => {
  const {tool, reply, settle, run, again} = setUp();
  const content: ToolCallContent[] = ['one.txt', 'two.txt'].map(name => ({
    type: 'diff',
    path: join(cwd, name),
    oldText: null,
    newText: 'x\ny\n',
  }));
  // It says only later which files it is about.
  tool({toolCallId: '1', title: 'Edit', kind: 'edit', status: 'pending'});
  tool({toolCallId: '1', status: 'in_progress', content});
  tool({toolCallId: '1', status: 'completed'});
  tool({
    toolCallId: '2',
    title: 'Edit',
    kind: 'edit',
    status: 'failed',
    content: [
      {type: 'diff', path: join(cwd, 'no.txt'), oldText: 'a', newText: 'b'},
      text('```\nPermission denied\n```'),
    ],
  });
  reply.end('stop');
  settle();
  assert.deepEqual(
    run().steps.map(({tool, target, meta, status, diff, output}) => [
      tool,
      target,
      meta,
      status,
      diff,
      output,
    ]),
    [
      ['write', 'one.txt', '+2', 'done', undefined, ''],
      ['write', 'two.txt', '+2', 'done', undefined, ''],
      ['edit', 'no.txt', 'error', 'error', undefined, 'Permission denied'],
    ],
  );
  assert.deepEqual(said(again()), said(run()));
  assert.deepEqual(reply.edited(), [
    join(cwd, 'one.txt'),
    join(cwd, 'two.txt'),
  ]);
});

void test('a reply that breaks off keeps what there was and says why', () => {
  const stopped = setUp();
  stopped.say('I was about to');
  stopped.tool({
    toolCallId: '1',
    title: 'npm run build',
    kind: 'execute',
    status: 'in_progress',
    content: [text('building…')],
  });
  stopped.reply.end('aborted');
  stopped.settle(true);
  assert.equal(stopped.run().status, 'aborted');
  assert.equal(stopped.run().steps[1]?.status, 'error');
  assert.equal(stopped.run().steps[1]?.output, 'building…');
  assert.equal(stopped.run().steps[1]?.target, 'npm run build');
  assert.deepEqual(said(stopped.again()), said(stopped.run()));
  assert.equal(stopped.again().error, undefined);

  // An error that comes before any answer has a message of its own to carry it.
  const failed = setUp();
  failed.reply.end('error', 'The model is overloaded.');
  failed.settle();
  for (const run of [failed.run(), failed.again()]) {
    assert.equal(run.status, 'error');
    assert.equal(run.error, 'The model is overloaded.');
  }
  // An agent that ends its turn without saying how a tool went has not failed at it.
  const vague = setUp();
  vague.tool({toolCallId: '1', title: 'Look', kind: 'search'});
  vague.reply.end('stop');
  vague.settle();
  assert.equal(vague.run().steps[0]?.status, 'done');
});

void test('a reply says how long the agent took from when it had what it answers', async () => {
  const {say, tool, reply, settle, run} = setUp();
  await new Promise(done => setTimeout(done, 40));
  tool({toolCallId: '1', title: 'Look', kind: 'search', status: 'pending'});
  tool({toolCallId: '1', status: 'completed'});
  await new Promise(done => setTimeout(done, 40));
  say('Done');
  reply.end('stop');
  settle();
  const {reply: timing} = run();
  assert.ok(
    (timing?.durationMs ?? 0) >= 35 && (timing?.durationMs ?? 0) < 1000,
  );
  assert.equal(timing?.output, 0, 'ACP gives no count, so no speed is shown');
});

void test('every kind of tool has a name the thread can word', () => {
  const parts = (value: Partial<ToolCall>) =>
    toolParts(call(value), cwd, () => undefined);
  const at = {locations: [{path: join(cwd, 'src', 'a.ts')}]};
  assert.deepEqual(parts({kind: 'read', ...at, rawInput: {limit: 5}}), [
    {name: 'read', args: {limit: 5, path: 'src/a.ts'}},
  ]);
  assert.deepEqual(parts({kind: 'delete', ...at}), [
    {name: 'delete', args: {path: 'src/a.ts'}},
  ]);
  assert.deepEqual(parts({kind: 'read', locations: [{path: '/etc/hosts'}]}), [
    {name: 'read', args: {path: '/etc/hosts'}},
  ]);
  assert.deepEqual(parts({kind: 'read', title: 'Read the docs'}), [
    {name: 'tool', args: {title: 'Read the docs'}},
  ]);
  assert.deepEqual(parts({kind: 'execute', title: '`ls -a`'}), [
    {name: 'bash', args: {command: 'ls -a'}, details: {exitUnknown: true}},
  ]);
  for (const kind of ['search', 'fetch', 'move'] as const) {
    assert.deepEqual(
      parts({kind, title: 'Look up x', rawInput: {query: 'x'}}),
      [{name: kind, args: {title: 'Look up x', query: 'x'}}],
    );
  }
  for (const kind of ['think', 'switch_mode', 'other', undefined] as const) {
    assert.deepEqual(parts({kind, title: 'Plan', rawInput: ['odd']}), [
      {name: 'tool', args: {title: 'Plan'}},
    ]);
  }
});

void test("a call that is no more than its tool's name shows what the tool was given", () => {
  const {tool, reply, settle, run, again} = setUp();
  const path = join(cwd, 'greeting.txt');
  const use = (title: string, rawInput: Record<string, string>) => {
    const about = {toolCallId: title, title, kind: 'other'} as const;
    tool({...about, status: 'in_progress', rawInput});
    tool({toolCallId: title, status: 'completed', content: [text('a\nb')]});
  };
  use('bash', {command: 'npm test', description: 'Run the tests'});
  use('Read', {path});
  use('write', {[['file', 'path'].join('_')]: path, content: 'one\ntwo\n'});
  use('edit', {path: 'greeting.txt', old: 'one', new: 'three'});
  use('web_fetch', {url: 'https://example.com'});
  use('wait', {});
  reply.end('stop');
  settle();
  assert.deepEqual(
    run().steps.map(({tool, target, meta}) => [tool, target, meta]),
    [
      ['bash', 'npm test', ''],
      ['read', 'greeting.txt', '2 lines'],
      ['write', 'greeting.txt', '+2'],
      ['edit', 'greeting.txt', ''],
      ['tool', 'web_fetch https://example.com', ''],
      ['tool', 'wait', ''],
    ],
  );
  assert.deepEqual(said(again()), said(run()));
  // Whether it gives the path whole or from the project, it is one file.
  assert.deepEqual(reply.edited(), [path]);
  // What its agent does say of a call stands.
  assert.deepEqual(
    toolParts(
      call({title: 'read', kind: 'search', rawInput: {pattern: 'x'}}),
      cwd,
      () => undefined,
    ),
    [{name: 'search', args: {title: 'read x', pattern: 'x'}}],
  );
});

void test('what a tool gives back is its text and images, or its raw output', () => {
  assert.deepEqual(
    toolResult(
      call({
        content: [
          text('one'),
          {
            type: 'content',
            content: {type: 'image', data: 'AAAA', mimeType: 'image/png'},
          },
          {
            type: 'content',
            content: {
              type: 'resource_link',
              name: 'Docs',
              uri: 'https://example.com',
            },
          },
        ],
        rawOutput: 'not this',
      }),
    ),
    [
      {type: 'text', text: 'one'},
      {type: 'image', data: 'AAAA', mimeType: 'image/png'},
      {type: 'text', text: '[Docs](https://example.com)'},
    ],
  );
  assert.deepEqual(toolResult(call({rawOutput: 'plain'})), [
    {type: 'text', text: 'plain'},
  ]);
  assert.deepEqual(toolResult(call({rawOutput: {found: 2}})), [
    {type: 'text', text: '{\n  "found": 2\n}'},
  ]);
  assert.deepEqual(toolResult(call({})), []);
  // A fence inside the text is part of it.
  assert.deepEqual(toolResult(call({content: [text('a\n```\nb\n```')]})), [
    {type: 'text', text: 'a\n```\nb\n```'},
  ]);
});

void test('a command that prints beside its updates shows its output and how it ended, without its shell', () => {
  const {tool, reply, settle, run, again} = setUp();
  const [output, ended, code] = [
    'terminal_output_delta',
    'terminal_exit',
    'exit_code',
  ];
  const print = (data: string) => ({[output]: {data}});
  const exit = (exitCode: number) => ({[ended]: {[code]: exitCode}});
  const start = (toolCallId: string, command: string) =>
    tool({
      toolCallId,
      kind: 'execute',
      status: 'in_progress',
      content: [{type: 'terminal', terminalId: toolCallId}],
      rawInput: {command, cwd},
    });
  start('1', "/bin/zsh -lc 'ls && cat a.txt'");
  tool({toolCallId: '1', _meta: print('\u001b[32ma.txt\u001b[0m\r\n')});
  tool({toolCallId: '1', _meta: print('10%\r100%\nHello')});
  assert.equal(run().steps[0]?.meta, 'running');
  assert.equal(run().steps[0]?.tail, 'a.txt\n100%\nHello');
  tool({
    toolCallId: '1',
    status: 'completed',
    _meta: {...print(', friend\n'), ...exit(0)},
  });
  // The whole output comes at the end when a part of it was left out before.
  start('2', 'npm test');
  tool({toolCallId: '2', _meta: print('two\n')});
  tool({
    toolCallId: '2',
    status: 'completed',
    content: [text('one\ntwo')],
    _meta: exit(2),
  });
  // A script with arguments of its own needs its shell.
  start('3', "bash -c 'echo $0' me");
  tool({toolCallId: '3', status: 'failed', _meta: exit(1)});
  reply.end('stop');
  settle();
  assert.deepEqual(
    run().steps.map(({target, meta, output}) => [target, meta, output]),
    [
      ['ls && cat a.txt', 'exit 0', 'a.txt\n100%\nHello, friend'],
      ['npm test', 'exit 2', 'one\ntwo\n\nCommand exited with code 2'],
      ["bash -c 'echo $0' me", 'exit 1', 'Command exited with code 1'],
    ],
  );
  assert.deepEqual(said(again()), said(run()));
});

void test('a permission question says what the agent wants to do, with its own answers', () => {
  const ask = (value: Partial<ToolCall>) =>
    permissionQuestion('Scripted', call(value), cwd);
  assert.equal(
    ask({kind: 'execute', rawInput: {command: 'rm -rf dist'}}),
    'Let Scripted run this command?\n\nrm -rf dist',
  );
  assert.equal(
    ask({
      kind: 'edit',
      content: [
        {type: 'diff', path: join(cwd, 'a.ts'), oldText: 'a', newText: 'b'},
      ],
    }),
    'Let Scripted edit this file?\n\na.ts',
  );
  assert.equal(
    ask({
      kind: 'edit',
      content: ['a.ts', 'b.ts'].map(name => ({
        type: 'diff',
        path: join(cwd, name),
        newText: 'b',
      })),
    }),
    'Let Scripted edit these files?\n\na.ts\nb.ts',
  );
  assert.equal(
    ask({kind: 'delete', locations: [{path: join(cwd, 'a.ts')}]}),
    'Let Scripted delete this file?\n\na.ts',
  );
  assert.equal(
    ask({title: 'bash', rawInput: {command: 'rm -rf dist'}}),
    'Let Scripted run this command?\n\nrm -rf dist',
  );
  assert.equal(
    ask({title: 'web_fetch', rawInput: {url: 'https://example.com'}}),
    'Let Scripted do this?\n\nweb_fetch\n\n{\n  "url": "https://example.com"\n}',
  );
  assert.equal(
    ask({
      kind: 'switch_mode',
      title: 'Ready to code?',
      content: [text('1. X')],
    }),
    'Let Scripted do this?\n\nReady to code?\n\n1. X',
  );
  assert.ok(ask({content: [text('x'.repeat(9000))]}).length < 1700);
  assert.deepEqual(
    [
      ...permissionAnswers([
        {optionId: '1', name: 'Allow', kind: 'allow_once'},
        {optionId: '2', name: 'Allow', kind: 'allow_always'},
        {optionId: '3', name: ' ', kind: 'reject_once'},
      ]),
    ],
    [
      ['Allow', '1'],
      ['Allow (2)', '2'],
      ['3', '3'],
    ],
  );
});

void test("an agent's options and its modes read the same", () => {
  const modes = {
    currentModeId: 'ask',
    availableModes: [
      {id: 'ask', name: 'Ask'},
      {id: 'code', name: 'Code', description: 'Edits files'},
    ],
  };
  const [mode] = readOptions({modes});
  assert.deepEqual(mode, {
    id: SESSION_MODES,
    name: 'Mode',
    category: 'mode',
    value: 'ask',
    choices: [
      {value: 'ask', name: 'Ask'},
      {value: 'code', name: 'Code', description: 'Edits files'},
    ],
  });
  // One that lists them both ways has them once.
  const both = readOptions({
    modes,
    configOptions: [
      {
        type: 'select',
        id: 'mode',
        name: 'Mode',
        category: 'mode',
        currentValue: 'ask',
        options: [{value: 'ask', name: 'Ask'}],
      },
      {type: 'boolean', id: 'web', name: 'Web search', currentValue: true},
    ],
  });
  assert.deepEqual(
    both.map(option => option.id),
    ['mode'],
  );
  assert.deepEqual(readOptions({configOptions: null, modes: null}), []);
});

void test('only what a call says it changed counts as edited', async () => {
  const path = join(cwd, 'a.txt');
  writeFileSync(path, 'a');
  assert.equal(await readFile(path, 'utf8'), 'a');
  const where = {locations: [{path}]};
  assert.deepEqual(editedPaths(call({kind: 'read', ...where})), []);
  assert.deepEqual(editedPaths(call({kind: 'execute', ...where})), []);
  assert.deepEqual(editedPaths(call({kind: 'delete', ...where})), [path]);
  assert.deepEqual(
    editedPaths(call({kind: 'edit', status: 'failed', ...where})),
    [],
  );
  assert.deepEqual(
    editedPaths(
      call({kind: 'other', content: [{type: 'diff', path, newText: 'b'}]}),
    ),
    [path],
  );
});
