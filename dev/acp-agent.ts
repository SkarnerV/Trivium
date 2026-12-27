// Development only: a scripted agent that speaks the Agent Client Protocol (ACP) over stdio, so sessions on other
// agents can be tried and tested without an account. In Settings, add it by its command: node <path>/dev/acp-agent.ts
//
// Its flags:
// --state=<folder>  Keeps its sessions and sign-in there, so that it knows them when it starts again.
// --sign-in=agent|terminal  Needs signing in first: by itself, or by running it in a terminal with --setup added.
// --modes  Lists its modes apart from its options, as some agents do.
// --plain  Offers no options or modes at all.
// --preview  Says what it offers without a session.
// --images  Takes images.
// --forgets  Can't go back to a session.
// --loads  Goes back to a session by telling all of it again, rather than taking it up silently.
//
// Its stories, by a word in the prompt. By default it thinks, reads a file, edits it, asks to run a command and answers.
// - "echo" answers with what it was sent, what it remembers and the options in use, as JSON.
// - "files" edits two files in one tool call, and "build" one through a command, which doesn't say so.
// - "wait" goes on until it is stopped, and "stuck" even then. "ask" does nothing but ask.
// - "crash" ends the program halfway, and "fail" the turn. "expired" says that signing in is needed.
import {
  agent,
  type AgentContext,
  methods,
  ndJsonStream,
  type PermissionOption,
  PROTOCOL_VERSION,
  RequestError,
  type SessionConfigOption,
  type SessionConfigSelectOption,
  type SessionModeState,
  type SessionUpdate,
  type StopReason,
  type ToolCallContent,
} from '@agentclientprotocol/sdk';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {setTimeout as sleep} from 'node:timers/promises';

const flag = (name: string): string | undefined => {
  const given = process.argv.find(arg => arg.split('=')[0] === `--${name}`);
  return given && (given.split('=')[1] ?? '');
};
const state = flag('state');
if (state) {
  mkdirSync(state, {recursive: true});
}
/** Writes to and reads from the folder that --state names, if any. */
const keep = (name: string, text: string): void => {
  if (state) {
    writeFileSync(join(state, name), text);
  }
};
const kept = (name: string): string | undefined =>
  state && existsSync(join(state, name))
    ? readFileSync(join(state, name), 'utf8')
    : undefined;
const SIGNED_IN = 'signed-in';
// Tests look whether it is gone once it should be.
keep('pid', String(process.pid));

if (flag('setup') !== undefined) {
  const terminal = createInterface(process.stdin, process.stdout);
  await terminal.question('Press Enter to sign in to the scripted agent. ');
  keep(SIGNED_IN, 'yes');
  console.log('Signed in.');
  process.exit(0);
}

interface Session {
  cwd: string;
  /** What it was asked before, which a session it no longer knows doesn't have. */
  asked: string[];
  options: Record<string, string>;
}

const isSession = (value: unknown): value is Session =>
  typeof value === 'object' && value !== null && 'asked' in value;

const sessions = new Map<string, Session>();
const stops = new Map<string, AbortController>();
const save = (id: string) =>
  keep(`${id}.json`, JSON.stringify(sessions.get(id)));

const choice = (value: string, name: string): SessionConfigSelectOption => ({
  value,
  name,
});
const LEVELS: Record<string, SessionConfigSelectOption[]> = {
  large: [
    choice('low', 'Low'),
    choice('medium', 'Medium'),
    choice('high', 'High'),
    choice('ultra', 'Ultra'),
  ],
  small: [],
  guest: [choice('low', 'Low'), choice('high', 'High')],
};
const MODES = [
  choice('ask', 'Ask first'),
  choice('write', 'Edit files'),
  choice('full', 'Full access'),
];
const DEFAULTS = {
  model: 'large',
  effort: 'medium',
  mode: 'ask',
  speed: 'standard',
};

