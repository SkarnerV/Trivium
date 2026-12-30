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
import {join} from 'node:path';
import test, {after, afterEach} from 'node:test';
import type {AgentSession, ExtensionAPI} from '@earendil-works/pi-coding-agent';
import {GOAL_MESSAGE} from '../src/main/goals.ts';
import {GOAL_TOOL, type SessionGoal} from '../src/shared/goals.ts';
import {builtInPackages} from '../src/shared/recommended.ts';
import type {
  FileChange,
  HostEvent,
  SessionStatus,
} from '../src/shared/protocol.ts';
import {ModelServer, messageText, type Reply} from './real/model-server.ts';

/**
 * How the host hands messages to pi around the edges of a run, with the real pi SDK on throwaway folders, a scripted
 * model and one extension whose handlers the tests set. The folders go in the environment before anything reads it.
 */

const dir = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'trivium-host-queue-')),
);
const folders = {
  agent: join(dir, 'agent'),
  home: join(dir, 'trivium'),
  project: join(dir, 'project'),
};
for (const folder of [
  join(folders.agent, 'extensions'),
  folders.home,
  folders.project,
])
  mkdirSync(folder, {recursive: true});
Object.assign(process.env, {
  PI_CODING_AGENT_DIR: folders.agent,
  TRIVIUM_HOME: folders.home,
  PI_OFFLINE: '1',
});
delete process.env.TRIVIUM_DEV_FAUX;

const model = new ModelServer();
const provider = {
  baseUrl: await model.start(),
  api: 'openai-completions',
  apiKey: 'none',
  models: [
    {id: 'scripted', contextWindow: 200_000, maxTokens: 8000},
    {id: 'other', reasoning: true, contextWindow: 200_000, maxTokens: 8000},
  ],
};
writeFileSync(
  join(folders.agent, 'models.json'),
  JSON.stringify({providers: {scripted: provider}}),
);
writeFileSync(
  join(folders.agent, 'settings.json'),
  JSON.stringify({defaultProvider: 'scripted', defaultModel: 'scripted'}),
);
// The packages Trivium ships are left out, so only the probe's handlers run.
writeFileSync(
  join(folders.home, 'settings.json'),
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

type Handler = (event: any, ctx: any) => unknown;
/** What the extension does, until the test ends. */
let handlers: Record<string, Handler> = {};
let commands: Record<string, (args: string, ctx: any) => unknown> = {};
let pi!: ExtensionAPI;
Object.assign(globalThis, {
  triviumQueueProbe: (api: ExtensionAPI) => {
    pi = api;
    for (const name of [
      'session_start',
      'input',
      'before_agent_start',
      'agent_settled',
      'session_before_compact',
    ]) {
      (api.on as (name: string, handler: Handler) => void)(name, (event, ctx) =>
        handlers[name]?.(event, ctx),
      );
    }
    api.registerCommand('probe', {
      description: 'Runs what the test says',
      handler: async (args, ctx) => void (await commands.probe?.(args, ctx)),
    });
  },
});
writeFileSync(
  join(folders.agent, 'extensions', 'probe.ts'),
  'export default (pi) => globalThis.triviumQueueProbe(pi);\n',
);
// Code requires its permission gate in every pi child it starts. None starts here, so an empty extension stands in.
const childGate = join(folders.home, 'child-permissions.mjs');
writeFileSync(childGate, 'export default () => {};\n');

const {SessionHost} = await import('../src/main/host.ts');
const {INTERNALS} = await import('../src/main/dispatch.ts');
const {SettingsStore} = await import('../src/main/settings.ts');
const {DialogBroker} = await import('../src/main/dialogs.ts');
const {ServiceTracker} = await import('../src/main/services.ts');

let events: HostEvent[] = [];
let listen: (event: HostEvent) => void = () => {};
let onDone: (path: string) => void = () => {};
const emit = (event: HostEvent) => {
  events.push(event);
  listen(event);
};
const broker = new DialogBroker(emit);
const services = new ServiceTracker({
  file: join(folders.home, 'services.json'),
  emit: () => {},
});
const host = new SessionHost({
  emit,
  broker,
  indexFile: join(folders.home, 'session-apps.json'),
  settings: new SettingsStore(join(folders.home, 'settings.json')),
  onDone: path => onDone(path),
  services,
  childGate,
});
await host.init();

afterEach(() => {
  handlers = {};
  commands = {};
  events = [];
  listen = () => {};
  onDone = () => {};
  model.scripts.clear();
  fastAuth();
});

after(async () => {
  host.dispose();
  services.dispose();
  await model.stop();
  // Under load Windows can still hold the project folder for a moment after the host is disposed. rmSync gives up on
  // that at once, whatever maxRetries says; rm waits and tries again.
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

interface Internals {
  session: AgentSession;
  tracker: {apply: (event: unknown) => boolean; current: () => unknown};
  changes: {list: () => Promise<FileChange[]>};
  lastActive: number;
}
const live = (path: string) =>
  (host as unknown as {live: Map<string, Internals>}).live.get(path)!;
const open = async () =>
  (await host.newSession({app: 'code', cwd: folders.project})).path;

async function until(
  what: string,
  read: () => unknown,
  timeoutMs = 15_000,
): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!read()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise(done => setTimeout(done, 5));
  }
}

const tick = () => new Promise(done => setTimeout(done, 20));
const pending = async (promise: Promise<unknown>) =>
  (await Promise.race([
    promise.then(
      () => 'done',
      () => 'done',
    ),
    tick().then(() => 'pending'),
  ])) === 'pending';

/** Something a handler waits for until the test lets it go on. */
function gate() {
  let open = () => {};
  let reached = false;
  const opened = new Promise<void>(done => (open = done));
  return {
    open: () => open(),
    pass: () => {
      reached = true;
      return opened;
    },
    reached: () => reached,
  };
}

const statuses = (path: string) =>
  events.filter(
    (event): event is HostEvent & {type: 'status'} =>
      event.type === 'status' && event.path === path,
  );
const last = (path: string): SessionStatus | undefined => statuses(path).at(-1);
const notices = () =>
  events.flatMap(event =>
    event.type === 'notice' ? [event.notice.message] : [],
  );
const settled = (path: string) =>
  until(
    'the session to settle',
    () => last(path)?.running === false && !live(path).session.isStreaming,
  );
/** The user's messages the model was given, as the session holds them. */
const prompts = (path: string) =>
  live(path)
    .session.messages.filter(message => message.role === 'user')
    .map(message =>
      messageText(message as Parameters<typeof messageText>[0]).trim(),
    );

/** Makes pi look the provider's credentials up, which takes a while, rather than know that they are there. */
function slowAuth() {
  const lookup = gate();
  let asked = 0;
  Object.assign(host.runtime, {
    hasConfiguredAuth: () => false,
    checkAuth: async () => {
      asked++;
      await lookup.pass();
      return {type: 'api_key'};
    },
  });
  return {open: lookup.open, asked: () => asked};
}
function fastAuth() {
  const runtime = host.runtime as {
    hasConfiguredAuth?: unknown;
    checkAuth?: unknown;
  };
  delete runtime.hasConfiguredAuth;
  delete runtime.checkAuth;
}

/** Holds up whatever asks for a session's changed files next. */
function slowChanges(path: string) {
  const reading = gate();
  const {changes} = live(path);
  const list = changes.list.bind(changes);
  changes.list = async () => {
    await reading.pass();
    return list();
  };
  return reading;
}

/** Makes the next runs fail to be prepared, once the test says so. */
function failPreparation(path: string, times = 1) {
  const preparing = gate();
  const runner = live(path).session.extensionRunner as unknown as {
    emitBeforeAgentStart: (...args: unknown[]) => Promise<unknown>;
  };
  const original = runner.emitBeforeAgentStart;
  let left = times;
  runner.emitBeforeAgentStart = async () => {
    await preparing.pass();
    if (!--left) runner.emitBeforeAgentStart = original;
    throw new Error('cannot prepare');
  };
  return preparing;
}

const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** A run an extension starts, such as for a background task that ended. */
const wake = () =>
  pi.sendMessage(
    {customType: 'wake', content: 'A background task ended.', display: true},
    {triggerTurn: true},
  );
const unload = (path: string) => host.reloadApp('code').includes(path);
/** What the minute timer does, for a session no one looked at in years. */
const evict = (path: string) => {
  live(path).lastActive = 0;
  (host as unknown as {unloadIdle: () => void}).unloadIdle();
  return !(host as unknown as {live: Map<string, unknown>}).live.has(path);
};

/** A run whose reply waits for the test, so it is certainly going. */
function longRun() {
  const reply = gate();
  model.scripts.set('long', [
    async () => {
      await reply.pass();
      return {text: 'Done.'};
    },
  ]);
  return reply;
}

test('a message that starts a run says so before the run ends, and one sent meanwhile is queued for after', async () => {
  const path = await open();
  const reply = longRun();
  const first = await host.send(path, '@@long@@', 'prompt');
  assert.deepEqual([first.outcome, first.status.running], ['started', true]);
  const second = await host.send(path, 'second', 'prompt');
  assert.deepEqual(
    [second.outcome, second.status.queue.followUp],
    ['queued', ['second']],
  );
  const third = await host.send(path, 'third', 'steer');
  assert.deepEqual(
    [third.outcome, third.status.queue.steering],
    ['queued', ['third']],
  );
  reply.open();
  await settled(path);
  assert.deepEqual(prompts(path).sort(), ['@@long@@', 'second', 'third']);
  assert.deepEqual(notices(), []);
});

test('a message sent while pi still prepares a run joins it', async () => {
  const path = await open();
  const preparing = gate();
  handlers.before_agent_start = preparing.pass;
  const first = host.send(path, 'first', 'prompt');
  await until('the run to be prepared', preparing.reached);
  const second = await host.send(path, 'second', 'prompt');
  assert.deepEqual([second.outcome, second.status.running], ['queued', true]);
  // A command, and one that expands like a message, pass through the same window.
  assert.equal(
    (await host.send(path, '/unknown text', 'prompt')).outcome,
    'queued',
  );
  await assert.rejects(host.editMessage(path, 0, 'changed'), /Stop the run/);
  assert.deepEqual(
    host.reloadApp('code').includes(path),
    false,
    'it is not unloaded under the message',
  );
  assert.ok(await pending(first));
  preparing.open();
  assert.equal((await first).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'second', '/unknown text']);
  assert.deepEqual(notices(), []);
});

