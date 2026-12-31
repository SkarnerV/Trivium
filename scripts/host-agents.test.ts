import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import test, {after} from 'node:test';
import {sessionMarkdown} from '../src/main/export.ts';
import {handoverMessage} from '../src/main/transcript.ts';
import {builtInPackages} from '../src/shared/recommended.ts';
import type {
  HostEvent,
  SessionStatus,
  SessionView,
} from '../src/shared/protocol.ts';
import {addAgentPrompt} from '../src/renderer/add-agent.ts';
import {agentSteps} from '../src/renderer/agents.ts';
import {sessionSubagents} from '../src/renderer/session-subagents.ts';
import {
  type ModelMessage,
  messageText,
  ModelServer,
} from './real/model-server.ts';

/**
 * Sessions on an agent other than pi, as the window has them from the host: the scripted agent as a program of its own,
 * beside pi with a scripted model. The folders go in the environment before anything reads it.
 */

const dir = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'trivium-host-agents-')),
);
const folders = {
  agent: join(dir, 'agent'),
  home: join(dir, 'trivium'),
  project: join(dir, 'project'),
};
for (const folder of Object.values(folders)) {
  mkdirSync(folder, {recursive: true});
}
Object.assign(process.env, {
  PI_CODING_AGENT_DIR: folders.agent,
  TRIVIUM_HOME: folders.home,
  PI_OFFLINE: '1',
});
delete process.env.TRIVIUM_DEV_FAUX;

const model = new ModelServer();
writeFileSync(
  join(folders.agent, 'models.json'),
  JSON.stringify({
    providers: {
      scripted: {
        baseUrl: await model.start(),
        api: 'openai-completions',
        apiKey: 'none',
        models: [{id: 'helper', contextWindow: 200_000, maxTokens: 8000}],
      },
    },
  }),
);
writeFileSync(
  join(folders.agent, 'settings.json'),
  JSON.stringify({defaultProvider: 'scripted', defaultModel: 'helper'}),
);
const settingsFile = join(folders.home, 'settings.json');
writeFileSync(
  settingsFile,
  JSON.stringify({
    apps: {
      code: {
        disabled: [],
        added: [],
        removed: builtInPackages('code'),
        disabledSkills: [],
      },
    },
  }),
);
const childGate = join(folders.home, 'child-permissions.mjs');
writeFileSync(childGate, 'export default () => {};\n');

const {SessionHost} = await import('../src/main/host.ts');
const {AcpAgents} = await import('../src/main/acp-agents.ts');
const {AcpRegistry} = await import('../src/main/acp-registry.ts');
const {SettingsStore} = await import('../src/main/settings.ts');
const {DialogBroker} = await import('../src/main/dialogs.ts');
const {ServiceTracker} = await import('../src/main/services.ts');

const ID = 'custom.scripted';
const LARGE = `agent:${ID}/large`;

async function until<T>(
  what: string,
  read: () => T | undefined | false,
): Promise<T> {
  for (let tries = 0; ; tries++) {
    const value = read();
    if (value !== undefined && value !== false) {
      return value;
    }
    assert.ok(tries < 1500, `Timed out waiting for ${what}`);
    await new Promise(done => setTimeout(done, 10));
  }
}

/** Trivium as it starts, with what its window would show. */
async function start() {
  const events: HostEvent[] = [];
  let answer: string | undefined = 'Allow once';
  const emit = (event: HostEvent) => {
    events.push(event);
    if (event.type === 'dialog' && event.request.kind === 'select') {
      const {id} = event.request;
      const value = answer;
      if (value !== undefined) {
        setImmediate(() => broker.answer(id, {value}));
      }
    }
  };
  const broker = new DialogBroker(emit);
  const settings = new SettingsStore(settingsFile);
  const services = new ServiceTracker({
    file: join(folders.home, 'services.json'),
    emit: () => {},
  });
  const agents = new AcpAgents({
    settings,
    registry: new AcpRegistry({
      dir: join(folders.home, 'agents'),
      fetch: () => Promise.resolve(new Response('', {status: 404})),
    }),
    terminals: {
      run: () => assert.fail('no terminal is needed'),
      kill: () => {},
    },
    version: '1.0.0',
    emit: () => {},
    environment: () =>
      Promise.resolve({PATH: process.env.PATH ?? '', NODE_NO_WARNINGS: '1'}),
  });
  const host = new SessionHost({
    emit,
    broker,
    indexFile: join(folders.home, 'session-apps.json'),
    settings,
    onDone: () => {},
    services,
    childGate,
    agents,
  });
  await host.init();
  const statuses = (path: string) =>
    events.filter(
      (event): event is HostEvent & {type: 'status'} =>
        event.type === 'status' && event.path === path,
    );
  return {
    host,
    agents,
    settings,
    events,
    /** What the user picks when asked; undefined leaves the questions open. */
    pick: (value: string | undefined) => (answer = value),
    /** Answers a question that was left open, once it is asked. */
    answer: async (title: RegExp, value: string) => {
      const asked = await until(`the question ${String(title)}`, () =>
        broker
          .requests()
          .find(request => 'title' in request && title.test(request.title)),
      );
      broker.answer(asked.id, {value});
    },
    /** The questions that are open. */
    asked: () =>
      broker
        .requests()
        .flatMap(request => ('title' in request ? [request.title] : [])),
    settled: (path: string): Promise<SessionStatus> =>
      until('the run to settle', () => {
        const last = statuses(path).at(-1);
        return last?.running === false && last;
      }),
    /** Sends a message, and gives back what the window shows once its run is over. */
    say: async (path: string, text: string): Promise<SessionView> => {
      const {outcome} = await host.send(path, text, 'prompt');
      assert.equal(outcome, 'started');
      await until('the run to end', () => !statuses(path).at(-1)?.running);
      return host.openSession(path);
    },
    quit: () => {
      host.dispose();
      agents.dispose();
      services.dispose();
    },
  };
}

