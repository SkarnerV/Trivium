import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import test, {after} from 'node:test';
import {AcpAgents} from '../src/main/acp-agents.ts';
import {
  agentLaunch,
  findProgram,
  programLaunch,
} from '../src/main/acp-process.ts';
import {AcpRegistry} from '../src/main/acp-registry.ts';
import type {Fetch} from '../src/main/download.ts';
import {SettingsStore} from '../src/main/settings.ts';
import type {TerminalManager} from '../src/main/terminals.ts';
import {
  type AgentInfo,
  agentModels,
  parseAgentKey,
  SESSION_MODES,
} from '../src/shared/acp-agents.ts';

/** Adding, checking and signing in to agents, with the scripted agent as a program of its own. */

const root = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'trivium-acp-agents-')),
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

const REGISTRY =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';
const platform = `${{darwin: 'darwin', win32: 'windows'}[process.platform as string] ?? 'linux'}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`;
const program = resolve(import.meta.dirname, '../dev/acp-agent.ts');

const plainEnv = () =>
  Promise.resolve(
    Object.fromEntries(
      Object.entries(process.env).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, value]],
      ),
    ),
  );

/** Runs a program without a terminal and presses Enter, as the user would in one. */
const terminals: Pick<TerminalManager, 'run' | 'kill'> & {ran: string[][]} = {
  ran: [],
  run(session, {file, args, env, name}, cwd, _cols, _rows, onExit) {
    const words = typeof args === 'string' ? [args] : args;
    this.ran.push(words);
    const child = spawn(file, words, {cwd, env});
    child.stdin.end('\n');
    child.once('close', () => onExit?.());
    return {id: session, shell: name, cwd, text: '', end: 0};
  },
  kill: () => {},
};

let count = 0;
/** The manager with settings of its own, and what it tells the window. */
function setUp(pages: Record<string, string | Buffer> = {}) {
  const dir = join(root, String(++count));
  const settings = new SettingsStore(join(root, `settings-${count}.json`));
  const told: AgentInfo[][] = [];
  const fetch: Fetch = url => {
    const page = pages[url];
    return Promise.resolve(
      page === undefined
        ? new Response('', {status: 404})
        : new Response(typeof page === 'string' ? page : new Uint8Array(page)),
    );
  };
  const agents = new AcpAgents({
    settings,
    registry: new AcpRegistry({dir, fetch}),
    terminals,
    version: '1.0.0',
    emit: list => told.push(list),
    environment: plainEnv,
  });
  made.push(agents);
  const settled = async (id: string): Promise<AgentInfo> => {
    for (let tries = 0; tries < 1500; tries++) {
      const agent = agents.list().find(other => other.id === id);
      if (agent && !['installing', 'checking'].includes(agent.state)) {
        return agent;
      }
      await new Promise(done => setTimeout(done, 10));
    }
    throw new Error(`Timed out waiting for ${id}`);
  };
  /** Adds the scripted agent with these flags, and waits until it was checked. */
  const add = async (name: string, ...flags: string[]) => {
    await agents.save({
      name,
      command: [
        process.execPath,
        '--experimental-strip-types',
        program,
        ...flags,
      ],
      env: {NODE_NO_WARNINGS: '1'},
      defaults: {},
    });
    return settled(`custom.${name.toLowerCase()}`);
  };
  return {agents, settings, told, settled, add, dir};
}

const newState = () => join(root, `state-${++count}`);

/** Whether the scripted agent that kept its state there is still running. */
function running(state: string): boolean {
  try {
    process.kill(Number(readFileSync(join(state, 'pid'), 'utf8')), 0);
    return true;
  } catch {
    return false;
  }
}
async function gone(state: string): Promise<void> {
  for (let tries = 0; running(state); tries++) {
    assert.ok(tries < 500, 'the agent ended');
    await new Promise(done => setTimeout(done, 10));
  }
}