test('compaction before a run does not make the session look idle when it ends', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const {session} = live(path);
  // The next prompt finds the context full.
  session.settingsManager.applyOverrides({
    compaction: {enabled: true, reserveTokens: 199_995, keepRecentTokens: 1},
  });
  const compacting = gate();
  const preparing = gate();
  handlers.session_before_compact = async () => {
    await compacting.pass();
    return {cancel: true};
  };
  handlers.before_agent_start = preparing.pass;
  const second = host.send(path, 'second', 'prompt');
  await until('compaction', compacting.reached);
  assert.deepEqual([last(path)?.running, last(path)?.compacting], [true, true]);
  assert.equal((await host.send(path, 'during', 'prompt')).outcome, 'queued');
  compacting.open();
  await until('the end of compaction', () => last(path)?.compacting === false);
  assert.equal(last(path)?.running, true);
  await until('the run to be prepared', preparing.reached);
  assert.equal((await host.send(path, 'between', 'prompt')).outcome, 'queued');
  session.settingsManager.applyOverrides({compaction: {enabled: false}});
  preparing.open();
  assert.equal((await second).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'second', 'during', 'between']);
});

test('a message sent the moment a run settles survives an extension starting the next one', async () => {
  const path = await open();
  let woken = false;
  handlers.agent_settled = () => {
    if (woken) return;
    woken = true;
    pi.sendMessage(
      {customType: 'wake', content: 'A background task ended.', display: true},
      {triggerTurn: true},
    );
  };
  // As the window does: it sends its next queued message when it hears the session is idle.
  let next: ReturnType<typeof host.send> | undefined;
  listen = event => {
    if (
      event.type !== 'status' ||
      event.path !== path ||
      event.running ||
      next ||
      !woken
    )
      return;
    next = new Promise(done => setImmediate(done)).then(() =>
      host.send(path, 'from the queue', 'prompt'),
    );
  };
  await host.send(path, 'first', 'prompt');
  await until('the idle status', () => next);
  assert.equal((await next!).outcome, 'queued');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'from the queue']);
  assert.deepEqual(notices(), []);
});

test("a steer sent while extensions hear that the run settled starts the next run, not left in pi's queue", async () => {
  const path = await open();
  const menu = gate();
  handlers.agent_settled = menu.pass;
  await host.send(path, 'first', 'prompt');
  await until('the menu', menu.reached);
  const {session} = live(path);
  assert.deepEqual([session.isStreaming, last(path)?.running], [false, true]);
  const steer = host.send(path, 'steered', 'steer');
  assert.ok(await pending(steer));
  assert.deepEqual(session.getSteeringMessages(), []);
  handlers = {};
  menu.open();
  assert.equal((await steer).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'steered']);
});

test('one that fails there rejects to its sender, and the session stays usable', async () => {
  const path = await open();
  const menu = gate();
  handlers.agent_settled = menu.pass;
  await host.send(path, 'first', 'prompt');
  await until('the menu', menu.reached);
  const {session} = live(path);
  const {model: chosen} = session;
  session.agent.state.model = undefined as never;
  const refused = assert.rejects(host.send(path, 'second', 'prompt'), /model/i);
  handlers = {};
  menu.open();
  await refused;
  assert.deepEqual(notices(), [], 'its sender tells the user');
  session.agent.state.model = chosen!;
  assert.equal((await host.send(path, 'third', 'prompt')).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'third']);
});

test('a message an extension deals with, or a command that starts nothing, leaves the session idle and says so', async () => {
  const path = await open();
  handlers.input = () => ({action: 'handled'});
  const taken = await host.send(path, 'intercepted', 'prompt');
  assert.deepEqual([taken.outcome, taken.status.running], ['handled', false]);
  handlers = {};
  for (const text of ['/probe', '/name Renamed']) {
    const result = await host.send(path, text, 'prompt');
    assert.deepEqual(
      [result.outcome, result.status.running],
      ['handled', false],
      text,
    );
  }
  assert.equal(last(path)?.title, 'Renamed');
  assert.deepEqual(prompts(path), []);
});

test('a command that starts a run says the session is running', async () => {
  const path = await open();
  const reply = longRun();
  commands.probe = () => pi.sendUserMessage('@@long@@');
  // Extensions look at the run's message first, so it begins well after the command has returned.
  handlers.input = event => (event.source === 'extension' ? tick() : undefined);
  const result = await host.send(path, '/probe', 'prompt');
  assert.equal(result.status.running, true);
  reply.open();
  await settled(path);

  // One that stays for the whole of its run is taken once the run starts.
  handlers = {};
  const second = longRun();
  let returned = false;
  commands.probe = async (_args, ctx) => {
    pi.sendUserMessage('@@long@@');
    await new Promise(done => setImmediate(done));
    await ctx.waitForIdle();
    returned = true;
  };
  const started = await host.send(path, '/probe', 'prompt');
  assert.deepEqual([started.outcome, returned], ['started', false]);
  second.open();
  await until('the command to return', () => returned);
});

test('a run that cannot start rejects and shows the session idle again', async () => {
  const path = await open();
  const {session} = live(path);
  const runner = session.extensionRunner as unknown as {
    emitBeforeAgentStart: () => Promise<unknown>;
  };
  const original = runner.emitBeforeAgentStart;
  runner.emitBeforeAgentStart = async () => {
    // Something else reports the session's status meanwhile, with pi busy.
    session.setSessionName('Busy');
    throw new Error('cannot prepare');
  };
  await assert.rejects(host.send(path, 'first', 'prompt'), /cannot prepare/);
  assert.ok(statuses(path).some(event => event.running));
  assert.equal(last(path)?.running, false);
  runner.emitBeforeAgentStart = original;
  await host.send(path, 'second', 'prompt');
  await settled(path);
  assert.deepEqual(prompts(path), ['second']);
});