function configOptions(chosen: Record<string, string>): SessionConfigOption[] {
  if (flag('plain') !== undefined) {
    return [];
  }
  const levels = LEVELS[chosen.model] ?? [];
  const known = levels.some(level => level.value === chosen.effort);
  return [
    {
      type: 'select',
      id: 'model',
      name: 'Model',
      category: 'model',
      currentValue: chosen.model,
      options: [
        {
          group: 'acme',
          name: 'Acme',
          options: [
            choice('large', 'Acme Large'),
            choice('small', 'Acme Small'),
          ],
        },
        {group: 'other', name: 'Other', options: [choice('guest', 'Guest 2')]},
      ],
    },
    ...(levels.length
      ? [
          {
            type: 'select' as const,
            id: 'effort',
            name: 'Reasoning effort',
            category: 'thought_level',
            currentValue: known ? chosen.effort : levels[0].value,
            options: levels,
          },
        ]
      : []),
    ...(flag('modes') === undefined
      ? [
          {
            type: 'select' as const,
            id: 'mode',
            name: 'Mode',
            category: 'mode',
            currentValue: chosen.mode,
            options: MODES,
          },
        ]
      : []),
    {
      type: 'select',
      id: 'speed',
      name: 'Speed',
      category: 'speed',
      currentValue: chosen.speed,
      options: [choice('standard', 'Standard'), choice('fast', 'Fast')],
    },
  ];
}

/** What a session offers, as the answers that open one give it. */
const offered = (chosen: Record<string, string>) => ({
  configOptions: configOptions(chosen),
  modes:
    flag('modes') === undefined
      ? undefined
      : ({
          currentModeId: chosen.mode,
          availableModes: MODES.map(({value, name}) => ({id: value, name})),
        } satisfies SessionModeState),
});

function known(id: string): Session {
  const session = sessions.get(id);
  if (!session) {
    throw RequestError.sessionNotFound(id);
  }
  return session;
}

function needSignIn(): void {
  if (flag('sign-in') !== undefined && !kept(SIGNED_IN)) {
    throw RequestError.authRequired();
  }
}

const PERMISSIONS: PermissionOption[] = [
  {optionId: 'once', name: 'Allow once', kind: 'allow_once'},
  {optionId: 'always', name: 'Allow for this session', kind: 'allow_always'},
  {optionId: 'no', name: 'Reject', kind: 'reject_once'},
];

/** One turn's story, told to the client as it goes. */
class Turn {
  private readonly client: AgentContext;
  private readonly sessionId: string;
  private readonly signal: AbortSignal;
  private calls = 0;

  constructor(client: AgentContext, sessionId: string, signal: AbortSignal) {
    this.client = client;
    this.sessionId = sessionId;
    this.signal = signal;
  }

  private get session(): Session {
    return known(this.sessionId);
  }

  async tell(update: SessionUpdate): Promise<void> {
    this.signal.throwIfAborted();
    await this.client.notify(methods.client.session.update, {
      sessionId: this.sessionId,
      update,
    });
  }

  /** Writes a few words at a time, as a model does. */
  async say(
    text: string,
    kind: 'agent_message_chunk' | 'agent_thought_chunk' = 'agent_message_chunk',
  ): Promise<void> {
    for (const part of text.match(/\S+\s*/g) ?? []) {
      await this.tell({
        sessionUpdate: kind,
        content: {type: 'text', text: part},
      });
      await sleep(12);
    }
  }

  private id(): string {
    this.calls++;
    return `call-${this.session.asked.length}-${this.calls}`;
  }

  async read(path: string): Promise<string> {
    const toolCallId = this.id();
    await this.tell({
      sessionUpdate: 'tool_call',
      toolCallId,
      title: `Read ${path}`,
      kind: 'read',
      status: 'in_progress',
      locations: [{path}],
    });
    const text = readFileSync(path, 'utf8');
    await this.tell({
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: 'completed',
      content: [{type: 'content', content: {type: 'text', text}}],
    });
    return text;
  }

  /** Replaces files, all in one tool call. */
  async edit(files: Array<{path: string; text: string}>): Promise<void> {
    const toolCallId = this.id();
    const content: ToolCallContent[] = files.map(({path, text}) => ({
      type: 'diff',
      path,
      oldText: existsSync(path) ? readFileSync(path, 'utf8') : null,
      newText: text,
    }));
    await this.tell({
      sessionUpdate: 'tool_call',
      toolCallId,
      title: `Edit ${files.length} file${files.length === 1 ? '' : 's'}`,
      kind: 'edit',
      status: 'in_progress',
      locations: files.map(({path}) => ({path})),
      content,
    });
    for (const {path, text} of files) {
      writeFileSync(path, text);
    }
    await this.tell({
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: 'completed',
    });
  }