void test('an agent added by its command is checked, and says itself what it offers', async () => {
  const {agents, settings, told, settled, add} = setUp();
  const state = newState();
  const agent = await add('Scripted', `--state=${state}`, '--images');
  assert.equal(agent.state, 'ready', agent.error);
  assert.equal(agent.id, 'custom.scripted');
  assert.equal(agent.images, true);
  assert.deepEqual(
    agent.options.map(({id, category, value}) => [id, category, value]),
    [
      ['model', 'model', 'large'],
      ['effort', 'thought_level', 'medium'],
      ['mode', 'mode', 'ask'],
      ['speed', 'speed', 'standard'],
    ],
  );
  assert.deepEqual(
    agentModels(agent).map(({key, name, provider, thinkingLevels}) => [
      key,
      name,
      provider,
      thinkingLevels.length,
    ]),
    [
      ['agent:custom.scripted/large', 'Acme Large', 'Acme', 4],
      ['agent:custom.scripted/small', 'Acme Small', 'Acme', 4],
      ['agent:custom.scripted/guest', 'Guest 2', 'Other', 4],
    ],
  );
  assert.deepEqual(parseAgentKey('agent:custom.scripted/a/b:c'), {
    agent: 'custom.scripted',
    model: 'a/b:c',
  });
  assert.equal(parseAgentKey('openai/gpt'), undefined);
  assert.ok(told.some(list => list[0]?.state === 'checking'));
  // It ran only to be looked at, and what it said is there at the next start.
  await gone(state);
  assert.deepEqual(settings.get().agents[0]?.options, agent.options);

  await assert.rejects(add('scripted'), /exists already/);
  // Renamed, it leaves its old name free, and stays the agent of its sessions.
  const input = {
    command: [agent.command, ...agent.args],
    env: {},
    defaults: {},
  };
  await agents.save({...input, name: 'Renamed'}, agent.id);
  await agents.save({...input, name: 'Scripted'});
  const other = await settled('custom.scripted-2');
  assert.equal(other.name, 'Scripted');
  await assert.rejects(
    agents.save({...input, name: 'Scripted'}, agent.id),
    /exists already/,
  );
  await agents.remove(other.id);

  // New sessions that were to start on it go back to pi.
  const {apps} = settings.get();
  const startOn = (model: string) =>
    settings.update({
      apps: {...apps, code: {...apps.code, model, thinkingLevel: 'high'}},
    });
  await startOn('agent:custom.other/large');
  await agents.remove(agent.id);
  assert.equal(settings.get().apps.code.model, 'agent:custom.other/large');
  await add('Scripted');
  await startOn('agent:custom.scripted/large');
  await agents.remove(agent.id);
  assert.equal(settings.get().apps.code.model, undefined);
  assert.equal(settings.get().apps.code.thinkingLevel, undefined);
  assert.deepEqual(agents.list(), []);
  assert.equal(agents.get(agent.id), undefined);
});

void test('what an agent offers can come without a session, as modes, or not at all', async () => {
  const {add} = setUp();
  const preview = await add('Preview', '--preview');
  assert.equal(preview.options.length, 4);
  const modes = await add('Modes', '--modes');
  const mode = modes.options.find(option => option.category === 'mode');
  assert.equal(mode?.id, SESSION_MODES);
  assert.deepEqual(
    mode.choices.map(choice => choice.name),
    ['Ask first', 'Edit files', 'Full access'],
  );
  const plain = await add('Plain', '--plain');
  assert.equal(plain.state, 'ready');
  assert.deepEqual(plain.options, []);
  // Its one entry in the model menu is the agent itself.
  assert.deepEqual(
    agentModels(plain).map(({key, name, reasoning}) => [key, name, reasoning]),
    [['agent:custom.plain/', 'Plain', false]],
  );
});

void test('an agent signs in by itself or in a terminal, and is ready after', async () => {
  const {agents, add, settled} = setUp();
  const byItself = await add(
    'Browser',
    `--state=${newState()}`,
    '--sign-in=agent',
  );
  assert.equal(byItself.state, 'needs-auth');
  assert.deepEqual(byItself.signIn, [
    {id: 'browser', name: 'Sign in in the browser'},
  ]);
  await agents.signIn(byItself.id, 'browser');
  assert.equal((await settled(byItself.id)).state, 'ready');

  const inTerminal = await add(
    'Terminal',
    `--state=${newState()}`,
    '--sign-in=terminal',
  );
  assert.equal(inTerminal.state, 'needs-auth');
  assert.deepEqual(inTerminal.signIn[0]?.terminal, {
    args: ['--setup'],
    env: {},
  });
  await agents.terminal(inTerminal.id, 'setup', 80, 24);
  assert.equal(terminals.ran.at(-1)?.at(-1), '--setup');
  for (let tries = 0; tries < 1000; tries++) {
    if (agents.get(inTerminal.id)?.state === 'ready') {
      break;
    }
    await new Promise(done => setTimeout(done, 10));
  }
  assert.equal(agents.get(inTerminal.id)?.state, 'ready');
  await assert.rejects(
    agents.terminal(byItself.id, 'browser', 80, 24),
    /doesn't sign in through a terminal/,
  );
});