test('nothing that fails as a run settles keeps the window from hearing it is idle, or pi from going on', async () => {
  const path = await open();
  const {tracker} = live(path);
  const {apply, current} = tracker;
  let deferred = false;
  handlers.agent_settled = () => {
    if (deferred) return;
    deferred = true;
    // pi keeps this until its listeners have heard.
    pi.sendMessage(
      {customType: 'wake', content: 'More to do.', display: true},
      {triggerTurn: true},
    );
    tracker.apply = () => {
      throw new Error('apply failed');
    };
    tracker.current = () => {
      throw new Error('flush failed');
    };
  };
  onDone = () => {
    throw new Error('notification failed');
  };
  let order: string[] = [];
  listen = event => {
    if (event.type === 'status' && event.path === path && !event.running)
      order.push('idle');
    if (event.type === 'notice') order.push(event.notice.message);
    // Only this once, so the run that follows is an ordinary one.
    if (event.type === 'notice' && event.notice.message === 'flush failed') {
      Object.assign(tracker, {apply, current});
      onDone = () => {};
    }
  };
  await host.send(path, 'first', 'prompt');
  await until('the failures', () => order.includes('flush failed'));
  assert.deepEqual(
    order.slice(order.indexOf('idle'), order.indexOf('idle') + 4),
    ['idle', 'apply failed', 'notification failed', 'flush failed'],
  );
  await until(
    'what the extension asked for',
    () =>
      live(path).session.messages.filter(
        message => message.role === 'assistant',
      ).length === 2,
  );
  await settled(path);
  order = [];
  assert.equal((await host.send(path, 'second', 'prompt')).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'second']);
});

test('/compact is done when its reply comes, and a message sent meanwhile waits rather than failing', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  live(path).session.settingsManager.applyOverrides({
    compaction: {enabled: true, keepRecentTokens: 1},
  });
  const compacting = gate();
  handlers.session_before_compact = async () => {
    await compacting.pass();
    return {cancel: true};
  };
  const compact = host.send(path, '/compact', 'prompt');
  await until('compaction', compacting.reached);
  assert.equal(last(path)?.compacting, true);
  const next = host.send(path, 'second', 'prompt');
  assert.ok(await pending(next));
  assert.ok(await pending(compact));
  assert.equal(host.reloadApp('code').includes(path), false);
  compacting.open();
  assert.equal((await compact).outcome, 'handled');
  assert.equal((await next).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'second']);
});

test('an edited message says its run started', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const result = await host.editMessage(path, 0, 'better');
  assert.deepEqual(
    [result?.outcome, result?.status.running],
    ['started', true],
  );
  await settled(path);
  assert.deepEqual(prompts(path), ['better']);
});

void test('an edit shows the files its message carried, and sends the ones it is given in their place', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt', {
    prefix: '<file name="/notes.txt">\nhello\n</file>\n',
    images: [],
  });
  await settled(path);
  assert.deepEqual(
    host.messageFiles(path, 0).map(file => [file.label, file.text]),
    [['/notes.txt', 'hello']],
  );
  await host.editMessage(path, 0, 'better', {
    prefix: '<file name="/other.txt">\nbye\n</file>\n',
    images: [],
  });
  await settled(path);
  assert.deepEqual(
    host.messageFiles(path, 0).map(file => [file.label, file.text]),
    [['/other.txt', 'bye']],
  );

  // Given none, it goes without the original's.
  await host.editMessage(path, 0, 'plain', {prefix: '', images: []});
  await settled(path);
  assert.deepEqual(host.messageFiles(path, 0), []);
});

void test('a new session uses its chosen model from the first message without changing defaults', async () => {
  let firstModel: string | undefined;
  handlers.before_agent_start = (_, context: {model?: {id: string}}) => {
    firstModel = context.model?.id;
  };
  const view = await host.newSession({
    app: 'code',
    cwd: folders.project,
    model: 'scripted/other',
    thinkingLevel: 'low',
    message: 'hello',
  });
  await settled(view.path);
  assert.equal(firstModel, 'other');
  assert.equal(view.model, 'scripted/other');
  assert.equal(view.thinkingLevel, 'low');
  const next = await host.newSession({app: 'code', cwd: folders.project});
  assert.equal(next.model, 'scripted/scripted');
});

void test('an unavailable explicit model cannot silently fall back on the first message', async () => {
  await assert.rejects(
    host.newSession({app: 'code', model: 'scripted/missing', message: 'hello'}),
    /scripted\/missing/,
  );
});

test('a new session shows at once, and its first message that fails is reported', async () => {
  const preparing = gate();
  handlers.before_agent_start = preparing.pass;
  const {path} = await host.newSession({
    app: 'code',
    cwd: folders.project,
    message: 'hello',
  });
  await until('the run to be prepared', preparing.reached);
  preparing.open();
  await settled(path);
  assert.deepEqual(prompts(path), ['hello']);

  // Nothing is there for the message to go back to, so the error shows.
  handlers.input = () => {
    const newest = [
      ...(host as unknown as {live: Map<string, Internals>}).live.values(),
    ].at(-1)!;
    newest.session.agent.state.model = undefined as never;
  };
  const failing = await host.newSession({
    app: 'code',
    cwd: folders.project,
    message: 'hello',
  });
  await until('the error', () => notices().length);
  assert.match(notices()[0]!, /model/i);
  assert.equal(last(failing.path)?.running, false);
});

void test('the list says how the last run of a loaded session ended, and nothing of it while one runs', async () => {
  const path = await open();
  const ended = async () =>
    (await host.listSessions()).find(session => session.path === path)?.ended;
  assert.equal(await ended(), undefined);
  await host.send(path, 'hello', 'prompt');
  await settled(path);
  assert.equal(await ended(), 'done');
  const reply = longRun();
  await host.send(path, '@@long@@', 'prompt');
  assert.equal(await ended(), undefined);
  const stopped = host.abort(path);
  reply.open();
  await stopped;
  await settled(path);
  assert.equal(await ended(), 'aborted');
});

void test('when a session started stays the same once its first message is saved', async () => {
  const before = Date.now();
  const path = await open();
  const started = async () =>
    (await host.listSessions()).find(session => session.path === path)?.created;
  const unsaved = await started();
  assert.equal(existsSync(path), false);
  assert.ok(unsaved && unsaved >= before && unsaved <= Date.now());
  await host.send(path, 'hello', 'prompt');
  await settled(path);
  assert.ok(existsSync(path));
  assert.equal(await started(), unsaved);
});

test('views and statuses count on, also over a session that was unloaded and opened again', async () => {
  const path = await open();
  const opened = await host.openSession(path);
  const {status} = await host.send(path, 'first', 'prompt');
  await settled(path);
  const again = await host.openSession(path);
  const told = statuses(path).map(event => event.rev);
  assert.ok(told.length > 2);
  assert.ok(!told.includes(status.rev));
  assert.ok(existsSync(path));
  assert.ok(host.reloadApp('code').includes(path));
  const reopened = await host.openSession(path);
  assert.equal(reopened.running, false);
  const inOrder = [opened.rev, ...told, again.rev, reopened.rev];
  assert.deepEqual(
    inOrder,
    [...new Set(inOrder)].sort((a, b) => a - b),
  );
});

test('closing gives back a message still waiting', async () => {
  const path = await open();
  const menu = gate();
  handlers.agent_settled = menu.pass;
  await host.send(path, 'first', 'prompt');
  await until('the menu', menu.reached);
  const waiting = assert.rejects(
    host.send(path, 'second', 'prompt'),
    /not open/,
  );
  await tick();
  (host as unknown as {unload: (live: unknown) => void}).unload(live(path));
  await waiting;
  menu.open();
});

test('two messages sent at once while pi looks up credentials: one starts a run, the other joins it', async () => {
  const path = await open();
  const reply = longRun();
  const auth = slowAuth();
  const sent = [
    host.send(path, '@@long@@', 'prompt'),
    host.send(path, 'second', 'prompt'),
  ];
  await until('both lookups', () => auth.asked() === 2);
  assert.equal(unload(path), false);
  auth.open();
  assert.deepEqual(
    (await Promise.all(sent)).map(result => result.outcome),
    ['started', 'queued'],
  );
  await tick();
  assert.deepEqual(
    [live(path).session.isStreaming, last(path)?.running],
    [true, true],
    'the first reply is still on its way',
  );
  assert.deepEqual(last(path)?.queue.followUp, ['second']);
  reply.open();
  await settled(path);
  assert.deepEqual(prompts(path), ['@@long@@', 'second']);
  assert.deepEqual(notices(), []);
});