  /** Runs a command that only pretends to, after asking when its mode says so. */
  async command(command: string, output: string): Promise<boolean> {
    const toolCallId = this.id();
    await this.tell({
      sessionUpdate: 'tool_call',
      toolCallId,
      title: `\`${command}\``,
      kind: 'execute',
      status: 'pending',
      rawInput: {command},
    });
    if (this.session.options.mode === 'ask') {
      const {outcome} = await this.client.request(
        methods.client.session.requestPermission,
        {
          sessionId: this.sessionId,
          toolCall: {toolCallId},
          options: PERMISSIONS,
        },
      );
      this.signal.throwIfAborted();
      if (outcome.outcome === 'cancelled' || outcome.optionId === 'no') {
        await this.tell({
          sessionUpdate: 'tool_call_update',
          toolCallId,
          status: 'failed',
          content: [
            {
              type: 'content',
              content: {type: 'text', text: 'You rejected this command.'},
            },
          ],
        });
        return false;
      }
    }
    await this.tell({
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: 'in_progress',
    });
    for (const [index] of output.split('\n').entries()) {
      await sleep(80);
      const text = output
        .split('\n')
        .slice(0, index + 1)
        .join('\n');
      await this.tell({
        sessionUpdate: 'tool_call_update',
        toolCallId,
        content: [
          {
            type: 'content',
            content: {type: 'text', text: `\`\`\`console\n${text}\n\`\`\``},
          },
        ],
      });
    }
    await this.tell({
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: 'completed',
    });
    return true;
  }

  async play(prompt: string, sent: unknown): Promise<StopReason> {
    const {cwd, asked, options} = this.session;
    const file = (name: string) => join(cwd, name);
    if (/\becho\b/.test(prompt)) {
      await this.say(
        JSON.stringify({sent, asked: asked.slice(0, -1), options, cwd}),
      );
    } else if (/\bfiles\b/.test(prompt)) {
      await this.edit([
        {path: file('one.txt'), text: 'one\n'},
        {path: file('two.txt'), text: 'two\n'},
      ]);
      await this.say('Both files are written.');
    } else if (/\bbuild\b/.test(prompt)) {
      writeFileSync(file('built.txt'), 'built\n');
      await this.command('npm run build', 'built built.txt');
      await this.say('It is built.');
    } else if (/\bwait\b/.test(prompt)) {
      await this.say('Waiting until you stop me.');
      await sleep(600_000, undefined, {signal: this.signal});
    } else if (/\bstuck\b/.test(prompt)) {
      await this.say('Nothing stops me.');
      await sleep(600_000);
    } else if (/\bask\b/.test(prompt)) {
      const ran = await this.command('npm test', 'All tests pass.');
      await this.say(ran ? 'The tests pass.' : 'I left the tests out.');
    } else if (/\bcrash\b/.test(prompt)) {
      await this.say('This is where I stop.');
      console.error('panic: the scripted agent was told to crash');
      process.exit(3);
    } else if (/\bfail\b/.test(prompt)) {
      await this.say('This is where it goes wrong.');
      throw RequestError.internalError({
        details: 'The model is overloaded. Try again later.',
      });
    } else if (/\bexpired\b/.test(prompt)) {
      throw RequestError.authRequired();
    } else {
      const greeting = file('greeting.txt');
      if (!existsSync(greeting)) {
        writeFileSync(greeting, 'Dear all,\n\nHello\n\nYours\n');
      }
      await this.say(
        'The greeting should name who it greets, so I need to see how it is written now.',
        'agent_thought_chunk',
      );
      await this.say('Let me look at the greeting first.');
      const text = await this.read(greeting);
      await this.edit([
        {path: greeting, text: text.replace(/^Hello.*$/m, 'Hello, reader')},
      ]);
      const ran = await this.command(
        'npm test',
        '✔ greets the reader\n✔ signs off\ntests 2 · pass 2',
      );
      await this.say(
        `The greeting in \`greeting.txt\` now names the reader.\n\n${ran ? 'Both tests pass.' : "I didn't run the tests."}`,
      );
    }
    await this.tell({
      sessionUpdate: 'usage_update',
      used: 12_000 + asked.length * 3500,
      size: 200_000,
    });
    return 'end_turn';
  }
}

const COMMANDS = {
  sessionUpdate: 'available_commands_update',
  availableCommands: [
    {
      name: 'review',
      description: 'Reviews what changed',
      input: {hint: 'what to look at'},
    },
    {name: 'echo', description: 'Answers with what it was sent'},
  ],
} satisfies SessionUpdate;

const reopen = (sessionId: string): Session => {
  needSignIn();
  const saved: unknown = JSON.parse(kept(`${sessionId}.json`) ?? 'null');
  if (!isSession(saved)) {
    throw RequestError.sessionNotFound(sessionId);
  }
  sessions.set(sessionId, saved);
  return saved;
};