void test('an agent that cannot start says why, and starts once its command is right', async () => {
  const {agents, settled} = setUp();
  const node = (script: string) => [process.execPath, '-e', script];
  const save = (command: string[], id?: string) =>
    agents.save({name: 'Broken', command, env: {}, defaults: {}}, id);
  await save(['no-such-program-here', 'acp']);
  const id = 'custom.broken';
  const missing = await settled(id);
  assert.equal(missing.state, 'failed');
  assert.equal(missing.error, "no-such-program-here isn't on this computer.");
  await save(node('console.error("no license found"); process.exit(4)'), id);
  assert.equal((await settled(id)).error, 'no license found');
  await save(
    node(
      'const dive = n => { if (!n) throw new Error("no such profile"); dive(n - 1); }; dive(9);',
    ),
    id,
  );
  assert.match((await settled(id)).error ?? '', /Error: no such profile/);
  await save(node('process.exit(4)'), id);
  assert.equal((await settled(id)).error, 'It stopped with code 4.');
  await save([process.execPath, '--experimental-strip-types', program], id);
  const fixed = await settled(id);
  assert.equal(fixed.state, 'ready', fixed.error);
  assert.equal(fixed.error, undefined);
  await assert.rejects(save([], id), /Enter the command/);
  await assert.rejects(
    agents.save({name: ' ', command: ['x'], env: {}, defaults: {}}),
    /Give the agent a name/,
  );
});

void test("Trivium's own agent adds one and hears how it went, and changes it under the same name", async () => {
  const {agents, settings} = setUp();
  const node = [process.execPath, '--experimental-strip-types'];
  const failed = await agents.add({
    name: 'Mine',
    command: [...node, '-e', 'console.error("no such mode"); process.exit(2)'],
    env: {},
  });
  assert.equal(failed.state, 'failed');
  assert.match(failed.error ?? '', /no such mode/);

  // What the user set meanwhile outlives the next try.
  await agents.save(
    {name: 'Mine', command: node, env: {KEY: 'secret'}, defaults: {a: 'b'}},
    failed.id,
  );
  const state = newState();
  const ready = await agents.add({
    name: ' mine ',
    command: [...node, program, `--state=${state}`],
    env: {NODE_NO_WARNINGS: '1'},
  });
  assert.equal(ready.state, 'ready', ready.error);
  assert.equal(ready.id, failed.id);
  assert.deepEqual(ready.env, {KEY: 'secret', NODE_NO_WARNINGS: '1'});
  assert.deepEqual(ready.defaults, {a: 'b'});
  assert.equal(settings.get().agents.length, 1);
  await gone(state);

  const signIn = await agents.add({
    name: 'Locked',
    command: [...node, program, `--state=${newState()}`, '--sign-in=agent'],
    env: {NODE_NO_WARNINGS: '1'},
  });
  assert.equal(signIn.state, 'needs-auth');
});