test('a run an extension starts while pi looks up credentials takes the message, as it says it joins', async () => {
  for (const mode of ['prompt', 'steer'] as const) {
    const path = await open();
    const auth = slowAuth();
    const sent = host.send(path, 'mine', mode);
    await until('the lookup', () => auth.asked() === 1);
    const preparing = gate();
    handlers.before_agent_start = preparing.pass;
    wake();
    auth.open();
    const {outcome, status} = await sent;
    assert.deepEqual(
      [outcome, status.queue],
      [
        'queued',
        {
          steering: mode === 'steer' ? ['mine'] : [],
          followUp: mode === 'steer' ? [] : ['mine'],
        },
      ],
    );
    preparing.open();
    await settled(path);
    assert.deepEqual(prompts(path), ['mine']);
    assert.deepEqual(notices(), []);
    handlers = {};
    fastAuth();
  }
});

test('messages sent as a run an extension began at session start settles are owned by their senders', async () => {
  for (const fails of [true, false]) {
    const menu = gate();
    handlers.session_start = () => wake();
    handlers.agent_settled = menu.pass;
    const path = await open();
    await until('the menu', menu.reached);
    const {session} = live(path);
    const chosen = session.model;
    if (fails) session.agent.state.model = undefined as never;
    const sent = [
      host.send(path, 'one', 'prompt'),
      host.send(path, 'two', 'prompt'),
    ];
    for (const promise of sent) promise.catch(() => {});
    for (const promise of sent) assert.ok(await pending(promise));
    assert.equal(unload(path), false);
    handlers = {};
    menu.open();
    if (fails) {
      for (const promise of sent) await assert.rejects(promise, /model/i);
      session.agent.state.model = chosen!;
    } else {
      assert.deepEqual(
        (await Promise.all(sent)).map(result => result.outcome),
        ['started', 'queued'],
      );
    }
    await settled(path);
    assert.deepEqual(prompts(path), fails ? [] : ['one', 'two']);
    assert.deepEqual(notices(), []);
  }
});

test('what one extension asks for as a run settles does not go with what another asked for and was refused', async () => {
  const path = await open();
  let asked = false;
  handlers.agent_settled = () => {
    if (asked) return;
    asked = true;
    const {session} = live(path);
    const chosen = session.model!;
    handlers.input = event => {
      session.agent.state.model =
        event.text === 'kept' ? chosen : (undefined as never);
    };
    pi.sendUserMessage('refused');
    pi.sendUserMessage('kept');
  };
  await host.send(path, 'first', 'prompt');
  await until('the second', () => prompts(path).includes('kept'));
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'kept']);
  assert.match(notices().join(), /model/i);
});

test('a session whose stopped run left messages with pi is not unloaded, and the next run takes them', async () => {
  const path = await open();
  const reply = longRun();
  await host.send(path, '@@long@@', 'prompt');
  assert.equal((await host.send(path, 'kept', 'prompt')).outcome, 'queued');
  const stopped = host.abort(path);
  reply.open();
  await stopped;
  await settled(path);
  assert.deepEqual(
    last(path)?.queue.followUp,
    ['kept'],
    'Stop means it does not start by itself',
  );
  assert.deepEqual([unload(path), evict(path)], [false, false]);
  await host.send(path, 'next', 'prompt');
  await settled(path);
  assert.deepEqual(prompts(path).slice(1), ['next', 'kept']);
  assert.equal(evict(path), true);
});

test('a message that joined a run which could not be prepared starts one of its own, with its images', async () => {
  const path = await open();
  const preparing = failPreparation(path);
  const first = assert.rejects(
    host.send(path, 'first', 'prompt'),
    /cannot prepare/,
  );
  await until('the preparation', preparing.reached);
  const image = {type: 'image' as const, data: PIXEL, mimeType: 'image/png'};
  assert.equal(
    (await host.send(path, 'second', 'prompt', {prefix: '', images: [image]}))
      .outcome,
    'queued',
  );
  assert.equal((await host.send(path, 'steered', 'steer')).outcome, 'queued');
  preparing.open();
  await first;
  await until('both', () => prompts(path).length === 2);
  await settled(path);
  assert.deepEqual(
    prompts(path),
    ['steered', 'second'],
    'a steer goes first, as it would have',
  );
  const content = live(path).session.messages.filter(
    message => message.role === 'user',
  )[1]!.content as {type: string}[];
  assert.deepEqual(
    content.map(part => part.type),
    ['text', 'image'],
  );
  assert.deepEqual(last(path)?.queue, {steering: [], followUp: []});
});

test('one whose own run cannot be prepared either stays with pi, in its place, and the error shows', async () => {
  const path = await open();
  const preparing = failPreparation(path, 2);
  const first = assert.rejects(
    host.send(path, 'first', 'prompt'),
    /cannot prepare/,
  );
  await until('the preparation', preparing.reached);
  for (const text of ['second', 'third']) await host.send(path, text, 'prompt');
  preparing.open();
  await first;
  await until('the error', () => notices().length);
  assert.deepEqual(
    [last(path)?.running, last(path)?.queue.followUp],
    [false, ['second', 'third']],
  );
  assert.equal(unload(path), false);
  await host.send(path, 'fourth', 'prompt');
  await settled(path);
  assert.deepEqual(prompts(path), ['fourth', 'second', 'third']);
  assert.deepEqual(notices(), ['cannot prepare']);
});

test('a preparation that fails once the user has stopped it starts nothing', async () => {
  const path = await open();
  const preparing = failPreparation(path);
  const first = host.send(path, 'first', 'prompt');
  await until('the preparation', preparing.reached);
  await host.send(path, 'second', 'prompt');
  const stopped = host.abort(path);
  preparing.open();
  assert.equal((await first).outcome, 'stopped');
  await stopped;
  await tick();
  assert.deepEqual(
    [last(path)?.running, last(path)?.queue.followUp, prompts(path)],
    [false, ['second'], []],
  );
});

test('a run that has nothing to do with a command neither ends it nor lets its session go', async () => {
  const path = await open();
  const menu = gate();
  commands.probe = menu.pass;
  const command = host.send(path, '/probe', 'prompt');
  await until('the menu', menu.reached);
  wake();
  await until('the run', () => statuses(path).some(event => event.running));
  await settled(path);
  assert.ok(await pending(command));
  assert.deepEqual([unload(path), evict(path)], [false, false]);
  menu.open();
  assert.equal((await command).outcome, 'handled');
  assert.equal(unload(path), true);
});

test('a command is not done before the message it sends has an outcome', async () => {
  const path = await open();
  const reply = longRun();
  const hook = gate();
  handlers.input = event =>
    event.source === 'extension' ? hook.pass() : undefined;
  commands.probe = () => pi.sendUserMessage('@@long@@');
  const command = host.send(path, '/probe', 'prompt');
  await until('the hook', hook.reached);
  assert.ok(await pending(command));
  assert.equal(unload(path), false);
  hook.open();
  const result = await command;
  assert.deepEqual([result.outcome, result.status.running], ['started', true]);
  // What the window would send next joins that run rather than making pi refuse it.
  assert.equal((await host.send(path, 'next', 'prompt')).outcome, 'queued');
  reply.open();
  await settled(path);
  assert.deepEqual(prompts(path), ['@@long@@', 'next']);
  assert.deepEqual(notices(), []);
});

test('a command that stays after its run has ended still keeps its session', async () => {
  const path = await open();
  const menu = gate();
  commands.probe = async (_args, ctx) => {
    wake();
    await ctx.waitForIdle();
    await menu.pass();
  };
  assert.equal((await host.send(path, '/probe', 'prompt')).outcome, 'started');
  await until('the menu', menu.reached);
  await settled(path);
  assert.deepEqual([unload(path), evict(path)], [false, false]);
  menu.open();
  await tick();
  assert.equal(unload(path), true);
});

test("a command whose run waits for the last one's extensions is done once that run starts", async () => {
  const path = await open();
  const menu = gate();
  const command = gate();
  commands.probe = async () => {
    await command.pass();
    pi.sendUserMessage('from the command');
    wake();
  };
  handlers.agent_settled = menu.pass;
  const reply = longRun();
  await host.send(path, '@@long@@', 'prompt');
  const sent = host.send(path, '/probe', 'prompt');
  await until('the command', command.reached);
  reply.open();
  await until('the menu', menu.reached);
  command.open();
  assert.ok(await pending(sent));
  handlers = {};
  menu.open();
  const result = await sent;
  assert.deepEqual([result.outcome, result.status.running], ['started', true]);
  await settled(path);
  assert.deepEqual(prompts(path), ['@@long@@', 'from the command']);
  assert.deepEqual(notices(), []);
});

