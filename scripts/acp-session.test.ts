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
import {join, resolve} from 'node:path';
import test, {after} from 'node:test';
import {SessionManager} from '@earendil-works/pi-coding-agent';
import {AcpAgents} from '../src/main/acp-agents.ts';
import {AcpRegistry} from '../src/main/acp-registry.ts';
import {AcpSession} from '../src/main/acp-session.ts';
import {SettingsStore} from '../src/main/settings.ts';
import {branchMessages, RunTracker} from '../src/main/transcript.ts';
import {SESSION_MODES} from '../src/shared/acp-agents.ts';
import type {Run} from '../src/shared/protocol.ts';

/** A session on another agent: the scripted one, as a program of its own. */

const root = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'trivium-acp-session-')),
);
const made: AcpAgents[] = [];
after(async () => {
  for (const agents of made) {
    agents.dispose();
  }
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

const program = resolve(import.meta.dirname, '../dev/acp-agent.ts');
const ID = 'custom.scripted';

async function until(met: () => boolean, what: string): Promise<void> {
  for (let tries = 0; !met(); tries++) {
    assert.ok(tries < 1000, what);
    await new Promise(done => setTimeout(done, 10));
  }
}

/** What the scripted agent answers to "echo". */
interface Echo {
  sent: unknown[];
  asked: string[];
  options: Record<string, string>;
}
const isEcho = (value: unknown): value is Echo =>
  typeof value === 'object' && value !== null && 'asked' in value;
function echoOf({answer}: Run): Echo {
  const value: unknown = JSON.parse(answer);
  assert.ok(isEcho(value));
  return value;
}

let count = 0;
/** The scripted agent with these flags, added and checked, and what opens sessions on it. */
async function setUp(...flags: string[]) {
  const dir = join(root, String(++count));
  const cwd = join(dir, 'project');
  const state = join(dir, 'state');
  const sessions = join(dir, 'sessions');
  mkdirSync(cwd, {recursive: true});
  const agents = new AcpAgents({
    settings: new SettingsStore(join(dir, 'settings.json')),
    registry: new AcpRegistry({
      dir: join(dir, 'registry'),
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
  made.push(agents);
  const save = (defaults: Record<string, string>, id?: string) =>
    agents.save(
      {
        name: 'Scripted',
        command: [
          process.execPath,
          '--experimental-strip-types',
          program,
          `--state=${state}`,
          ...flags,
        ],
        env: {},
        defaults,
      },
      id,
    );
  await save({});
  await until(
    () => agents.get(ID)?.state !== undefined,
    'the agent is checked',
  );

  const open = (
    manager: SessionManager,
    chosen?: {model: string; thinkingLevel?: string},
  ) => {
    const tracker = new RunTracker(branchMessages(manager.getBranch()));
    const seen = {
      questions: [] as Array<{question: string; answers: string[]}>,
      /** What the user picks, or does instead. */
      answer: (): string | undefined | Promise<string | undefined> =>
        'Allow once',
      changed: 0,
      failed: [] as unknown[],
      began: 0,
      settled: [] as boolean[],
    };
    const session = new AcpSession(
      {
        agents,
        ask: async (question, answers, signal) => {
          seen.questions.push({question, answers});
          const closed = new Promise<undefined>(done =>
            signal.addEventListener('abort', () => done(undefined)),
          );
          return Promise.race([seen.answer(), closed]);
        },
        beforeRun: () => {
          seen.began++;
          return Promise.resolve();
        },
        changed: () => seen.changed++,
        counted: () => {},
        failed: error => seen.failed.push(error),
      },
      ID,
      manager,
      chosen,
    );
    session.subscribe(event => {
      tracker.apply(event);
      if (event.type === 'agent_settled') {
        seen.settled.push(event.aborted);
      }
    });
    const run = (): Run => tracker.current()?.run ?? assert.fail();
    return {
      session,
      seen,
      run,
      runs: () => tracker.all(),
      /** Sends a message and gives back the run it made. */
      say: async (text: string): Promise<Run> => {
        assert.equal(await session.send(text), 'started');
        await session.waitForIdle();
        return run();
      },
      /** What the agent says it was sent, remembers and has chosen. */
      echo: async (): Promise<Echo> => {
        await session.send('echo');
        await session.waitForIdle();
        return echoOf(run());
      },
    };
  };
  return {
    agents,
    save,
    cwd,
    state,
    create: (chosen?: {model: string; thinkingLevel?: string}) =>
      open(SessionManager.create(cwd, sessions), chosen),
    /** The session again, as after a restart. */
    reopen: ({session}: {session: AcpSession}) =>
      open(
        SessionManager.open(
          session.sessionManager.getSessionFile() ?? assert.fail(),
        ),
      ),
    pid: () => Number(readFileSync(join(state, 'pid'), 'utf8')),
  };
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Runs without the times that only the one watching them has. */
const said = (runs: Run[]) =>
  runs.map(({steps, startedAt: _, endedAt: _end, reply: _reply, ...run}) => ({
    ...run,
    steps: steps.map(({startedAt: _start, durationMs: _took, ...step}) => step),
  }));

void test('a run on another agent thinks, reads, edits, asks and answers, and is there again after a restart', async () => {
  const {create, reopen, cwd, agents} = await setUp();
  writeFileSync(join(cwd, 'greeting.txt'), 'Dear all,\n\nHello\n');
  const {session, seen, say, runs} = create();
  const run = await say('Name the reader in the greeting');
  assert.equal(run.status, 'done', run.error);
  assert.deepEqual(
    run.steps.map(({tool, target, status}) => [tool, target, status]),
    [
      [
        'think',
        'The greeting should name who it greets, so I need to see how it is written now.',
        'done',
      ],
      ['note', 'Let me look at the greeting first.', 'done'],
      ['read', 'greeting.txt', 'done'],
      ['edit', 'greeting.txt', 'done'],
      ['bash', 'npm test', 'done'],
    ],
  );
  assert.match(run.answer, /names the reader\.\n\nBoth tests pass\./);
  assert.equal(
    readFileSync(join(cwd, 'greeting.txt'), 'utf8'),
    'Dear all,\n\nHello, reader\n',
  );
  assert.deepEqual(session.edited(), [join(cwd, 'greeting.txt')]);
  assert.deepEqual(seen.questions, [
    {
      question: 'Let Scripted run this command?\n\nnpm test',
      answers: ['Allow once', 'Allow for this session', 'Reject'],
    },
  ]);
  assert.equal(seen.began, 1);
  assert.deepEqual(seen.settled, [false]);
  assert.deepEqual(seen.failed, []);
  assert.equal(
    session.sessionName,
    'Scripted: Name the reader in the greeting',
  );
  assert.deepEqual(session.context, {
    tokens: 15_500,
    window: 200_000,
    compactAt: null,
  });
  assert.deepEqual(
    session.commands.map(({name, argumentHint, source}) => [
      name,
      argumentHint,
      source,
    ]),
    [
      ['review', 'what to look at', 'agent'],
      ['echo', undefined, 'agent'],
    ],
  );

  session.dispose();
  const again = reopen({session});
  assert.deepEqual(said(again.runs()), said(runs()));
  assert.equal(again.session.sessionName, session.sessionName);
  // The agent goes on where it was.
  const {asked} = await again.echo();
  assert.deepEqual(asked, ['Name the reader in the greeting']);
  assert.equal(again.run().handover, undefined);
  assert.equal(agents.get(ID)?.state, 'ready');
  again.session.dispose();
});

void test('a new session starts with the model picked for it and the defaults set for the agent', async () => {
  const {create, save, agents, reopen} = await setUp();
  await save({speed: 'fast', mode: 'full', gone: 'x'}, ID);
  const {session, seen, echo} = create({model: 'guest', thinkingLevel: 'high'});
  assert.equal(session.modelKey, `agent:${ID}/guest`);
  // Shown before the agent runs, and used once it does.
  assert.equal(
    session.agentInfo.options.find(option => option.id === 'speed')?.value,
    'fast',
  );
  session.prepare();
  const chosen = {
    model: 'guest',
    effort: 'high',
    mode: 'full',
    speed: 'fast',
  };
  assert.deepEqual((await echo()).options, chosen);
  assert.equal(session.thinkingLevel, 'high');
  assert.deepEqual(
    session.agentInfo.options
      .find(option => option.id === 'effort')
      ?.choices.map(choice => choice.name),
    ['Low', 'High'],
  );
  assert.ok(seen.changed > 0);
  // What this session has is not what new ones start with, but its model's levels are known from now on.
  const agent = agents.get(ID);
  assert.equal(agent?.options[0]?.value, 'large');
  assert.equal(agent?.levels.guest?.choices.length, 2);
  assert.equal(agent?.levels.large?.choices.length, 4);

  // Changed while it runs, the levels are those of the new model.
  await session.setModel(`small`, 'high');
  assert.equal(session.modelKey, `agent:${ID}/small`);
  assert.equal(session.thinkingLevel, 'off');
  await session.setModel('large', 'ultra');
  assert.equal(session.thinkingLevel, 'ultra');
  // The slider can be dragged there and back before the agent has answered.
  await Promise.all(
    ['low', 'ultra'].map(level => session.setModel('large', level)),
  );
  assert.equal(session.thinkingLevel, 'ultra');
  await session.choose('mode', 'ask');
  // New sessions still start with the agent's own level for each model.
  await until(() => agents.get(ID)?.levels.small === null, 'the last model');
  assert.equal(agents.get(ID)?.levels.large?.value, 'medium');
  session.dispose();

  // Changed while it doesn't, they wait for the next message.
  const again = reopen({session});
  assert.equal(again.session.thinkingLevel, 'ultra');
  await again.session.setModel('guest', 'low');
  assert.equal(again.session.modelKey, `agent:${ID}/guest`);
  assert.deepEqual((await again.echo()).options, {
    model: 'guest',
    effort: 'low',
    mode: 'ask',
    speed: 'fast',
  });
  again.session.dispose();
});

void test('modes that an agent lists apart work as its other options do', async () => {
  const {create, save, reopen} = await setUp('--modes');
  await save({[SESSION_MODES]: 'write'}, ID);
  const {session, echo} = create();
  assert.equal((await echo()).options.mode, 'write');
  await session.choose(SESSION_MODES, 'full');
  assert.equal((await echo()).options.mode, 'full');
  session.dispose();
  const again = reopen({session});
  assert.equal(
    again.session.agentInfo.options.find(option => option.id === SESSION_MODES)
      ?.value,
    'full',
  );
  again.session.dispose();
});

void test('a command that is not allowed does not run, and closing the question means no', async () => {
  const {create} = await setUp();
  const {session, seen, say} = create();
  for (const answer of ['Reject', undefined]) {
    seen.answer = () => answer;
    const run = await say('ask');
    assert.equal(run.status, 'done');
    assert.equal(run.answer, 'I left the tests out.');
    assert.equal(run.steps[0]?.status, 'error');
    assert.equal(run.steps[0]?.output, 'You rejected this command.');
  }
  session.dispose();
});

void test('a run stops when told to, whatever the agent is doing', async () => {
  const {create, pid} = await setUp();
  const {session, seen, run, say, echo} = create();
  // Before it has even started.
  await session.send('wait before');
  await session.abort();
  assert.equal(run().status, 'aborted');

  await session.send('wait here');
  await until(() => run().answer.includes('stop me'), 'it waits');
  await assert.rejects(session.send('another'), /one message at a time/);
  const working = pid();
  await session.abort();
  assert.equal(run().status, 'aborted');

  // While it waits for an answer.
  seen.answer = () => new Promise(() => {});
  await session.send('ask');
  await until(() => seen.questions.length > 0, 'it asks');
  await session.abort();
  assert.equal(run().status, 'aborted');
  assert.equal(session.isStreaming, false);
  assert.deepEqual(seen.settled, [true, true, true]);

  // The message that was stopped before the agent had it is not something it knows.
  assert.deepEqual((await echo()).asked, ['wait here', 'ask']);
  assert.equal(pid(), working, 'it went on running');

  // One that doesn't listen is ended, and started again for the next message.
  await session.send('stuck');
  await until(() => run().answer.includes('stops me.'), 'it is stuck');
  await session.abort();
  assert.equal(run().status, 'aborted');
  await until(() => !alive(working), 'it is ended');
  assert.equal((await say('files')).status, 'done');
  assert.equal(run().handover, undefined);
  session.dispose();
});

void test('an agent that breaks down says why, and the next message starts it again', async () => {
  const {create} = await setUp();
  const {session, say, echo, run} = create();
  const failed = await say('fail');
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'The model is overloaded. Try again later.');
  assert.equal(failed.answer, 'This is where it goes wrong.');
  const crashed = await say('crash');
  assert.equal(crashed.status, 'error');
  assert.equal(crashed.error, 'panic: the scripted agent was told to crash');
  assert.deepEqual((await echo()).asked, ['fail', 'crash']);
  assert.equal(run().error, undefined);
  session.dispose();
});

void test('an agent that wants the user signed in says where, in the thread and in Settings', async () => {
  const {create, agents, state} = await setUp('--sign-in=agent');
  assert.equal(agents.get(ID)?.state, 'needs-auth');
  const {session, say} = create();
  const run = await say('files');
  assert.equal(
    run.error,
    'Sign in to Scripted in Settings → Agent, then try again.',
  );
  writeFileSync(join(state, 'signed-in'), 'yes');
  assert.equal((await say('files')).status, 'done');
  assert.equal(agents.get(ID)?.state, 'ready');
  assert.equal(
    (await say('expired')).error,
    'Sign in to Scripted in Settings → Agent, then try again.',
  );
  assert.equal(agents.get(ID)?.state, 'needs-auth');
  session.dispose();
});

void test("an agent that can't go back to a session is given the record of it, and the thread says so", async () => {
  const {create, reopen} = await setUp('--forgets');
  const {session, say, runs} = create();
  await say('files');
  assert.equal(runs()[0]?.handover, undefined);
  session.dispose();
  const again = reopen({session});
  const {asked, sent} = await again.echo();
  assert.deepEqual(asked, []);
  assert.match(
    JSON.stringify(sent[0]),
    /your own memory of it is gone.*User: files.*\[write one\.txt\].*Agent: Both files are written/,
  );
  assert.deepEqual(sent[1], {type: 'text', text: 'echo'});
  const {handover} = again.runs()[1] ?? {};
  assert.equal(handover?.from, 'Scripted');
  assert.equal(handover?.to, 'Scripted');
  assert.equal(handover?.how, 'record');
  // Once is enough, as long as it runs.
  assert.equal((await again.echo()).sent.length, 1);
  assert.equal(again.runs()[2]?.handover, undefined);
  again.session.dispose();
  assert.deepEqual(reopen({session}).runs()[1]?.handover, handover);
});

void test('an agent that tells a session again does not add it to the thread twice', async () => {
  const {create, reopen} = await setUp('--loads');
  const {session, say} = create();
  await say('files');
  session.dispose();
  const again = reopen({session});
  assert.deepEqual((await again.echo()).asked, ['files']);
  assert.equal(again.runs().length, 2);
  assert.equal(again.runs()[1]?.handover, undefined);
  assert.match(again.runs()[1]?.answer ?? '', /^\{"sent"/);
  again.session.dispose();
});

void test('files and images go to the agent after the text, and images only to one that takes them', async () => {
  const image = {type: 'image' as const, data: 'AAAA', mimeType: 'image/png'};
  const prefix =
    '<file name="/tmp/notes.txt">\nTwo\nlines\n</file>\n<file name="/tmp/a.png"></file>\n';
  const sentBy = async (...flags: string[]) => {
    const {create} = await setUp(...flags);
    const {session, run} = create();
    await session.send(`${prefix}/echo this`, {images: [image, {...image}]});
    await session.waitForIdle();
    session.dispose();
    return echoOf(run()).sent;
  };
  const words = (text: string) => ({type: 'text', text});
  const files = [
    words('/echo this'),
    words('<file name="/tmp/notes.txt">\nTwo\nlines\n</file>'),
    words('<file name="/tmp/a.png"></file>'),
  ];
  assert.deepEqual(await sentBy('--images'), [...files, image, image]);
  const left = words(
    '[An image was left out: this agent does not take images.]',
  );
  assert.deepEqual(await sentBy(), [...files, left, left]);
});

void test('a session whose agent was removed can still be read', async () => {
  const {create, reopen, agents} = await setUp();
  const {session, say} = create();
  await say('files');
  await agents.remove(ID);
  assert.equal(session.agentInfo.name, 'Scripted');
  session.dispose();
  const again = reopen({session});
  assert.equal(again.runs()[0]?.answer, 'Both files are written.');
  assert.deepEqual(again.session.agentInfo, {
    id: ID,
    name: 'Scripted',
    options: [],
  });
  await assert.rejects(
    again.session.send('more'),
    /Scripted is no longer in Trivium\. Add it again in Settings → Agent/,
  );
  assert.equal(again.runs().length, 1);
});

void test('a session that closes in the middle of a run keeps what there was, and ends its agent', async () => {
  const {create, reopen, pid} = await setUp();
  const {session, run} = create();
  await session.send('wait');
  await until(() => run().answer.includes('stop me'), 'it waits');
  const working = pid();
  session.dispose();
  await until(() => !alive(working), 'the agent ended');
  const [kept] = reopen({session}).runs();
  assert.equal(kept?.answer.trim(), 'Waiting until you stop me.');
  assert.equal(kept?.error, undefined);
});

void test('a session whose folder is gone says so', async () => {
  const {create, cwd} = await setUp();
  const {session, say} = create();
  await rm(cwd, {recursive: true});
  assert.equal(existsSync(cwd), false);
  assert.equal((await say('files')).error, `${cwd} is gone.`);
  session.dispose();
});

void test("the user's name for a session stands, and the agent's may change until then", async () => {
  const {create} = await setUp();
  const {session, say} = create();
  session.setSessionName('Mine');
  await say('files');
  assert.equal(session.sessionName, 'Mine');
  session.dispose();
});