const app = await start();
await app.agents.save({
  name: 'Scripted',
  command: [
    process.execPath,
    '--experimental-strip-types',
    resolve(import.meta.dirname, '../dev/acp-agent.ts'),
    `--state=${join(dir, 'state')}`,
  ],
  env: {},
  defaults: {},
});
await until('the agent to be checked', () => app.agents.get(ID)?.state);

after(async () => {
  app.quit();
  await model.stop();
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

const create = (chosen: string = LARGE, message?: string) =>
  app.host.newSession({
    app: 'code',
    cwd: folders.project,
    model: chosen,
    thinkingLevel: 'high',
    message,
  });

void test("a session on another agent has that agent's models and modes, and none of pi's", async () => {
  const {host, events} = app;
  const view = await create();
  assert.equal(view.model, LARGE);
  assert.equal(view.thinkingLevel, 'high');
  assert.equal(view.agent?.name, 'Scripted');
  assert.equal(view.permissions, undefined);
  assert.equal(view.workMode, undefined);
  assert.equal(dirname(view.path), join(folders.home, 'sessions', ID));
  const shown = () =>
    events.findLast(
      (event): event is HostEvent & {type: 'view'} =>
        event.type === 'view' && event.view.path === view.path,
    )?.view;
  await host.setAgentOption(view.path, 'mode', 'full');
  assert.equal(
    shown()?.agent?.options.find(option => option.id === 'mode')?.value,
    'full',
  );
  await host.setModel(view.path, `agent:${ID}/guest`, 'low');
  assert.equal(shown()?.model, `agent:${ID}/guest`);
  assert.equal(shown()?.thinkingLevel, 'low');
  await assert.rejects(
    host.setModel(view.path, 'scripted/gone', 'off'),
    /Unknown model/,
  );
  await assert.rejects(
    host.setModel(view.path, 'agent:custom.other/large', 'off'),
    /Unknown model/,
  );
  const own = await create('scripted/helper');
  assert.equal(own.agent, undefined);
  assert.ok(own.permissions);
  await assert.rejects(create('agent:custom.gone/x'), /Unknown model/);
  await until('its commands', () => host.commands(view.path).length > 1);
  assert.deepEqual(
    host.commands(view.path).map(({name, source}) => [name, source]),
    [
      ['name', 'trivium'],
      ['review', 'agent'],
      ['echo', 'agent'],
    ],
  );
  assert.deepEqual(await host.completeCommand(view.path, 'review', ''), []);
});

void test('what the agent changes is listed, and marked when it may be the work of the user', async () => {
  const {host, events, say} = app;
  const greeting = join(folders.project, 'greeting.txt');
  writeFileSync(greeting, 'Hello\n');
  const {path} = await create();
  await say(path, 'Name the reader');
  const files = await until('the edited file', () => {
    const last = events.findLast(
      event => event.type === 'changes' && event.path === path,
    );
    return last?.type === 'changes' && last.changes.length > 0 && last.changes;
  });
  assert.deepEqual(
    files.map(({rel, status, adds, dels, uncertain}) => [
      rel,
      status,
      adds,
      dels,
      uncertain,
    ]),
    [['greeting.txt', 'modified', 1, 1, undefined]],
  );
  // A command says nothing of what it changes, so its file is reverted only when named.
  await say(path, 'build');
  const built = join(folders.project, 'built.txt');
  await until('the built file', () =>
    events.some(
      event =>
        event.type === 'changes' &&
        event.path === path &&
        event.changes.some(change => change.path === built && change.uncertain),
    ),
  );
  await host.revertChanges(path);
  assert.equal(readFileSync(greeting, 'utf8'), 'Hello\n');
  assert.equal(existsSync(built), true);
  await host.revertChanges(path, [built]);
  assert.equal(existsSync(built), false);
});

void test('the agent asks through the question card, and the sidebar says so', async () => {
  const {host, events, say, pick} = app;
  const {path} = await create();
  pick('Reject');
  const view = await say(path, 'ask');
  pick('Allow once');
  assert.equal(view.runs[0]?.answer, 'I left the tests out.');
  const asked = events.findLast(event => event.type === 'dialog');
  assert.deepEqual(asked?.type === 'dialog' && asked.request, {
    id: asked?.type === 'dialog' && asked.request.id,
    sessionPath: path,
    kind: 'select',
    title: 'Let Scripted run this command?\n\nnpm test',
    options: ['Allow once', 'Allow for this session', 'Reject'],
  });
  assert.equal(host.sessionTitle(path), 'Scripted: ask');
});

void test('a failed message can be sent again, with what was attached to it', async () => {
  const {host, say, settled} = app;
  const {path} = await create();
  const failed = await say(path, 'fail');
  assert.equal(failed.runs[0]?.status, 'error');
  const again = await host.editMessage(path, 0, 'echo');
  assert.ok(again && 'status' in again && again.outcome === 'started');
  await settled(path);
  const prefix = '<file name="/tmp/notes.txt">\nLines\n</file>\n';
  await host.send(path, 'echo', 'prompt', {prefix, images: []});
  await settled(path);
  await host.editMessage(path, 2, 'echo again');
  await settled(path);
  const {runs} = await host.openSession(path);
  assert.deepEqual(
    runs.map(run => [run.prompt, run.attachments?.map(file => file.name)]),
    [
      ['fail', undefined],
      ['echo', undefined],
      ['echo', ['notes.txt']],
      ['echo again', ['notes.txt']],
    ],
  );
  assert.match(runs[3]?.answer ?? '', /Lines/);
});

void test("what only pi can do is refused, and the agent's own commands go to it", async () => {
  const {host, say} = app;
  const {path} = await create();
  await assert.rejects(
    host.send(path, '/compact', 'prompt'),
    /Scripted has no \/compact command/,
  );
  await assert.rejects(
    host.send(path, '/goal build it', 'prompt'),
    /Scripted has no \/goal command/,
  );
  assert.equal(
    (await host.send(path, '/name My session', 'prompt')).outcome,
    'handled',
  );
  assert.equal(host.sessionTitle(path), 'My session');
  const view = await say(path, '/echo this');
  assert.match(view.runs[0]?.answer ?? '', /"text":"\/echo this"/);
  await assert.rejects(host.fork(path, 0), /can't be forked/);
  await host.setWorkMode(path, 'orchestrator');
  assert.equal((await host.openSession(path)).workMode, undefined);
});

void test('nothing goes to a model of pi for these sessions until a helper model is set', async () => {
  const {host, settings, say} = app;
  const asked = model.seen.length;
  const {path} = await create();
  await say(path, 'files');
  await assert.rejects(
    host.rewritePrompt('fix it', {path}, 'one'),
    /Pick a helper model in Settings → Agent first/,
  );
  await assert.rejects(
    host.rewritePrompt('fix it', {model: LARGE}, 'two'),
    /Pick a helper model in Settings → Agent first/,
  );
  assert.equal(model.seen.length, asked);
  await settings.update({helperModel: 'scripted/helper'});
  assert.ok(await host.rewritePrompt('fix it', {path}, 'three'));
  assert.ok(await host.rewritePrompt('fix it', {model: LARGE}, 'four'));
  assert.equal(model.seen.length, asked + 2);
  await settings.update({helperModel: undefined});
});

void test('a default model on an agent that is gone leaves the choice to pi', async () => {
  const {host, settings} = app;
  const {apps} = settings.get();
  const withDefault = (key: string | undefined) =>
    settings.update({
      apps: {...apps, code: {...settings.app('code'), model: key}},
    });
  await withDefault(LARGE);
  const input = {app: 'code' as const, cwd: folders.project};
  assert.equal((await host.newSession(input)).model, LARGE);
  await withDefault('agent:custom.gone/large');
  const view = await host.newSession(input);
  assert.equal(view.agent, undefined);
  assert.equal(view.model, 'scripted/helper');
  await withDefault(undefined);
});

void test("in a chat, Trivium's own agent adds another once the user allows it", async () => {
  const {host, agents, events, pick, settled} = app;
  const command = [
    process.execPath,
    '--experimental-strip-types',
    resolve(import.meta.dirname, '../dev/acp-agent.ts'),
    `--state=${join(dir, 'state-asked')}`,
  ];
  model.scripts.set('asked', [
    () => ({tools: [{name: 'add_agent', input: {name: 'Asked', command}}]}),
    messages => ({text: messageText(messages.at(-1) ?? {role: 'tool'})}),
  ]);
  const ask = async (answer: string, cwd?: string) => {
    pick(answer);
    const {path} = await host.newSession({
      app: 'code',
      cwd,
      message: addAgentPrompt('the one of @@asked@@'),
    });
    await settled(path);
    return host.openSession(path);
  };
  const saved = () => agents.get('custom.asked');

  await ask('Deny');
  assert.equal(saved(), undefined);

  const {runs} = await ask('Allow');
  assert.equal(saved()?.state, 'ready', saved()?.error);
  assert.match(
    JSON.stringify(runs.at(-1)),
    /Asked is in Settings → Agent and starts/,
  );
  const asked = events.findLast(
    event => event.type === 'dialog' && event.request.kind === 'select',
  );
  assert.match(JSON.stringify(asked), /Add Asked to Trivium and start it\?/);
  await agents.remove('custom.asked');

  // A project's files have no say in which agents there are.
  await ask('Allow', folders.project);
  assert.equal(saved(), undefined);
  // The requests without tools ask for a title.
  const offered = model.seen
    .filter(({script, tools}) => script === 'asked' && tools.length > 0)
    .map(({tools}) => tools.includes('add_agent'));
  assert.deepEqual(offered, [true, true, true, true, false, false]);
  pick('Allow once');
});

/** What a session shows now, and what its last run says to have been handed over with it. */
const shownNow = async (path: string) => {
  const view = await app.host.openSession(path);
  return {view, last: view.runs.at(-1)};
};

void test('a conversation goes on with another agent and back, and the thread says what each was given', async () => {
  const {host, say} = app;
  model.scripts.set('colour', [() => ({text: 'Teal it is.'})]);
  model.scripts.set('recall', [
    messages => ({
      text: `I have: ${messages
        .filter(({role}) => role === 'user' || role === 'assistant')
        .map(messageText)
        .join(' | ')}`,
    }),
  ]);
  const {path} = await create('scripted/helper');
  await say(path, '@@colour@@ Pick a colour');
  assert.equal((await shownNow(path)).view.handover, undefined);

  // Picked, but nothing sent yet: the thread says beforehand what will be.
  await host.setModel(path, LARGE, 'high');
  const {view} = await shownNow(path);
  assert.equal(view.agent?.name, 'Scripted');
  assert.equal(view.model, LARGE);
  assert.equal(view.permissions, undefined);
  assert.equal(view.runs.length, 1, 'the conversation is still there');
  const planned = {
    from: 'Trivium',
    to: 'Scripted',
    model: 'Acme Large',
    level: 'High',
    how: 'record',
    kept: 2,
    total: 2,
    cut: 0,
    limit: 16_000,
  };
  assert.deepEqual(view.handover, planned);

  await say(path, 'echo');
  let {last, view: after} = await shownNow(path);
  assert.deepEqual(last?.handover, planned);
  assert.equal(after.handover, undefined);
  assert.match(
    last?.answer ?? '',
    /Another agent \(Trivium\) worked on it before you.*Pick a colour.*Teal it is\./,
  );
  await say(path, 'echo again');
  ({last} = await shownNow(path));
  assert.equal(last?.handover, undefined, 'it knows the rest itself');
  assert.doesNotMatch(last?.answer ?? '', /"sent":\[[^\]]*<record>/);

  // pi reads the session itself, so it has everything.
  await host.setModel(path, 'scripted/helper', 'off');
  ({view: after} = await shownNow(path));
  assert.equal(after.agent, undefined);
  assert.equal(after.model, 'scripted/helper');
  assert.equal(after.handover?.how, 'whole');
  assert.equal(after.handover?.from, 'Scripted');
  await say(path, '@@recall@@ What do you know?');
  ({last, view: after} = await shownNow(path));
  assert.equal(last?.handover?.to, 'Trivium');
  assert.equal(after.handover, undefined);
  assert.match(last?.answer ?? '', /Teal it is\..*\| echo \|/);

  // Back again, the agent goes on in its own session and hears only what it missed.
  await host.setModel(path, LARGE, 'high');
  await say(path, 'echo a last time');
  ({last} = await shownNow(path));
  assert.equal(last?.handover?.how, 'since');
  assert.equal(last?.handover?.kept, 2);
  assert.match(
    last?.answer ?? '',
    /Since your last answer.*What do you know\?/,
  );
  assert.match(last?.answer ?? '', /"asked":\[".*echo","echo again"\]/);
});

void test('changing the agent and back without a message leaves no trace in the thread', async () => {
  const {host, say} = app;
  const {path} = await create();
  await say(path, 'files');
  await host.setModel(path, 'scripted/helper', 'off');
  assert.ok((await shownNow(path)).view.handover);
  await host.setModel(path, LARGE, 'high');
  assert.equal((await shownNow(path)).view.handover, undefined);
  await say(path, 'echo');
  const {last} = await shownNow(path);
  assert.equal(last?.handover, undefined);
  assert.match(last?.answer ?? '', /"asked":\["files"\]/);
  // Before the first message there is nothing to hand over.
  const fresh = await create();
  await host.setModel(fresh.path, 'scripted/helper', 'off');
  assert.equal((await shownNow(fresh.path)).view.handover, undefined);
});

void test('a long conversation is handed over in part, with a file that has the rest', async () => {
  const {host, say} = app;
  model.scripts.set('long', [() => ({text: `Long. ${'z'.repeat(7000)}`})]);
  const {path} = await create('scripted/helper');
  for (let n = 0; n < 12; n++) {
    await say(path, `@@long@@ Part ${n} ${'q'.repeat(7000)}`);
  }
  await host.setModel(path, LARGE, 'high');
  const planned = (await shownNow(path)).view.handover;
  assert.ok(planned && planned.kept < planned.total);
  assert.equal(planned.total, 24);
  await say(path, 'echo');
  const {last} = await shownNow(path);
  assert.deepEqual(last?.handover, planned);
  assert.match(last?.answer ?? '', /Part 0 q/, 'the first request');
  assert.match(last?.answer ?? '', /Part 11 q/, 'the latest one');
  assert.doesNotMatch(last?.answer ?? '', /Part 2 q/);
  const file = join(
    folders.home,
    'handovers',
    `${(await host.openSession(path)).id}.md`,
  );
  assert.ok(last?.answer.includes(JSON.stringify(file).slice(1, -1)));
  assert.match(readFileSync(file, 'utf8'), /Part 2 q/);
  await host.deleteSessions([path], each => rm(each));
  assert.equal(existsSync(file), false);
});

void test('no agent takes over in the middle of a run', async () => {
  const {host, settled} = app;
  const {path} = await create();
  await host.send(path, 'wait', 'prompt');
  await assert.rejects(
    host.setModel(path, 'scripted/helper', 'off'),
    /Wait for the run to finish/,
  );
  await host.abort(path);
  await settled(path);
  await host.setModel(path, 'scripted/helper', 'off');
  assert.equal((await shownNow(path)).view.agent, undefined);
});

void test('a fork of a conversation that several agents had is on pi, and shares no memory with it', async () => {
  const {host, say} = app;
  model.scripts.set('fork', [() => ({text: 'Yes.'})]);
  const {path} = await create();
  await say(path, 'files');
  await host.setModel(path, 'scripted/helper', 'off');
  await say(path, '@@fork@@ one');
  await say(path, '@@fork@@ two');
  const {view} = (await host.fork(path, 2)) ?? assert.fail();
  assert.equal(view.agent, undefined);
  assert.equal(view.runs.length, 2);
  await host.setModel(view.path, LARGE, 'high');
  await say(view.path, 'echo');
  const {last} = await shownNow(view.path);
  assert.equal(last?.handover?.how, 'record');
  assert.match(last?.answer ?? '', /"asked":\[\]/);
});

void test('an agent whose part of the conversation was taken back starts from the record, not from its memory', async () => {
  const {host, say, settled} = app;
  model.scripts.set('edited', [() => ({text: 'Changed.'})]);
  const {path} = await create();
  await say(path, 'files');
  await host.setModel(path, 'scripted/helper', 'off');
  await say(path, '@@edited@@ on pi');
  await host.editMessage(path, 0, '@@edited@@ from the start');
  await settled(path);
  assert.equal((await host.openSession(path)).runs.length, 1);
  await host.setModel(path, LARGE, 'high');
  await say(path, 'echo');
  const {last} = await shownNow(path);
  assert.equal(last?.handover?.how, 'record');
  assert.match(last?.answer ?? '', /from the start/);
  assert.match(last?.answer ?? '', /"asked":\[\]/);
});

/** What the main agent's scripted model does with one task: hands it over, then repeats what came back. */
const handsOver = (name: string, input: Record<string, unknown>) =>
  model.scripts.set(name, [
    () => ({tools: [{name: 'agent_task', input}]}),
    messages => ({text: messageText(messages.at(-1) ?? {role: 'tool'})}),
  ]);
const onPi = async (text: string) => {
  const {path} = await create('scripted/helper');
  const view = await app.say(path, text);
  return {path, run: view.runs.at(-1) ?? assert.fail()};
};
const allowTasks = (tasks: boolean) => {
  const agent = app.agents.get(ID) ?? assert.fail();
  return app.agents.save(
    {
      name: agent.name,
      command: [agent.command, ...agent.args],
      env: agent.env,
      defaults: agent.defaults,
      tasks,
    },
    ID,
  );
};

void test("pi's main agent gives another agent a task only once the user allows it", async () => {
  handsOver('early', {agent: 'Scripted', task: 'echo'});
  const {run} = await onPi('@@early@@');
  assert.match(run.answer, /Scripted isn't allowed to take tasks/);
  assert.ok(
    model.seen.some(
      ({script, tools}) => script === 'early' && tools.includes('agent_task'),
    ),
  );
});

void test('a task runs on the agent, model and thinking level that were asked for, and shows as a subagent', async () => {
  await allowTasks(true);
  await app.settings.update({permissionMode: 'bypass'});
  handsOver('task', {
    agent: 'scripted',
    task: 'echo this back',
    model: 'Guest 2',
    thinking: 'High',
  });
  const {path, run} = await onPi('@@task@@');
  assert.match(run.answer, /^Scripted \(guest, high thinking\) answered:/);
  assert.match(run.answer, /"asked":\[\]/, 'it knows only the task');
  const [child] =
    run.steps.find(step => step.subagent)?.subagent?.children ?? [];
  assert.equal(child?.agent, 'Scripted');
  assert.equal(child?.status, 'done');
  assert.equal(child?.model, 'guest');
  assert.equal(child?.task, 'echo this back');
  // Its own session opens beside the thread, and is no session of the sidebar's.
  const file = child?.sessionFile ?? assert.fail();
  const own = app.host.subagentSession(path, file);
  assert.equal(own.runs[0]?.prompt, 'echo this back');
  assert.equal(own.stoppable, false);
  const listed = await app.host.listSessions();
  assert.ok(listed.some(session => session.path === path));
  assert.ok(!listed.some(session => session.path === file));
});

void test('a model or level the agent does not have is refused with those it has', async () => {
  handsOver('wrong', {agent: 'Scripted', task: 'echo', model: 'lar:high'});
  assert.match(
    (await onPi('@@wrong@@')).run.answer,
    /no model "lar:high"\. Did you mean: large\./,
  );
  handsOver('level', {
    agent: 'Scripted',
    task: 'echo',
    model: 'small',
    thinking: 'high',
  });
  assert.match(
    (await onPi('@@level@@')).run.answer,
    /small has no thinking level/,
  );
});

void test("an agent's requests follow the permission mode, and reach the user where that asks", async () => {
  const {settings, events, pick} = app;
  const questions = () =>
    events.flatMap(event =>
      event.type === 'dialog' && event.request.kind === 'select'
        ? [event.request.title]
        : [],
    );
  handsOver('asks', {agent: 'Scripted', task: 'ask'});
  await settings.update({permissionMode: 'auto'});
  let before = questions().length;
  assert.match((await onPi('@@asks@@')).run.answer, /The tests pass/);
  assert.equal(questions().length, before);

  await settings.update({permissionMode: 'ask'});
  before = questions().length;
  pick('Allow once');
  const first = await create('scripted/helper');
  // The first question is Trivium's own, about the task, whose answers read otherwise.
  pick('Allow');
  await app.host.send(first.path, '@@asks@@', 'prompt');
  await until('the question about the task', () => questions()[before]);
  pick('Reject');
  await app.settled(first.path);
  const {runs} = await app.host.openSession(first.path);
  assert.deepEqual(questions().slice(before), [
    'Give Scripted this task?\n\nask',
    'Let Scripted run this command?\n\nnpm test',
  ]);
  assert.match(runs[0]?.answer ?? '', /I left the tests out/);

  await settings.update({permissionMode: 'plan'});
  assert.match((await onPi('@@asks@@')).run.answer, /Plan mode/);
  await settings.update({permissionMode: 'bypass'});
  pick('Allow once');
});

void test('one task can be stopped without the others, and Stop ends them all', async () => {
  const {host, settled} = app;
  const input = (task: string) => ({
    name: 'agent_task',
    input: {agent: 'Scripted', task},
  });
  model.scripts.set('two', [
    () => ({tools: [input('wait'), input('echo')]}),
    messages => ({
      text: messages.slice(-2).map(messageText).join('\n---\n'),
    }),
  ]);
  const view = await create('scripted/helper');
  const children = async () =>
    (await host.openSession(view.path)).runs
      .flatMap(run => run.steps)
      .flatMap(step => step.subagent?.children ?? []);
  /** The session file of the task that waits to be stopped, once its agent is at work. */
  const waiting = async () => {
    for (let tries = 0; tries < 1000; tries++) {
      for (const {task, sessionFile} of await children()) {
        if (
          task === 'wait' &&
          sessionFile &&
          host.subagentSession(view.path, sessionFile).stoppable
        ) {
          return sessionFile;
        }
      }
      await new Promise(done => setTimeout(done, 20));
    }
    return assert.fail('the task never started');
  };
  await host.send(view.path, '@@two@@', 'prompt');
  await host.stopSubagent(view.path, await waiting());
  await settled(view.path);
  const {runs} = await host.openSession(view.path);
  assert.match(runs[0]?.answer ?? '', /The user stopped Scripted/);
  assert.match(runs[0]?.answer ?? '', /answered:/);
  assert.deepEqual(
    (await children()).map(child => [child.task, child.status]),
    [
      ['wait', 'stopped'],
      ['echo', 'done'],
    ],
  );

  handsOver('long', {agent: 'Scripted', task: 'wait'});
  await host.send(view.path, '@@long@@', 'prompt');
  await waiting();
  await host.abort(view.path);
  await settled(view.path);
  assert.equal((await children()).at(-1)?.status, 'stopped');
});

/** Says back what the main agent was last told: a tool's result, or a message. */
const repeats = (messages: ModelMessage[]) => ({
  text: messageText(messages.at(-1) ?? {role: 'tool'}),
});
const gives = (task: string) => () => ({
  tools: [
    {name: 'agent_task', input: {agent: 'Scripted', task, background: true}},
  ],
});
/** All that the main agent was sent with its latest request, and not a helper model's, which has no tools. */
const sent = (): string =>
  (model.seen.findLast(({tools}) => tools.length)?.messages ?? [])
    .map(messageText)
    .join('\n');
/** The subagents of a session as its thread shows them. */
const subagents = async (path: string, host = app.host) =>
  agentSteps((await host.openSession(path)).runs).flatMap(
    step => step.subagent?.children ?? [],
  );
/** The session once it has this many runs and the last is over: what a task's end started, too. */
const once = async (path: string, runs: number): Promise<SessionView> => {
  for (let tries = 0; tries < 1000; tries++) {
    const view = await app.host.openSession(path);
    if (view.runs.length >= runs && !view.running) {
      return view;
    }
    await new Promise(done => setTimeout(done, 20));
  }
  return assert.fail('its end started no run');
};

void test('a task in the background leaves the session free, and its answer starts a run', async () => {
  const {host, settings, say, settled, answer} = app;
  await settings.update({permissionMode: 'ask'});
  app.pick(undefined);
  model.scripts.set('aside', [gives('Greet the reader'), repeats]);
  model.scripts.set('meanwhile', [
    () => ({
      tools: [{name: 'bash', input: {command: 'echo done > aside.txt'}}],
    }),
    () => ({text: 'Written.'}),
    // The answer comes as a message, which this script then gets too.
    repeats,
  ]);
  model.scripts.set('look', [
    () => ({tools: [{name: 'agent_task_status', input: {}}]}),
    repeats,
  ]);
  const {path} = await create('scripted/helper');
  await host.send(path, '@@aside@@', 'prompt');
  await answer(/Give Scripted this task/, 'Allow');
  await settled(path);
  const [launched] = (await host.openSession(path)).runs;
  assert.match(
    launched?.answer ?? '',
    /^Scripted \(large, \w+ thinking\) works on it in the background now, as task \w{8}\./,
  );

  // It works on while nothing runs here: its row keeps up, and what it asks reaches the user.
  await until('its question', () => app.asked().length === 1);
  const [child] = await subagents(path);
  assert.equal(child?.status, 'running');
  assert.deepEqual(child.current, {tool: 'bash', target: 'npm test'});
  assert.ok(child.liveSince);
  assert.equal(child.tools, 3);
  const file = child.sessionFile ?? assert.fail();
  assert.equal(host.subagentSession(path, file).stoppable, true);
  assert.equal(
    sessionSubagents((await host.openSession(path)).runs).working,
    1,
  );
  await assert.rejects(host.setModel(path, LARGE, 'high'), /still work/);

  // The user goes on talking, and Stop is not for the task.
  assert.match(
    (await say(path, '@@look@@')).runs[1]?.answer ?? '',
    /now bash npm test/,
  );
  await host.send(path, '@@meanwhile@@', 'prompt');
  await answer(/Run this command/, 'Allow');
  await settled(path);
  assert.equal((await host.openSession(path)).runs[2]?.answer, 'Written.');
  await host.abort(path);
  assert.equal((await subagents(path))[0]?.status, 'running');

  await answer(/Let Scripted run this command/, 'Allow once');
  const view = await once(path, 4);
  assert.equal(view.runs.length, 4);
  const {notice, answer: said} = view.runs[3] ?? assert.fail();
  assert.equal(notice?.agent, 'Scripted');
  assert.equal(notice.status, 'completed');
  assert.match(notice.text, /now names the reader/);
  assert.match(
    said,
    /^Background task \w{8}, which Scripted had, is done after \d+s\.\nThe task: Greet the reader\n\nIts answer:\n\nThe greeting/,
  );
  const [done] = await subagents(path);
  assert.equal(done?.status, 'done');
  assert.equal(done.tools, 3);
  assert.equal(host.subagentSession(path, file).stoppable, false);
  // What the main agent did in between doesn't hide what the task changed before it.
  for (const name of ['greeting.txt', 'aside.txt']) {
    assert.ok(
      view.changes.some(change => change.path.endsWith(name)),
      name,
    );
  }
  await settings.update({permissionMode: 'bypass'});
  app.pick('Allow once');
  // Another agent that takes over is told how it ended.
  await host.setModel(path, LARGE, 'high');
  assert.match(
    (await say(path, 'echo')).runs.at(-1)?.answer ?? '',
    /\[background Scripted completed\]/,
  );
});

void test('a task in the background is stopped by the user or the main agent, and one that fails says why', async () => {
  const {host, say} = app;
  const {path} = await create('scripted/helper');
  model.scripts.set('idle', [gives('wait'), repeats]);
  model.scripts.set('after', [repeats]);
  await say(path, '@@idle@@');
  const [first] = await subagents(path);
  await host.stopSubagent(path, first?.sessionFile ?? assert.fail());
  for (let tries = 0; (await subagents(path))[0]?.status !== 'stopped';) {
    assert.ok(++tries < 500);
    await new Promise(done => setTimeout(done, 20));
  }
  assert.equal((await host.openSession(path)).runs.length, 1, 'starts no run');
  // It is written down by now, so that a restart doesn't turn it into one that vanished.
  assert.match(readFileSync(path, 'utf8'), /trivium-task-noted/);
  await say(path, '@@after@@');
  assert.match(sent(), /which Scripted had, was stopped by the user\./);

  model.scripts.set('ends', [
    gives('wait'),
    messages => ({
      tools: [
        {
          name: 'agent_task_status',
          input: {
            stop: /as task (\w{8})/.exec(
              messageText(messages.at(-1) ?? assert.fail()),
            )?.[1],
          },
        },
      ],
    }),
    repeats,
  ]);
  assert.match(
    (await say(path, '@@ends@@')).runs.at(-1)?.answer ?? '',
    /^Stopped Scripted\./,
  );
  assert.deepEqual(
    (await subagents(path)).map(child => child.status),
    ['stopped', 'stopped'],
  );

  model.scripts.set('breaks', [gives('crash'), repeats, repeats]);
  await host.send(path, '@@breaks@@', 'prompt');
  const last = (await once(path, 5)).runs.at(-1);
  assert.equal(last?.notice?.status, 'failed');
  assert.match(last.answer, /failed after \d+s\.[^]*The reason: .*crash/);
  assert.equal((await subagents(path)).at(-1)?.status, 'error');
});

void test('a task goes with the message that led to it, once that is edited', async () => {
  const {host, say, settled} = app;
  const {path} = await create('scripted/helper');
  model.scripts.set('first', [gives('wait'), repeats]);
  model.scripts.set('second', [() => ({text: 'Never mind.'})]);
  await say(path, '@@second@@');
  await say(path, '@@first@@');
  const [child] = await subagents(path);
  const file = child?.sessionFile ?? assert.fail();
  await host.editMessage(path, 1, '@@second@@');
  await settled(path);
  for (let tries = 0; host.subagentSession(path, file).stoppable;) {
    assert.ok(++tries < 500, 'it works on unseen');
    await new Promise(done => setTimeout(done, 20));
  }
  assert.deepEqual(await subagents(path), []);
  assert.doesNotMatch(sent(), /Background task/);

  // Back to between its call and the message about its end, which is said again.
  await app.settings.update({permissionMode: 'ask'});
  app.pick(undefined);
  model.scripts.set('held', [gives('ask'), repeats]);
  model.scripts.set('third', [() => ({text: 'Fine.'}), repeats]);
  await host.send(path, '@@held@@', 'prompt');
  await app.answer(/Give Scripted this task/, 'Allow');
  await settled(path);
  await say(path, '@@third@@');
  await app.answer(/Let Scripted run this command/, 'Allow once');
  assert.ok((await once(path, 5)).runs[4]?.notice);
  await host.editMessage(path, 3, '@@second@@ instead');
  await settled(path);
  assert.match(sent(), /which Scripted had, is done after/);
  assert.match(sent(), /The tests pass/);
  assert.equal((await subagents(path))[0]?.status, 'done');
  await app.settings.update({permissionMode: 'bypass'});
  app.pick('Allow once');
});

void test('a task that Trivium was closed on is not shown at work, and the main agent hears of it', async () => {
  const {path} = await create('scripted/helper');
  model.scripts.set('cut', [gives('wait'), repeats]);
  model.scripts.set('kept', [gives('echo'), repeats, repeats]);
  model.scripts.set('then', [() => ({text: 'I see.'})]);
  await app.say(path, '@@cut@@');
  assert.equal((await subagents(path))[0]?.status, 'running');
  // The answer of the other is lost with the message that brought it, as when Trivium breaks off right then.
  const {path: other} = await create('scripted/helper');
  await app.host.send(other, '@@kept@@', 'prompt');
  await once(other, 2);
  const next = await (async () => {
    app.quit();
    const lines = readFileSync(other, 'utf8').split('\n');
    const at = lines.findIndex(line => line.includes('trivium-task-ended'));
    assert.ok(at > 0);
    writeFileSync(other, `${lines.slice(0, at).join('\n')}\n`);
    return start();
  })();
  try {
    const {host, say} = next;
    const [child] = await subagents(path, host);
    assert.equal(child?.status, 'stopped');
    assert.ok(child.unreported);
    const [kept] = await subagents(other, host);
    assert.equal(kept?.status, 'done');
    assert.match(kept.output ?? '', /"sent"/);
    const listed = await host.listSessions();
    assert.ok(listed.every(session => !session.agents?.running));
    const heard = async (session: string) => {
      const view = await say(session, '@@then@@');
      assert.equal(view.runs.length, 2);
      return sent();
    };
    assert.match(await heard(path), /never reported back/);
    assert.match(await heard(other), /is done\.[^]*Its answer:\n\n\{"sent"/);
  } finally {
    next.quit();
    Object.assign(app, await start());
  }
});

void test('sessions on another agent are listed, named, exported, archived and deleted like any other', async () => {
  const {path} = await create(LARGE, 'files');
  await app.settled(path);
  const {path: switched} = await create(LARGE, 'files');
  await app.settled(switched);
  await app.host.setModel(switched, 'scripted/helper', 'off');
  app.quit();
  // After a restart, each is only a file.
  const next = await start();
  try {
    const {host} = next;
    const find = async () =>
      (await host.listSessions()).find(session => session.path === path);
    assert.equal((await find())?.title, 'Scripted: files');
    assert.equal((await find())?.cwd, folders.project);
    host.renameSession(path, 'Two files');
    assert.equal((await find())?.title, 'Two files');
    const markdown = sessionMarkdown(host.exportInfo(path));
    assert.match(markdown, /# Two files/);
    assert.match(
      sessionMarkdown({
        ...host.exportInfo(path),
        messages: [
          handoverMessage({
            handover: {
              from: 'Trivium',
              to: 'Scripted',
              how: 'record',
              kept: 1,
              total: 1,
              cut: 0,
              limit: 1,
            },
          }),
        ],
      }),
      /\*Handed over from Trivium to Scripted · /,
    );
    assert.match(markdown, /- `(?:write|edit)` one\.txt/);
    await host.archiveSessions([path], true);
    assert.equal((await find())?.archived, true);
    await host.archiveSessions([path], false);

    const view = await host.openSession(path);
    assert.equal(view.model, LARGE);
    assert.equal(view.thinkingLevel, 'high');
    assert.equal(view.agent?.name, 'Scripted');
    assert.deepEqual(
      host.commands(path).map(command => command.name),
      ['name'],
      'the agent runs once there is a message for it',
    );
    const after = await next.say(path, 'echo');
    assert.match(after.runs[1]?.answer ?? '', /"asked":\["files"\]/);

    const trashed: string[] = [];
    await host.deleteSessions([path], async file => {
      trashed.push(file);
      await rm(file);
    });
    assert.deepEqual(trashed, [path]);
    assert.equal(await find(), undefined);

    // One that changed agents is still on the last of them, though its file is where it was.
    const moved = await host.openSession(switched);
    assert.equal(moved.agent, undefined);
    assert.equal(moved.model, 'scripted/helper');
    assert.equal(moved.handover?.from, 'Scripted');
    assert.equal(dirname(switched), join(folders.home, 'sessions', ID));
    await assert.rejects(host.openSession(path), /no longer exists/);
  } finally {
    next.quit();
  }
});