test("Stop takes back a message that waits for a settled run's extensions", async () => {
  const path = await open();
  const menu = gate();
  handlers.agent_settled = menu.pass;
  await host.send(path, 'first', 'prompt');
  await until('the menu', menu.reached);
  const steer = host.send(path, 'steered', 'steer');
  assert.ok(await pending(steer));
  await host.abort(path);
  assert.equal((await steer).outcome, 'stopped');
  handlers = {};
  menu.open();
  await settled(path);
  await tick();
  assert.deepEqual(prompts(path), ['first']);
  assert.deepEqual(notices(), []);
});

test('Stop takes back a message extensions look at, or pi looks up credentials for', async () => {
  for (const where of ['hook', 'auth'] as const) {
    const path = await open();
    const hook = gate();
    if (where === 'hook') handlers.input = hook.pass;
    const auth = where === 'auth' ? slowAuth() : undefined;
    const sent = host.send(path, 'typed', 'prompt');
    await until(where, () => hook.reached() || auth?.asked());
    await host.abort(path);
    assert.ok(await pending(sent), 'the hook may still deal with it');
    hook.open();
    auth?.open();
    const {outcome, status} = await sent;
    assert.deepEqual([outcome, status.running], ['stopped', false]);
    await tick();
    assert.deepEqual(prompts(path), [], where);
    fastAuth();
    handlers = {};
    assert.equal((await host.send(path, 'again', 'prompt')).outcome, 'started');
    await settled(path);
    assert.deepEqual(prompts(path), ['again']);
  }
  // One the hook deals with was dealt with, whatever was stopped meanwhile.
  const path = await open();
  const hook = gate();
  handlers.input = async () => {
    await hook.pass();
    return {action: 'handled'};
  };
  const sent = host.send(path, 'typed', 'prompt');
  await until('the hook', hook.reached);
  await host.abort(path);
  hook.open();
  assert.equal((await sent).outcome, 'handled');
});

test('Stop takes back a steer an extension looks at, also when the run goes on over it', async () => {
  const path = await open();
  const reply = longRun();
  await host.send(path, '@@long@@', 'prompt');
  const hook = gate();
  handlers.input = hook.pass;
  const steer = host.send(path, 'steered', 'steer');
  await until('the hook', hook.reached);
  const stopped = host.abort(path);
  reply.open();
  await stopped;
  handlers = {};
  wake();
  hook.open();
  assert.equal((await steer).outcome, 'stopped');
  await settled(path);
  assert.deepEqual(prompts(path), ['@@long@@']);
});

test('Stop takes back the message a command sent, and the command is done', async () => {
  const path = await open();
  const hook = gate();
  handlers.input = event =>
    event.source === 'extension' ? hook.pass() : undefined;
  commands.probe = () => pi.sendUserMessage('from the command');
  const command = host.send(path, '/probe', 'prompt');
  await until('the hook', hook.reached);
  await host.abort(path);
  hook.open();
  assert.equal((await command).outcome, 'handled');
  await tick();
  assert.deepEqual(prompts(path), []);
});

test('a message an extension still looks at when its session is deleted never reaches the model', async () => {
  for (const text of ['typed', '/probe']) {
    const path = await open();
    const {session} = live(path);
    const hook = gate();
    handlers.input = hook.pass;
    commands.probe = () => pi.sendUserMessage('from the command');
    const sent = assert.rejects(host.send(path, text, 'prompt'), /not open/);
    await until('the hook', hook.reached);
    await host.deleteSessions([path], async () => {});
    await sent;
    hook.open();
    await tick();
    assert.deepEqual(
      session.messages.filter(
        message => message.role === 'user' || message.role === 'assistant',
      ),
      [],
    );
    assert.equal(session.isStreaming, false);
  }
});

test('a session being deleted is not opened again meanwhile, and one that cannot be deleted can be', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const trashing = gate();
  const deleting = assert.rejects(
    host.deleteSessions([path], async () => {
      await trashing.pass();
      throw new Error('no Trash');
    }),
    /no Trash/,
  );
  await until('the Trash', trashing.reached);
  await assert.rejects(host.openSession(path), /no longer exists/);
  trashing.open();
  await deleting;
  assert.ok(
    events.some(
      event => event.type === 'unloaded' && event.paths.includes(path),
    ),
    'the window opens it again',
  );
  assert.equal((await host.openSession(path)).runs.length, 1);
});

test('a session opened while it is unloaded shows the one in its place', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const reading = slowChanges(path);
  const early = host.openSession(path);
  await until('the changes', reading.reached);
  assert.equal(unload(path), true);
  await host.openSession(path);
  const reply = longRun();
  const {status} = await host.send(path, '@@long@@', 'prompt');
  reading.open();
  const view = await early;
  assert.deepEqual([view.running, view.runs.length], [true, 2]);
  assert.ok(view.rev > status.rev);
  reply.open();
  await settled(path);
});

test("an unloaded session's late work tells the window nothing about the one in its place", async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const reading = slowChanges(path);
  const old = live(path);
  const internals = host as unknown as {
    emitChanges: (live: unknown) => Promise<unknown>;
    flush: (live: unknown) => void;
  };
  const late = internals.emitChanges(old);
  await until('the changes', reading.reached);
  assert.equal(unload(path), true);
  await host.openSession(path);
  events = [];
  reading.open();
  await late;
  internals.flush(old);
  await tick();
  assert.deepEqual(
    events.filter(
      event =>
        event.type === 'changes' ||
        event.type === 'run' ||
        event.type === 'status',
    ),
    [],
  );
});

test('opening a session twice at once starts it once', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  assert.equal(unload(path), true);
  let starts = 0;
  handlers.session_start = async () => {
    starts++;
    await tick();
  };
  const views = await Promise.all([
    host.openSession(path),
    host.openSession(path),
  ]);
  assert.equal(starts, 1);
  assert.notEqual(views[0].rev, views[1].rev);
  assert.equal(unload(path), true);
});

test('a session that is still starting is not unloaded', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  assert.equal(unload(path), true);
  const starting = gate();
  handlers.session_start = starting.pass;
  const opened = host.openSession(path);
  await until('its start', starting.reached);
  assert.equal(unload(path), false);
  starting.open();
  await opened;
  assert.equal((await host.send(path, 'second', 'prompt')).outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['first', 'second']);
});

test('a session is not unloaded between going back for an edit and sending it', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const reading = slowChanges(path);
  const edit = host.editMessage(path, 0, 'better');
  await until('the changes', reading.reached);
  assert.deepEqual([unload(path), evict(path)], [false, false]);
  reading.open();
  assert.equal((await edit)?.outcome, 'started');
  await settled(path);
  assert.deepEqual(prompts(path), ['better']);
});

test('an edit of a session deleted under it goes nowhere', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const {session} = live(path);
  const reading = slowChanges(path);
  const edit = assert.rejects(host.editMessage(path, 0, 'better'), /not open/);
  await until('the changes', reading.reached);
  await host.deleteSessions([path], async () => {});
  reading.open();
  await edit;
  await tick();
  assert.equal(
    session.messages.some(
      message =>
        message.role === 'user' && messageText(message as never) === 'better',
    ),
    false,
  );
});

test('an edit that cannot be sent once the conversation went back comes with its files and images', async () => {
  const path = await open();
  const image = {type: 'image' as const, data: PIXEL, mimeType: 'image/png'};
  await host.send(path, 'first', 'prompt', {
    prefix:
      '<file name="/notes.txt">\nhello\n</file>\n<file name="/dot.png"></file>\n',
    images: [image, image],
  });
  await settled(path);
  const {session} = live(path);
  const chosen = session.model!;
  session.agent.state.model = undefined as never;
  const result = await host.editMessage(path, 0, '');
  session.agent.state.model = chosen;
  assert.ok(result?.outcome === 'returned');
  assert.match(result.error!, /model/i);
  assert.deepEqual([result.status.running, result.prompt], [false, '']);
  assert.deepEqual(
    result.files.map(file => [file.label, file.text, file.image?.mimeType]),
    [
      ['/notes.txt', 'hello', undefined],
      ['/dot.png', undefined, 'image/png'],
      ['Image', undefined, 'image/png'],
    ],
  );
  assert.deepEqual(prompts(path), []);

  // Stopped rather than refused, there is no error to show.
  await host.send(path, 'second', 'prompt');
  await settled(path);
  const hook = gate();
  handlers.input = hook.pass;
  const edit = host.editMessage(path, 0, 'changed');
  await until('the hook', hook.reached);
  await host.abort(path);
  hook.open();
  const stopped = await edit;
  assert.ok(stopped?.outcome === 'returned');
  assert.deepEqual(
    [stopped.error, stopped.prompt, stopped.files],
    [undefined, 'changed', []],
  );
});