void test("an agent's variables read the environment or a command, and a home folder is found", async () => {
  const launch = await agentLaunch(
    {
      command: '~/bin/agent',
      args: ['~/data', 'a b'],
      registryEnv: {AGENT_UPDATES: 'off', KEEP: 'registry'},
      env: {KEY: '${SECRET}', KEEP: 'mine', SAID: '!echo hello'},
    },
    {args: ['--login'], env: {MODE: 'login'}},
    () => Promise.resolve({SECRET: 's3cret', PATH: '/nowhere'}),
  ).catch((error: unknown) => error);
  // The program isn't there, so only the message can be checked.
  assert.match(String(launch), /bin[\\/]agent isn't on this computer/);

  const found = await agentLaunch(
    {
      command: process.execPath,
      args: ['~/data'],
      registryEnv: {AGENT_UPDATES: 'off', KEEP: 'registry'},
      env: {KEY: '${SECRET}', KEEP: 'mine', SAID: '!echo hello'},
    },
    {args: ['--login'], env: {MODE: 'login'}},
    () => Promise.resolve({SECRET: 's3cret'}),
  );
  assert.deepEqual(found.args, [join(homedir(), 'data'), '--login']);
  assert.deepEqual(found.env, {
    SECRET: 's3cret',
    AGENT_UPDATES: 'off',
    KEEP: 'mine',
    KEY: 's3cret',
    SAID: 'hello',
    MODE: 'login',
  });
  await assert.rejects(
    agentLaunch({command: 'npx', args: [], env: {}}, undefined, () =>
      Promise.resolve({PATH: ''}),
    ),
    /needs Node\.js/,
  );
  await assert.rejects(
    agentLaunch({command: 'uvx', args: [], env: {}}, undefined, () =>
      Promise.resolve({PATH: ''}),
    ),
    /needs uv/,
  );
});

void test('on Windows, npx is a .cmd that runs through the command prompt with its arguments kept whole', () => {
  const env = {Path: 'C:\\Tools;C:\\Program Files\\nodejs', ComSpec: 'cmd'};
  const npx = findProgram(
    'npx',
    env,
    'win32',
    path => path === 'C:\\Program Files\\nodejs\\npx.cmd',
  );
  assert.equal(npx, 'C:\\Program Files\\nodejs\\npx.cmd');
  assert.deepEqual(programLaunch(npx, ['-y', 'a@1', 'x & "y"'], env, 'win32'), {
    file: 'cmd',
    args: [
      '/d',
      '/s',
      '/c',
      '"^"C:\\Program^ Files\\nodejs\\npx.cmd^" ^"-y^" ^"a@1^" ^"x^ ^&^ \\^"y\\^"^""',
    ],
    env,
    verbatim: true,
  });
  assert.equal(
    findProgram(
      'agent.exe',
      env,
      'win32',
      path => path === 'C:\\Tools\\agent.exe',
    ),
    'C:\\Tools\\agent.exe',
  );
  assert.equal(
    findProgram('agent', {PATH: '/a:/b'}, 'linux', () => false),
    undefined,
  );
  assert.equal(
    findProgram('agent', {PATH: '/a:/b'}, 'linux', path => path === '/b/agent'),
    '/b/agent',
  );
  assert.deepEqual(
    programLaunch('C:\\a.exe', ['x y'], env, 'win32').verbatim,
    false,
  );
});

/** A registry with one agent, whose build is the program itself: a script that starts the scripted agent. */
function registryWith(version: string, download: string) {
  return JSON.stringify({
    agents: [
      {
        id: 'listed',
        name: 'Listed',
        version,
        description: 'From the registry',
        distribution: {
          binary: {
            [platform]: {
              archive: `https://cdn.test/${download}`,
              cmd: './agent',
              args: ['--plain'],
              env: {NODE_NO_WARNINGS: '1'},
            },
          },
        },
      },
    ],
  });
}

void test(
  'an agent from the registry is downloaded, updated in place and removed',
  // Windows needs a real program there, which this can't make.
  {skip: process.platform === 'win32'},
  async () => {
    const script = `#!/bin/sh\nexec "${process.execPath}" --experimental-strip-types "${program}" "$@"\n`;
    const pages: Record<string, string> = {
      [REGISTRY]: registryWith('1.0.0', 'missing'),
      'https://cdn.test/agent': script,
    };
    const {agents, settings, settled, told, dir, add} = setUp(pages);
    assert.deepEqual(
      (await agents.registryAgents()).map(({id, name}) => [id, name]),
      [['listed', 'Listed']],
    );
    // The first download fails: it stays in the list with the reason, and Try again downloads it anew.
    await agents.install('listed');
    const failed = await settled('listed');
    assert.equal(failed.state, 'failed');
    assert.match(failed.error ?? '', /download failed \(404\)/);
    assert.ok(told.some(list => list[0]?.state === 'installing'));
    assert.deepEqual(settings.get().agents, []);
    pages['https://cdn.test/missing'] = script;
    await agents.check('listed');
    const ready = await settled('listed');
    assert.equal(ready.state, 'ready', ready.error);
    assert.equal(ready.version, '1.0.0');
    assert.equal(ready.command, join(dir, 'listed', '1.0.0', 'agent'));
    await add('Other', '--plain');

    // The user's own variables and its place in the list outlast an update.
    await agents.save(
      {name: 'x', command: ['x'], env: {MINE: '1'}, defaults: {}},
      'listed',
    );
    await settled('listed');
    const option = (category: string) => ({
      id: category,
      name: category,
      category,
      value: 'large',
      choices: [{value: 'large', name: 'Large'}],
    });
    const thinking = option('thought_level');
    await agents.learn('listed', [option('model'), thinking], true);
    assert.deepEqual(agents.get('listed')?.levels, {large: thinking});
    pages[REGISTRY] = registryWith('1.1.0', 'agent');
    await new AcpRegistry({
      dir,
      fetch: url => Promise.resolve(new Response(pages[url])),
    }).list(0);
    const again = new AcpAgents({
      settings,
      registry: new AcpRegistry({
        dir,
        fetch: url => Promise.resolve(new Response(pages[url])),
      }),
      terminals,
      version: '1.0.0',
      emit: () => {},
      environment: plainEnv,
    });
    made.push(again);
    assert.equal(again.list()[0]?.update, '1.1.0');
    await again.install('listed');
    assert.deepEqual(
      again
        .list()
        .map(({id, version, update, env}) => [id, version, update, env.MINE]),
      [
        ['listed', '1.1.0', undefined, '1'],
        ['custom.other', undefined, undefined, undefined],
      ],
    );
    assert.deepEqual(again.get('listed')?.levels, {}, 'learned anew');
    assert.ok(existsSync(join(dir, 'listed', '1.0.0')), 'may still be in use');
    again.start();
    for (let tries = 0; existsSync(join(dir, 'listed', '1.0.0')); tries++) {
      assert.ok(tries < 200, 'the next start deletes the old version');
      await new Promise(done => setTimeout(done, 10));
    }
    await again.remove('listed');
    assert.equal(existsSync(join(dir, 'listed')), false);
    assert.deepEqual(
      again.list().map(({id}) => id),
      ['custom.other'],
    );
  },
);

void test('what a session learns is kept for the model menu of the next one', async () => {
  const {agents, add} = setUp();
  const {id, options} = await add('Learner');
  const now = (values: Record<string, string>, without: string[] = []) =>
    options
      .filter(option => !without.includes(option.id))
      .map(option => ({...option, value: values[option.id] ?? option.value}));
  const levels = () =>
    Object.fromEntries(
      agentModels(agents.get(id) ?? assert.fail()).map(model => [
        model.id,
        model.thinkingLevels.length,
      ]),
    );
  // A session changed its model to one that doesn't think, and its mode: neither is what new sessions start with.
  await agents.learn(
    id,
    now({model: 'small', mode: 'full'}, ['effort']),
    false,
  );
  assert.deepEqual(levels(), {large: 4, small: 0, guest: 4});
  assert.deepEqual(
    agents.get(id)?.options.map(option => option.value),
    ['large', 'ask', 'standard', 'medium'],
  );
  // One that was just opened says what the agent itself starts with.
  await agents.learn(id, now({mode: 'write'}), true);
  assert.equal(
    agents.get(id)?.options.find(option => option.id === 'mode')?.value,
    'write',
  );
  await agents.report(id, 'needs-auth');
  assert.equal(agents.get(id)?.state, 'ready', 'it has no way to sign in');
  await agents.learn('custom.unknown', [], true);
});

void test('quitting ends an agent at once', async () => {
  const {agents, add} = setUp();
  const state = newState();
  const {id} = await add('Stays', `--state=${state}`);
  await gone(state);
  const link = await agents.connect(agents.get(id) ?? assert.fail(), root);
  assert.equal(running(state), true);
  writeFileSync(join(state, 'note'), '');
  agents.dispose();
  await gone(state);
  assert.equal(link.signal.aborted, true);
  await assert.rejects(agents.connect(agents.get(id) ?? assert.fail(), root));
});