const loads = flag('loads') !== undefined;
const resumes = flag('forgets') === undefined && !loads;
const stdin = new ReadableStream<Uint8Array>({
  start(controller) {
    process.stdin.on('data', (chunk: Buffer) => controller.enqueue(chunk));
    process.stdin.once('end', () => controller.close());
  },
});
const app = agent({name: 'Scripted'})
  .onRequest(methods.agent.initialize, () => ({
    protocolVersion: PROTOCOL_VERSION,
    agentInfo: {name: 'scripted', title: 'Scripted', version: '1.0.0'},
    authMethods:
      flag('sign-in') === 'terminal'
        ? [
            {
              type: 'terminal' as const,
              id: 'setup',
              name: 'Sign in in a terminal',
              args: ['--setup'],
            },
          ]
        : flag('sign-in') === 'agent'
          ? [{id: 'browser', name: 'Sign in in the browser'}]
          : [],
    agentCapabilities: {
      loadSession: loads,
      promptCapabilities: {image: flag('images') !== undefined},
      sessionCapabilities: {
        close: {},
        delete: {},
        ...(resumes ? {resume: {}} : {}),
        ...(flag('preview') === undefined ? {} : {options: {}}),
      },
    },
  }))
  .onRequest(methods.agent.authenticate, async () => {
    await sleep(300);
    keep(SIGNED_IN, 'yes');
    return {};
  })
  .onRequest(methods.agent.session.options, () => {
    needSignIn();
    return offered(DEFAULTS);
  })
  .onRequest(methods.agent.session.new, ({params, client}) => {
    needSignIn();
    const sessionId = `faux-${Date.now().toString(36)}-${sessions.size}`;
    sessions.set(sessionId, {
      cwd: params.cwd,
      asked: [],
      options: {
        ...DEFAULTS,
        ...Object.fromEntries(
          (params.configOptions ?? []).map(({configId, value}) => [
            configId,
            String(value),
          ]),
        ),
      },
    });
    save(sessionId);
    setTimeout(
      () =>
        void client
          .notify(methods.client.session.update, {sessionId, update: COMMANDS})
          .catch(() => {}),
      10,
    );
    return {sessionId, ...offered(known(sessionId).options)};
  })
  .onRequest(methods.agent.session.resume, ({params}) =>
    offered(reopen(params.sessionId).options),
  )
  .onRequest(methods.agent.session.load, async ({params, client}) => {
    const {sessionId} = params;
    const {asked, options} = reopen(sessionId);
    for (const text of asked) {
      for (const sessionUpdate of [
        'user_message_chunk',
        'agent_message_chunk',
      ] as const) {
        await client.notify(methods.client.session.update, {
          sessionId,
          update: {sessionUpdate, content: {type: 'text', text}},
        });
      }
    }
    return offered(options);
  })
  .onRequest(methods.agent.session.close, ({params}) => {
    sessions.delete(params.sessionId);
    return {};
  })
  .onRequest(methods.agent.session.delete, () => ({}))
  .onRequest(methods.agent.session.setMode, ({params}) => {
    known(params.sessionId).options.mode = params.modeId;
    save(params.sessionId);
    return {};
  })
  .onRequest(methods.agent.session.setConfigOption, ({params}) => {
    const {options} = known(params.sessionId);
    options[params.configId] = String(params.value);
    const levels = LEVELS[options.model] ?? [];
    if (!levels.some(level => level.value === options.effort)) {
      options.effort = levels[0]?.value ?? '';
    }
    save(params.sessionId);
    return {configOptions: configOptions(options)};
  })
  .onNotification(methods.agent.session.cancel, ({params}) =>
    stops.get(params.sessionId)?.abort(),
  )
  .onRequest(methods.agent.session.prompt, async ({params, client}) => {
    const {sessionId, prompt} = params;
    const text = prompt
      .map(block => (block.type === 'text' ? block.text : ''))
      .join('\n');
    const session = known(sessionId);
    session.asked.push(text);
    save(sessionId);
    const stop = new AbortController();
    stops.set(sessionId, stop);
    const turn = new Turn(client, sessionId, stop.signal);
    try {
      if (session.asked.length === 1) {
        await turn.tell({
          sessionUpdate: 'session_info_update',
          title: `Scripted: ${text.split('\n')[0]?.slice(0, 40)}`,
        });
      }
      return {stopReason: await turn.play(text, prompt)};
    } catch (error) {
      if (stop.signal.aborted) {
        return {stopReason: 'cancelled'};
      }
      throw error;
    }
  });

app.connect(ndJsonStream(Writable.toWeb(process.stdout), stdin));