test("a new session's first message that does not go out is handed back to its box", async () => {
  handlers.input = () => {
    const newest = [
      ...(host as unknown as {live: Map<string, Internals>}).live.values(),
    ].at(-1)!;
    newest.session.agent.state.model = undefined as never;
  };
  const {path} = await host.newSession({
    app: 'code',
    cwd: folders.project,
    message: 'hello',
  });
  await until('the message', () =>
    events.some(event => event.type === 'returned'),
  );
  assert.deepEqual(
    events.filter(event => event.type === 'returned'),
    [{type: 'returned', path, draft: {text: 'hello', attachments: []}}],
  );
});

test('what the window is told about a session counts on', async () => {
  const path = await open();
  await host.send(path, 'first', 'prompt');
  await settled(path);
  const {rev} = await host.openSession(path);
  const revs = events.flatMap(event =>
    event.type === 'run' || event.type === 'status' || event.type === 'changes'
      ? [event.rev]
      : [],
  );
  assert.ok(events.some(event => event.type === 'run'));
  assert.deepEqual(
    revs,
    [...new Set(revs)].sort((a, b) => a - b),
  );
  assert.ok(rev > revs.at(-1)!);
});

test('pi has what the dispatcher uses of it', async () => {
  const {session} = live(await open());
  assert.deepEqual(
    INTERNALS.filter(name => !(name in session)),
    [],
  );
  for (const name of ['_startRun', '_queueSteer', '_queueFollowUp'])
    assert.equal(typeof Object.getPrototypeOf(session)[name], 'function', name);
});

/**
 * What the agent asked the model for a script: what the provider got, rather than what the transcript shows. Naming a
 * session and suggesting the next message quote the prompt too, but offer no tools.
 */
const asked = (script: string) =>
  model.seen.filter(
    request => request.script === script && request.tools.length > 0,
  );
/** The hidden messages that had a run go on. */
const nudges = (path: string) =>
  live(path).session.messages.flatMap(message =>
    message.role === 'custom' &&
    message.customType === GOAL_MESSAGE &&
    typeof message.content === 'string'
      ? [message.content]
      : [],
  );
const goalOf = (path: string): SessionGoal | undefined => last(path)?.goal;
const standing = (path: string) => {
  const goal = goalOf(path);
  return goal && [goal.status, goal.reason, goal.continuations];
};
const finish = (status: 'complete' | 'blocked', summary: string): Reply => ({
  tools: [{name: GOAL_TOOL, input: {status, summary}}],
});
/** Until the session is idle and what follows a settled run has been looked at. */
const rested = async (path: string) => {
  await settled(path);
  await tick();
};
const hasSettleHandlers = (path: string) =>
  live(path).session.extensionRunner.hasHandlers('agent_before_settle');

void test('a session without a goal has neither its tool, its prompt nor a handler at the end of its runs', async () => {
  const path = await open();
  model.scripts.set('plain', [() => ({text: 'Hello.'})]);
  await host.send(path, '@@plain@@', 'prompt');
  await rested(path);
  const [request, ...more] = asked('plain');
  assert.deepEqual(more, []);
  assert.ok(request?.tools.includes('read'));
  assert.equal(request.tools.includes(GOAL_TOOL), false);
  assert.doesNotMatch(JSON.stringify(request.messages), /session goal/i);
  assert.equal(hasSettleHandlers(path), false);
  assert.equal(goalOf(path), undefined);
});

void test('a goal goes on until the agent marks it complete, in one run with one message of the user', async () => {
  const path = await open();
  model.scripts.set('goal-done', [
    () => ({text: 'Made a start.'}),
    () => finish('complete', 'The parser ships.'),
    () => ({text: 'All done.'}),
  ]);
  const sent = await host.send(path, '/goal @@goal-done@@ Ship it', 'prompt');
  assert.equal(sent.outcome, 'started');
  await rested(path);
  assert.deepEqual(goalOf(path), {
    text: '@@goal-done@@ Ship it',
    status: 'complete',
    note: 'The parser ships.',
    continuations: 1,
  });
  // The window shows one message and one run; the continuation is hidden.
  assert.deepEqual(prompts(path), ['@@goal-done@@ Ship it']);
  assert.equal((await host.openSession(path)).runs.length, 1);
  assert.equal(nudges(path).length, 1);
  // The provider gets it as a user message that does not repeat the goal.
  const requests = asked('goal-done');
  assert.deepEqual(
    requests.map(request => request.step),
    [0, 1, 2],
  );
  assert.ok(requests.every(request => request.tools.includes(GOAL_TOOL)));
  const texts = (requests[1]?.messages ?? [])
    .filter(message => message.role === 'user')
    .map(messageText);
  assert.equal(texts.length, 2);
  assert.match(texts[1] ?? '', /Automatic continuation 1 of 5/);
  assert.doesNotMatch(texts[1] ?? '', /Ship it/);
  // Done, it leaves the runs that follow as they are but for a line about it.
  model.scripts.set('after', [() => ({text: 'Sure.'})]);
  await host.send(path, '@@after@@', 'prompt');
  await rested(path);
  assert.equal(asked('after').length, 1);
  assert.equal(asked('after')[0]?.tools.includes(GOAL_TOOL), false);
  assert.equal(hasSettleHandlers(path), false);
  assert.deepEqual(notices(), []);
});

void test('a goal the agent never finishes is paused after five continuations', async () => {
  const path = await open();
  model.scripts.set('endless', [() => ({text: 'Still at it.'})]);
  await host.send(path, '/goal @@endless@@', 'prompt');
  await rested(path);
  assert.equal(asked('endless').length, 6);
  assert.deepEqual(standing(path), ['paused', 'limit', 5]);
  // Blocked by the agent, it stops at once.
  model.scripts.set('stuck', [
    () => finish('blocked', 'Which database?'),
    () => ({text: 'I need to know which database.'}),
  ]);
  await host.send(path, '/goal @@stuck@@', 'prompt');
  await rested(path);
  assert.equal(asked('stuck').length, 2);
  assert.deepEqual(standing(path), ['paused', 'blocked', 0]);
  assert.equal(goalOf(path)?.note, 'Which database?');
});

void test('an update meant for the goal before an edit does not touch the new one', async () => {
  const path = await open();
  const reply = gate();
  model.scripts.set('stale', [
    async () => {
      await reply.pass();
      return finish('complete', 'The first is done.');
    },
    () => ({text: 'The goal changed.'}),
    () => finish('complete', 'The second is done.'),
    () => ({text: 'Done.'}),
  ]);
  await host.send(path, '/goal @@stale@@ first', 'prompt');
  await until('the reply', reply.reached);
  await host.updateGoal(path, {action: 'set', text: 'second'});
  reply.open();
  await rested(path);
  assert.match(
    messageText(asked('stale')[1]?.messages.at(-1) ?? {role: ''}),
    /changed the session goal.*second/,
  );
  // The run was told of the first, so what has it go on names the second.
  assert.match(nudges(path)[0] ?? '', /second/);
  assert.deepEqual(goalOf(path), {
    text: 'second',
    status: 'complete',
    note: 'The second is done.',
    continuations: 1,
  });
});

void test('a goal set while a run is going replaces the one before and joins that run', async () => {
  const path = await open();
  const reply = longRun();
  await host.send(path, '/goal @@long@@', 'prompt');
  await until('the reply', reply.reached);
  model.scripts.set('next', [
    () => finish('complete', 'Next is done.'),
    () => ({text: 'Done.'}),
  ]);
  const sent = await host.send(path, '/goal @@next@@', 'prompt');
  assert.equal(sent.outcome, 'queued');
  assert.equal(goalOf(path)?.text, '@@next@@');
  reply.open();
  await rested(path);
  assert.deepEqual(prompts(path), ['@@long@@', '@@next@@']);
  // What it said of the goal before the run had heard of the new one was refused, and then it went on with that.
  assert.match(nudges(path)[0] ?? '', /@@next@@/);
  assert.equal(goalOf(path)?.status, 'complete');
});

void test('pausing or clearing a goal lets its run end, with no continuation', async () => {
  for (const action of ['pause', 'clear'] as const) {
    const path = await open();
    const reply = gate();
    model.scripts.set(action, [
      async () => {
        await reply.pass();
        return {text: 'A first step.'};
      },
    ]);
    await host.send(path, `/goal @@${action}@@`, 'prompt');
    await until('the reply', reply.reached);
    await host.updateGoal(path, {action});
    reply.open();
    await rested(path);
    assert.equal(asked(action).length, 1);
    assert.deepEqual(
      standing(path),
      action === 'pause' ? ['paused', 'user', 0] : undefined,
    );
  }
  // An update on its way when the goal is cleared, by /goal clear this time, changes nothing.
  const path = await open();
  const reply = gate();
  model.scripts.set('late', [
    async () => {
      await reply.pass();
      return finish('complete', 'Done.');
    },
    () => ({text: 'Never mind.'}),
  ]);
  await host.send(path, '/goal @@late@@', 'prompt');
  await until('the reply', reply.reached);
  const cleared = await host.send(path, '/goal clear', 'prompt');
  assert.deepEqual(
    [cleared.outcome, cleared.status.goal],
    ['handled', undefined],
  );
  reply.open();
  await rested(path);
  assert.match(
    messageText(asked('late')[1]?.messages.at(-1) ?? {role: ''}),
    /cleared the session goal/,
  );
  assert.equal(goalOf(path), undefined);
});

void test('a goal resumed during a run is taken up as that run ends', async () => {
  const path = await open();
  model.scripts.set('first', [() => finish('blocked', 'Wait.')]);
  await host.send(path, '/goal @@first@@', 'prompt');
  await until(
    'the goal to be blocked',
    () => goalOf(path)?.status !== 'active',
  );
  await host.abort(path);
  await rested(path);
  // Without its marker, so that naming the goal does not start the script again.
  await host.updateGoal(path, {action: 'set', text: 'Ship the parser'});
  const reply = gate();
  model.scripts.set('other', [
    async () => {
      await reply.pass();
      return {text: 'About something else.'};
    },
    () => finish('complete', 'Shipped.'),
    () => ({text: 'Done.'}),
  ]);
  await host.send(path, '@@other@@', 'prompt');
  await until('the reply', reply.reached);
  await host.updateGoal(path, {action: 'resume'});
  assert.deepEqual(standing(path), ['active', undefined, 0]);
  reply.open();
  await rested(path);
  const [before, after] = asked('other');
  assert.equal(before?.tools.includes(GOAL_TOOL), false);
  assert.ok(after?.tools.includes(GOAL_TOOL));
  assert.match(nudges(path).at(-1) ?? '', /Ship the parser/);
  assert.equal(goalOf(path)?.status, 'complete');
  assert.equal(prompts(path).includes('Keep working toward the goal.'), false);
});

void test('Stop pauses the goal, also before its run began, and a later message does not set it going', async () => {
  const path = await open();
  const auth = slowAuth();
  const sent = host.send(path, '/goal @@endless@@', 'prompt');
  await until('credentials', auth.asked);
  await host.abort(path);
  assert.deepEqual(standing(path), ['paused', 'stopped', 0]);
  auth.open();
  assert.equal((await sent).outcome, 'stopped');
  fastAuth();
  model.scripts.set('unrelated', [() => ({text: 'Sure.'})]);
  await host.send(path, '@@unrelated@@', 'prompt');
  await rested(path);
  assert.equal(asked('unrelated').length, 1);
  assert.equal(asked('unrelated')[0]?.tools.includes(GOAL_TOOL), false);
  assert.deepEqual(standing(path), ['paused', 'stopped', 0]);
  // The same for a run that is going.
  const reply = longRun();
  await host.send(path, '/goal @@long@@', 'prompt');
  await until('the reply', reply.reached);
  await host.abort(path);
  reply.open();
  await rested(path);
  assert.deepEqual(standing(path), ['paused', 'stopped', 0]);
  assert.deepEqual(nudges(path), []);
});

void test('a goal whose message starts no run is paused, and so is one that can not be resumed', async () => {
  const path = await open();
  failPreparation(path).open();
  await assert.rejects(
    host.send(path, '/goal @@endless@@', 'prompt'),
    /cannot prepare/,
  );
  assert.deepEqual(standing(path), ['paused', 'error', 0]);
  assert.equal(goalOf(path)?.note, 'cannot prepare');
  failPreparation(path).open();
  await assert.rejects(
    host.updateGoal(path, {action: 'resume'}),
    /cannot prepare/,
  );
  assert.deepEqual(standing(path), ['paused', 'error', 0]);
  handlers.input = () => ({action: 'handled'});
  await host.updateGoal(path, {action: 'resume'});
  assert.deepEqual(standing(path), ['paused', 'interrupted', 0]);
  handlers = {};
  await host.updateGoal(path, {action: 'resume'});
  assert.equal(goalOf(path)?.status, 'active');
  assert.equal(goalOf(path)?.note, undefined);
  await rested(path);
  assert.deepEqual(prompts(path), ['Keep working toward the goal.']);
  assert.deepEqual(standing(path), ['paused', 'limit', 5]);
});

void test('an error from the provider pauses the goal, and the next message is only itself', async () => {
  const path = await open();
  live(path).session.settingsManager.applyOverrides({retry: {enabled: false}});
  model.scripts.set('broken', [
    () => {
      throw new Error('overloaded');
    },
  ]);
  await host.send(path, '/goal @@broken@@', 'prompt');
  await rested(path);
  assert.deepEqual(standing(path), ['paused', 'error', 0]);
  assert.equal(last(path)?.running, false);
  assert.deepEqual(nudges(path), []);
  model.scripts.set('fixed', [() => ({text: 'Hello again.'})]);
  await host.send(path, '@@fixed@@', 'prompt');
  await rested(path);
  assert.equal(asked('fixed').length, 1);
  assert.deepEqual(standing(path), ['paused', 'error', 0]);
});

void test('what the user sends starts the count again, and what an extension sends does not', async () => {
  for (const [from, replies] of [
    ['user', 3 + 1 + 5],
    ['extension', 3 + 1 + 3],
  ] as const) {
    const path = await open();
    const reply = gate();
    const text = () => ({text: 'A step.'});
    model.scripts.set(`count-${from}`, [
      text,
      text,
      async () => {
        await reply.pass();
        return text();
      },
      text,
    ]);
    await host.send(path, `/goal @@count-${from}@@`, 'prompt');
    await until('the third reply', reply.reached);
    assert.deepEqual(standing(path), ['active', undefined, 2]);
    if (from === 'user') {
      await host.send(path, 'And mind the tests', 'steer');
      assert.deepEqual(standing(path), ['active', undefined, 0]);
    } else {
      pi.sendUserMessage('Something happened', {deliverAs: 'steer'});
      await tick();
      assert.deepEqual(standing(path), ['active', undefined, 2]);
    }
    reply.open();
    await rested(path);
    assert.deepEqual(standing(path), ['paused', 'limit', 5]);
    assert.equal(asked(`count-${from}`).length, replies);
  }
});

void test('a goal keeps what other extensions add as a run ends, and leaves one they continue to them', async () => {
  const path = await open();
  const done = () => finish('complete', 'Done.');
  model.scripts.set('shared', [() => ({text: 'A step.'}), done]);
  let boundaries = 0;
  const off = pi.on('agent_before_settle', event => {
    boundaries++;
    return boundaries === 1
      ? {
          entries: [
            ...event.entries,
            {type: 'custom', customType: 'probe', data: 'kept'},
          ],
        }
      : undefined;
  });
  await host.send(path, '/goal @@shared@@', 'prompt');
  await until('the end of the goal', () => goalOf(path)?.status === 'complete');
  await host.abort(path);
  await rested(path);
  off();
  const kept = live(path)
    .session.sessionManager.getEntries()
    .filter(entry => entry.type === 'custom' && entry.customType === 'probe');
  assert.equal(kept.length, 1);
  assert.equal(nudges(path).length, 1);

  model.scripts.set('theirs', [
    () => ({text: 'A step.'}),
    () => finish('blocked', 'Stop here.'),
    () => ({text: 'Stopped.'}),
  ]);
  let continued = false;
  const stop = pi.on('agent_before_settle', event => {
    if (continued) {
      return undefined;
    }
    continued = true;
    return {
      entries: [
        ...event.entries,
        {
          type: 'custom_message',
          customType: 'probe',
          content: 'Look at this first.',
          display: false,
        },
      ],
      continue: true,
    };
  });
  await host.send(path, '/goal @@theirs@@', 'prompt');
  await rested(path);
  stop();
  assert.deepEqual(standing(path), ['paused', 'blocked', 0]);
  assert.equal(nudges(path).length, 1);
});

void test('a goal waits for a command in the background without using up a continuation', async () => {
  const path = await open();
  model.scripts.set('build', [
    () => ({
      tools: [{name: 'bash', input: {command: 'sleep 3', timeout: 1}}],
    }),
    () => ({text: 'Waiting for the build.'}),
    () => ({text: 'The build is over.'}),
    () => finish('complete', 'Built.'),
    () => ({text: 'Done.'}),
  ]);
  await host.send(path, '/goal @@build@@', 'prompt');
  await until(
    'the session to wait',
    () => last(path)?.goalWaiting === 'background',
  );
  await rested(path);
  assert.deepEqual(standing(path), ['active', undefined, 0]);
  assert.equal(asked('build').length, 2);
  await until('the goal', () => goalOf(path)?.status === 'complete');
  await rested(path);
  assert.equal(goalOf(path)?.continuations, 1);
  assert.equal(last(path)?.goalWaiting, undefined);
  assert.equal(asked('build').length, 5);
  assert.deepEqual(prompts(path), ['@@build@@']);
});

void test('a goal waits in Plan mode, where edits are refused, and is left to the user after it', async () => {
  const path = await open();
  model.scripts.set('planned', [
    () => ({tools: [{name: 'write', input: {path: 'a.txt', content: 'x'}}]}),
    () => ({text: 'Here is the plan.'}),
  ]);
  await host.setPermissionMode('plan');
  try {
    await host.send(path, '/goal @@planned@@', 'prompt');
    await rested(path);
    assert.deepEqual(standing(path), ['active', undefined, 0]);
    assert.equal(last(path)?.goalWaiting, 'plan');
    const requests = asked('planned');
    assert.equal(requests.length, 2);
    assert.match(JSON.stringify(requests[0]?.messages), /chose Plan mode/);
    assert.match(
      JSON.stringify(requests[1]?.messages),
      /no file may be changed/,
    );
    assert.equal(existsSync(join(folders.project, 'a.txt')), false);
  } finally {
    await host.setPermissionMode('auto');
  }
  await until('the goal to rest', () => goalOf(path)?.status === 'paused');
  assert.deepEqual(standing(path), ['paused', 'interrupted', 0]);
  assert.equal(last(path)?.goalWaiting, undefined);
});

void test('a goal does not wait for a background command that the user stopped', async () => {
  const path = await open();
  model.scripts.set('serve', [
    () => ({
      tools: [{name: 'bash', input: {command: 'sleep 60', timeout: 1}}],
    }),
    () => ({text: 'Waiting for it.'}),
  ]);
  await host.send(path, '/goal @@serve@@', 'prompt');
  await until(
    'the session to wait',
    () => last(path)?.goalWaiting === 'background',
  );
  await rested(path);
  // As the panel does, once the scan for programs has found it. That can take a second scan: one still going from
  // before the command moved to the background does not look for it.
  await until(
    'the command to be listed',
    () => services.list()[path]?.length,
    30_000,
  );
  await services.stopSession(path);
  await until('the goal to rest', () => goalOf(path)?.status !== 'active');
  assert.deepEqual(standing(path), ['paused', 'interrupted', 0]);
  assert.equal(asked('serve').length, 2);
});

void test('messages waiting in the window go before a goal goes on', async () => {
  const path = await open();
  const text = () => ({text: 'A step.'});
  model.scripts.set('window', [text]);
  host.setQueued([path]);
  await host.send(path, '/goal @@window@@', 'prompt');
  await rested(path);
  assert.equal(asked('window').length, 1);
  assert.deepEqual(standing(path), ['active', undefined, 0]);
  // As the window does: it hands the message over, and says right after that none is left.
  const sent = host.send(path, 'From the window', 'prompt');
  host.setQueued([]);
  await sent;
  await rested(path);
  assert.deepEqual(standing(path), ['paused', 'limit', 5]);
  assert.deepEqual(prompts(path), ['@@window@@', 'From the window']);
  // One that never went out leaves the goal with nothing to do.
  host.setQueued([path]);
  await host.updateGoal(path, {action: 'resume'});
  await rested(path);
  assert.equal(goalOf(path)?.status, 'active');
  host.setQueued([]);
  await tick();
  assert.deepEqual(standing(path), ['paused', 'interrupted', 0]);
});

void test('/goal takes attachments with its message, and refuses what it can not work with', async () => {
  const path = await open();
  model.scripts.set('files', [
    () => finish('complete', 'Read.'),
    () => ({text: 'Read it.'}),
  ]);
  const attachments = {
    prefix: '<file name="notes.txt">hello</file>\n',
    images: [],
  };
  await host.send(path, '/goal @@files@@ read', 'prompt', attachments);
  await rested(path);
  assert.equal(goalOf(path)?.text, '@@files@@ read');
  assert.match(prompts(path)[0] ?? '', /^<file name="notes.txt">/);
  await assert.rejects(
    host.send(path, '/goal clear', 'prompt', attachments),
    /no attachments/,
  );
  await assert.rejects(host.send(path, '/goal ', 'prompt'), /Say what/);
  await assert.rejects(
    host.send(path, '/goal /compact', 'prompt'),
    /can't start with/,
  );
  await host.send(path, '/goal @@endless@@', 'prompt');
  await rested(path);
  await assert.rejects(
    host.updateGoal(path, {action: 'set', text: '/name x'}),
    /can't start with/,
  );
  assert.equal(goalOf(path)?.text, '@@endless@@');
});

void test('a goal stays with its session as that is unloaded, forked and deleted', async () => {
  const path = await open();
  host.setQueued([path]);
  await host.send(path, '/goal @@endless@@', 'prompt');
  await rested(path);
  assert.equal(goalOf(path)?.status, 'active');
  assert.equal(unload(path), true);
  const again = await host.openSession(path);
  host.setQueued([]);
  assert.deepEqual(again.goal, {
    text: '@@endless@@',
    status: 'paused',
    reason: 'interrupted',
    continuations: 0,
  });
  const fork = await host.fork(path, 0);
  assert.deepEqual(fork?.view.goal, {...again.goal, reason: 'forked'});
  const index = join(folders.home, 'session-goals.json');
  assert.ok(readFileSync(index, 'utf8').includes(again.id));
  await host.deleteSessions([path], async () => {});
  assert.equal(readFileSync(index, 'utf8').includes(again.id), false);
});

void test('a goal follows a session that had no file yet to the id it gets when opened again', async () => {
  const path = await open();
  failPreparation(path).open();
  await assert.rejects(host.send(path, '/goal Ship it', 'prompt'));
  const {id, goal} = await host.openSession(path);
  assert.equal(goal?.reason, 'error');
  assert.equal(unload(path), true);
  const again = await host.openSession(path);
  assert.notEqual(again.id, id);
  assert.deepEqual(again.goal, goal);
});

void test('a project waiting to be trusted is listed as it asked, once for all its sessions, until it is answered', async () => {
  const cwd = join(dir, 'untrusted');
  mkdirSync(join(cwd, '.pi'), {recursive: true});
  writeFileSync(join(cwd, '.pi', 'settings.json'), '{}');
  const start = () => host.newSession({app: 'code', cwd});
  const starting = Promise.all([start(), start()]);
  await until('the question', () => host.trustRequests().length);
  const [request, ...others] = host.trustRequests();
  assert.deepEqual(request, {
    id: request.id,
    cwd,
    resources: ['settings.json'],
  });
  assert.deepEqual(others, []);
  assert.equal(await pending(starting), true);

  host.answerTrust(request.id, 'once');
  assert.equal((await starting).length, 2);
  assert.deepEqual(host.trustRequests(), []);
  assert.deepEqual(
    events.filter(event => event.type === 'trust'),
    [{type: 'trust', request}],
  );
});
