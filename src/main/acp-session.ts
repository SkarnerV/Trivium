import {existsSync, readFileSync, statSync} from 'node:fs';
import {
  type ContentBlock,
  methods,
  type NewSessionRequest,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionConfigOption,
  type SessionModeState,
  type SessionNotification,
  type StopReason,
} from '@agentclientprotocol/sdk';
import type {ImageContent, UserMessage} from '@earendil-works/pi-ai';
import type {AgentMessage} from '@earendil-works/pi-agent-core';
import type {
  AgentSessionEvent,
  SessionEntry,
  SessionManager,
} from '@earendil-works/pi-coding-agent';
import {
  type AgentConfig,
  agentModelKey,
  type AgentOption,
  BUILT_IN_AGENT,
  optionFor,
  type SessionAgent,
  SESSION_MODES,
} from '../shared/acp-agents.ts';
import {t} from '../shared/i18n.ts';
import type {
  ContextInfo,
  Handover,
  SendOutcome,
  SlashCommand,
} from '../shared/protocol.ts';
import type {AcpAgents} from './acp-agents.ts';
import {
  type AgentCall,
  permissionAnswers,
  permissionQuestion,
  readOptions,
} from './acp-events.ts';
import {type AgentLink, needsSignIn, within} from './acp-process.ts';
import {AcpReply} from './acp-reply.ts';
import {cleanTitle} from './assist.ts';
import {
  type AgentRecord,
  beforeSwitch,
  recordFor,
  wasSwitched,
} from './handover.ts';
import {
  branchMessages,
  HANDOVER,
  handoverMessage,
  messageFiles,
} from './transcript.ts';

/** How long an agent may take to open a session, such as one it has to read a long history for. */
const OPEN_MS = 60_000;
/** How long an agent has to end its turn once it is told to stop, before it is ended itself. */
const STOP_MS = 5000;
/** The largest file looked through to tell which of its lines an edit changed. */
const MAX_FILE = 2 * 1024 * 1024;
/** The entry of the session file that says what the agent calls this session, and what it has chosen. */
const ENTRY = 'trivium.agent';

interface Saved {
  /** The agent's id. Entries from before a session could change agents have none. */
  agent?: string;
  /** The agent's name, for when it is no longer in Settings. */
  name: string;
  /** The agent's own id for the session, once it has one. */
  session?: string;
  /** The session of Trivium's that is, as a fork copies this entry but can't share the agent's memory. */
  of?: string;
  /** The entry of the last message the agent was given. It knows all up to there, and what it wrote itself. */
  seen?: string;
  /** The values of the agent's options, by their ids. */
  values: Record<string, string>;
}

const isSaved = (data: unknown): data is Saved =>
  typeof data === 'object' &&
  data !== null &&
  'name' in data &&
  typeof data.name === 'string' &&
  'values' in data &&
  typeof data.values === 'object';

/** What the session needs of the host. */
export interface AcpSessionHost {
  agents: Pick<AcpAgents, 'get' | 'connect' | 'learn' | 'report'>;
  /** What the thread calls an agent, by its id; pi without one. */
  nameOf?: (agent: string | undefined) => string;
  /** Writes the whole conversation where an agent that is given only part of it can read the rest, and says where. */
  keepRecord?: () => Promise<string>;
  /** Has the user pick an answer; undefined when they close the question, or once the signal aborts. */
  ask: (
    question: string,
    answers: string[],
    signal: AbortSignal,
  ) => Promise<string | undefined>;
  /** What Trivium's own rules say to a tool call the agent asks leave for. Unset, or "ask", leaves it to the user. */
  rule?: (call: AgentCall) => 'allow' | 'ask' | 'deny';
  /** Called before each run, which waits for it. */
  beforeRun: () => Promise<void>;
  /** The window shows the agent's options or commands, and they changed. */
  changed: () => void;
  /** The context got fuller, or emptier. */
  counted: () => void;
  /** Something broke that no run can show, such as saving the session. */
  failed: (error: unknown) => void;
}

/** One message to the agent, and the run it starts. */
interface Turn {
  stop: AbortController;
  /** The entry of the message. */
  entry?: string;
  /** Set once the agent has the message: what it says before that is not its answer. */
  reply?: AcpReply;
  /** The agent that has the message, and what ends it when it doesn't stop. */
  link?: AgentLink;
  overdue?: NodeJS.Timeout;
  done: Promise<void>;
}

/** What a file holds now, unless it is too large to look through. */
function fileText(path: string): string | undefined {
  try {
    return statSync(path).size > MAX_FILE
      ? undefined
      : readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * The options a session has with these values, as far as its agent has said by now. Its thinking levels are those of
 * the model, where they are known.
 */
function expectedOptions(
  {options, levels}: Pick<AgentConfig, 'options' | 'levels'>,
  values: Record<string, string>,
): AgentOption[] {
  const model = optionFor(options, 'model');
  const chosen = model && (values[model.id] ?? model.value);
  const own =
    chosen !== undefined && Object.hasOwn(levels, chosen)
      ? levels[chosen]
      : undefined;
  const thinking =
    own === undefined ? optionFor(options, 'thought_level') : own;
  return [
    ...options.filter(option => option.category !== 'thought_level'),
    ...(thinking ? [thinking] : []),
  ].map(option => {
    const value = values[option.id];
    return option.choices.some(choice => choice.value === value)
      ? {...option, value}
      : option;
  });
}

/** A message as ACP sends it: its text first, so that a command stays in front, then its files, each under its name. */
function promptBlocks(
  content: UserMessage['content'],
  takesImages: boolean,
): ContentBlock[] {
  const {prompt, files} = messageFiles(content);
  const named = new Set(files.map(file => file.image));
  const loose = (typeof content === 'string' ? [] : content).filter(
    part => part.type === 'image' && !named.has(part),
  );
  const text = (text: string): ContentBlock[] =>
    text.trim() ? [{type: 'text', text}] : [];
  const picture = (image: {data: string; mimeType: string}): ContentBlock[] =>
    takesImages
      ? [{type: 'image', data: image.data, mimeType: image.mimeType}]
      : text('[An image was left out: this agent does not take images.]');
  return [
    ...text(prompt),
    ...files.flatMap(file => [
      ...text(
        `<file name="${file.label}">${file.text === undefined ? (file.note ?? '') : `\n${file.text}\n`}</file>`,
      ),
      ...(file.image ? picture(file.image) : []),
    ]),
    ...loose.flatMap(part => (part.type === 'image' ? picture(part) : [])),
  ];
}

/** Why a turn ended before it was done, or undefined when it was. */
function endedEarly(reason: StopReason): string | undefined {
  switch (reason) {
    case 'max_tokens':
      return t('It stopped at its limit of tokens for one reply.');
    case 'max_turn_requests':
      return t('It stopped at its limit of steps for one message.');
    case 'refusal':
      return t('It refused to answer this message.');
    default:
      return undefined;
  }
}

/** Waits for this, but not once the user has stopped the run. */
export function unlessStopped<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      const stop = () => reject(new Error('stopped'));
      if (signal.aborted) {
        stop();
      } else {
        signal.addEventListener('abort', stop, {once: true});
      }
    }),
  ]);
}

/**
 * A session on an agent other than pi. The agent keeps its own memory of the conversation; this keeps the transcript
 * the thread shows, in a session file like pi's. The agent runs from the first message, or from the start of a new
 * session, until the session is unloaded.
 */
export class AcpSession {
  readonly sessionManager: SessionManager;
  /** The agent's own commands. */
  commands: SlashCommand[] = [];
  context: ContextInfo | undefined;
  private readonly agentId: string;
  private readonly host: AcpSessionHost;
  private listener: ((event: AgentSessionEvent) => void) | undefined;
  private options: AgentOption[];
  /** What the agent's options are to be, and what they are while it runs. */
  private values: Record<string, string>;
  /** The options as the agent last listed them. */
  private offered: {
    configOptions?: SessionConfigOption[] | null;
    modes?: SessionModeState | null;
  } = {};
  /** The agent's own id for this session. */
  private remoteId: string | undefined;
  /** The entry of the last message it was given in that session. */
  private seen: string | undefined;
  /** What it is to be told with the next message, as last worked out, and for what. */
  private telling: {key: string; record?: AgentRecord} = {key: ''};
  /** What the agent was called when it was last here, for once the user has removed it. */
  private lastName: string;
  private saved = '';
  private opening: Promise<AgentLink> | undefined;
  /** The agent, while it runs with this session open. */
  private link: AgentLink | undefined;
  private turn: Turn | undefined;
  /** The run going on, or the last one since the session was opened. */
  private latest: Turn | undefined;
  /** The title the agent gave it, which the agent may change. */
  private title: string | undefined;
  /** The last change of the agent's options. The next one waits for it, so the one asked for last stands. */
  private changing: Promise<void> = Promise.resolve();
  private closed = false;

  /** `chosen` is the model a new session starts with, and its thinking level, both by the agent's names for them. */
  constructor(
    host: AcpSessionHost,
    agentId: string,
    manager: SessionManager,
    chosen?: {model: string; thinkingLevel?: string},
  ) {
    this.host = host;
    this.agentId = agentId;
    this.sessionManager = manager;
    const switched = wasSwitched(manager);
    const mine = (entries: SessionEntry[]) =>
      entries.flatMap(entry =>
        entry.type === 'custom' &&
        entry.customType === ENTRY &&
        isSaved(entry.data) &&
        (entry.data.agent === undefined
          ? !switched || entry.data.name === this.config?.name
          : entry.data.agent === agentId)
          ? [{id: entry.id, data: entry.data}]
          : [],
      );
    const branch = manager.getBranch();
    const latest = mine(branch).at(-1);
    const saved = latest?.data;
    this.lastName = this.config?.name ?? saved?.name ?? agentId;
    // Where the conversation went back to before the agent's last message, its memory has what is no longer said here.
    if (
      saved &&
      latest?.id === mine(manager.getEntries()).at(-1)?.id &&
      (saved.of ?? this.sessionId) === this.sessionId
    ) {
      this.remoteId = saved.session;
      this.seen = saved.agent === undefined ? beforeSwitch(branch) : saved.seen;
    }
    this.values = saved?.values ?? {...this.config?.defaults};
    if (chosen) {
      this.expect('model', chosen.model);
      this.expect('thought_level', chosen.thinkingLevel);
    }
    this.options = this.expected();
  }

  private get config(): AgentConfig | undefined {
    return this.host.agents.get(this.agentId);
  }

  private get name(): string {
    return this.config?.name ?? this.lastName;
  }

  /** The agent and the options it has here, as the window shows them. */
  get agentInfo(): SessionAgent {
    return {id: this.agentId, name: this.name, options: this.options};
  }

  /** The model's key, as the model menu has it. */
  get modelKey(): string {
    return agentModelKey(
      this.agentId,
      optionFor(this.options, 'model')?.value ?? '',
    );
  }

  get thinkingLevel(): string {
    return optionFor(this.options, 'thought_level')?.value ?? 'off';
  }

  get sessionId(): string {
    return this.sessionManager.getSessionId();
  }

  get sessionName(): string | undefined {
    return this.sessionManager.getSessionName();
  }

  setSessionName(name: string): void {
    this.sessionManager.appendSessionInfo(name);
    this.emit({type: 'session_info_changed', name});
  }

  get isStreaming(): boolean {
    return this.turn !== undefined;
  }

  /** The files that the run going on, or the last one, says it changed. */
  edited(): string[] {
    return this.latest?.reply?.edited() ?? [];
  }

  subscribe(listener: (event: AgentSessionEvent) => void): () => void {
    this.listener = listener;
    return () => {
      this.listener = undefined;
    };
  }

  private emit(event: AgentSessionEvent): void {
    this.listener?.(event);
  }

  private expected(): AgentOption[] {
    const {config} = this;
    return config ? expectedOptions(config, this.values) : [];
  }

  private expect(
    category: 'model' | 'thought_level',
    value: string | undefined,
  ): void {
    const option = optionFor(this.expected(), category);
    if (option && value !== undefined) {
      this.values = {...this.values, [option.id]: value};
    }
  }

  /** Writes down what is needed to go on with the session later, when that changed. */
  private save(): void {
    this.lastName = this.name;
    const data: Saved = {
      agent: this.agentId,
      name: this.name,
      session: this.remoteId,
      of: this.sessionId,
      seen: this.seen,
      values: this.values,
    };
    const text = JSON.stringify(data);
    if (text !== this.saved && !this.closed) {
      this.saved = text;
      this.sessionManager.appendCustomEntry(ENTRY, data);
    }
  }

  /** Starts the agent, so that it is ready for the first message. One that can't start says so when that is sent. */
  prepare(): void {
    void this.open().catch(() => {});
  }

  /** Resolves once the agent runs with this session open and has the options chosen here, as far as it offers them. */
  async ready(): Promise<void> {
    await this.open();
  }

  /** The agent with this session open, started if it isn't running. */
  private open(): Promise<AgentLink> {
    return (this.opening ??= this.start().catch((error: unknown) => {
      this.opening = undefined;
      throw error;
    }));
  }

  private async start(): Promise<AgentLink> {
    const {config} = this;
    if (!config) {
      throw this.removed();
    }
    const cwd = this.sessionManager.getCwd();
    if (!existsSync(cwd)) {
      throw new Error(t('{file} is gone.', {file: cwd}));
    }
    const link = await this.host.agents.connect(config, cwd, {
      update: notification => this.update(notification),
      permission: (request, signal) => this.permit(request, signal),
    });
    if (this.closed) {
      link.stop();
      throw new Error(t('This session is not open.'));
    }
    try {
      await within(
        this.enter(link, cwd),
        OPEN_MS,
        t('{agent} took too long to open the session.', {agent: this.name}),
      );
      link.signal.throwIfAborted();
    } catch (error) {
      const reason = await this.failure(link, error);
      link.stop();
      throw reason;
    }
    this.link = link;
    link.signal.addEventListener(
      'abort',
      () => {
        if (this.link === link) {
          this.link = undefined;
          this.opening = undefined;
        }
      },
      {once: true},
    );
    this.take();
    this.tell(agents => agents.report(this.agentId, 'ready'));
    return link;
  }

  /** Goes on with the session where the agent left it, or starts one that it knows nothing of. */
  private async enter(link: AgentLink, cwd: string): Promise<void> {
    const {session} = methods.agent;
    const can = link.info.agentCapabilities;
    const setup: NewSessionRequest = {cwd, mcpServers: []};
    this.offered = {};
    let opened: AcpSession['offered'] | undefined;
    if (this.remoteId !== undefined) {
      const known = {...setup, sessionId: this.remoteId};
      try {
        opened = can?.sessionCapabilities?.resume
          ? await link.agent.request(session.resume, known)
          : can?.loadSession
            ? await link.agent.request(session.load, known)
            : undefined;
      } catch (error) {
        if (needsSignIn(error) || link.signal.aborted) {
          throw error;
        }
        // It has no such session any more, such as after its history was cleared.
      }
    }
    const fresh = opened === undefined;
    if (!opened) {
      if (this.remoteId !== undefined) {
        // What it was given is gone with its memory.
        this.seen = undefined;
      }
      this.remoteId = undefined;
      const started = await link.agent.request(session.new, setup);
      this.remoteId = started.sessionId;
      opened = started;
    }
    // An agent may have told of its options already, rather than in its answer.
    this.offered = {
      configOptions: opened.configOptions ?? this.offered.configOptions,
      modes: opened.modes ?? this.offered.modes,
    };
    const learn = (own: boolean) => {
      const options = readOptions(this.offered);
      this.tell(agents => agents.learn(this.agentId, options, own));
    };
    learn(fresh);
    if (await this.adopt(link)) {
      learn(false);
    }
  }

  /** Has Settings keep what the session learned about its agent, which nothing here waits for. */
  private tell(
    keep: (agents: AcpSessionHost['agents']) => Promise<void>,
  ): void {
    keep(this.host.agents).catch(this.host.failed);
  }

  /** What the conversation has, up to one of its entries, that the agent wasn't given or didn't write. */
  private unseen(until?: string): AgentMessage[] {
    const branch = this.sessionManager.getBranch(until);
    const from = branch.findIndex(entry => entry.id === this.seen) + 1;
    return branchMessages(
      branch.slice(from, until === undefined ? undefined : -1),
    );
  }

  /** The record of that for the agent; undefined when it knows everything. */
  private record(until?: string): AgentRecord | undefined {
    const {name, options} = this;
    const chosen = (category: 'model' | 'thought_level') => {
      const option = optionFor(options, category);
      return option?.choices.find(({value}) => value === option.value)?.name;
    };
    return recordFor(
      this.unseen(until),
      {
        id: this.agentId,
        name,
        model: chosen('model'),
        level: chosen('thought_level'),
        remembers: this.remoteId !== undefined && this.seen !== undefined,
        window: this.context?.window,
      },
      id => this.host.nameOf?.(id) ?? id ?? BUILT_IN_AGENT,
    );
  }

  /** What the agent will be given of the conversation with the next message, for the thread to say beforehand. */
  get handover(): Handover | undefined {
    if (this.turn) {
      return undefined;
    }
    const key = JSON.stringify([
      this.sessionManager.getLeafId(),
      this.seen,
      this.modelKey,
      this.thinkingLevel,
    ]);
    if (this.telling.key !== key) {
      this.telling = {key, record: this.record()};
    }
    return this.telling.record?.handover;
  }

  /**
   * Has the agent use the values chosen here, and says whether that changed any. The model goes first, then its
   * thinking level, as what else there is to choose can depend on them.
   */
  private async adopt(link: AgentLink): Promise<boolean> {
    const order = ['mode', 'thought_level', 'model'];
    const tried = new Set<string>();
    for (;;) {
      const next = readOptions(this.offered)
        .toSorted(
          (a, b) =>
            order.indexOf(b.category ?? '') - order.indexOf(a.category ?? ''),
        )
        .find(({id, value, choices}) => {
          const wanted = this.values[id];
          return (
            wanted !== value &&
            !tried.has(JSON.stringify([id, wanted])) &&
            choices.some(choice => choice.value === wanted)
          );
        });
      const wanted = next && this.values[next.id];
      if (!next || wanted === undefined) {
        return tried.size > 0;
      }
      tried.add(JSON.stringify([next.id, wanted]));
      await this.apply(link, next.id, wanted);
    }
  }

  private async apply(
    link: AgentLink,
    id: string,
    value: string,
  ): Promise<void> {
    const {session} = methods.agent;
    const sessionId = this.remoteId ?? '';
    if (id === SESSION_MODES) {
      await link.agent.request(session.setMode, {sessionId, modeId: value});
      const {modes} = this.offered;
      this.offered.modes = modes && {...modes, currentModeId: value};
    } else {
      const {configOptions} = await link.agent.request(
        session.setConfigOption,
        {sessionId, configId: id, value},
      );
      this.offered.configOptions = configOptions;
    }
  }

  /** Takes the options as the agent has them now. */
  private take(): void {
    this.options = readOptions(this.offered);
    this.values = Object.fromEntries(
      this.options.map(({id, value}) => [id, value]),
    );
    this.save();
    this.host.changed();
  }

  /** Changes an option of the agent's: now if it runs, else when it next starts. */
  choose(id: string, value: string): Promise<void> {
    return this.inTurn(() => this.change(id, value));
  }

  setModel(model: string, thinkingLevel: string): Promise<void> {
    const choose = async (
      category: 'model' | 'thought_level',
      value: string,
    ) => {
      const option = optionFor(this.options, category);
      if (
        option &&
        option.value !== value &&
        option.choices.some(choice => choice.value === value)
      ) {
        await this.change(option.id, value);
      }
    };
    return this.inTurn(async () => {
      await choose('model', model);
      await choose('thought_level', thinkingLevel);
    });
  }

  /** Makes a change once those asked for before it are done. */
  private inTurn(change: () => Promise<void>): Promise<void> {
    const done = this.changing.then(change);
    this.changing = done.catch(() => {});
    return done;
  }

  private async change(id: string, value: string): Promise<void> {
    const {link} = this;
    if (!link) {
      this.values = {...this.values, [id]: value};
      this.options = this.expected();
      this.save();
      this.host.changed();
      return;
    }
    try {
      await this.apply(link, id, value);
    } catch (error) {
      throw await this.failure(link, error);
    }
    this.take();
    this.tell(agents => agents.learn(this.agentId, this.options, false));
  }

  /** What went wrong with the agent, for the run it broke off or the change it refused. */
  private async failure(link: AgentLink, error: unknown): Promise<Error> {
    if (!needsSignIn(error)) {
      return link.explain(error);
    }
    this.tell(agents => agents.report(this.agentId, 'needs-auth'));
    const reason = this.config?.signIn.length
      ? new Error(
          t('Sign in to {agent} in Settings → Agent, then try again.', {
            agent: this.name,
          }),
        )
      : await link.explain(error);
    // It looks for the sign-in again when it starts again.
    link.stop();
    return reason;
  }

  private removed(): Error {
    return new Error(
      t(
        '{agent} is no longer in Trivium. Add it again in Settings → Agent to go on with this session.',
        {agent: this.name},
      ),
    );
  }

  /** Starts a run with a message. How it goes is told by its events. */
  send(
    text: string,
    {images}: {images?: ImageContent[]} = {},
  ): Promise<SendOutcome> {
    if (this.turn) {
      return Promise.reject(
        new Error(
          t('{agent} takes one message at a time. Wait for it to finish.', {
            agent: this.name,
          }),
        ),
      );
    }
    if (!this.config) {
      return Promise.reject(this.removed());
    }
    const message: UserMessage = {
      role: 'user',
      content: [{type: 'text', text}, ...(images ?? [])],
      timestamp: Date.now(),
    };
    const turn: Turn = {stop: new AbortController(), done: Promise.resolve()};
    this.turn = turn;
    this.latest = turn;
    turn.done = this.run(message, turn).catch(this.host.failed);
    return Promise.resolve('started');
  }

  private async run(message: UserMessage, turn: Turn): Promise<void> {
    this.emit({type: 'agent_start'});
    this.emit({type: 'message_start', message});
    turn.entry = this.sessionManager.appendMessage(message);
    this.emit({type: 'message_end', message});
    let cancelled = false;
    let error: string | undefined;
    try {
      const [link] = await unlessStopped(
        Promise.all([this.open(), this.host.beforeRun()]),
        turn.stop.signal,
      );
      const reason = await this.ask(link, message, turn);
      cancelled = reason === 'cancelled';
      error = endedEarly(reason);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    clearTimeout(turn.overdue);
    if (!turn.link && !this.record(turn.entry)) {
      // It never got this message, which went with the run. It isn't told of it as something it missed.
      this.saw(turn);
    }
    const aborted = cancelled || turn.stop.signal.aborted;
    this.end(turn, error, aborted);
  }

  private async ask(
    link: AgentLink,
    message: UserMessage,
    turn: Turn,
  ): Promise<StopReason> {
    const {promptCapabilities} = link.info.agentCapabilities ?? {};
    turn.stop.signal.throwIfAborted();
    turn.link = link;
    turn.reply = this.reply();
    const blocks = promptBlocks(
      message.content,
      Boolean(promptCapabilities?.image),
    );
    const record = this.record(turn.entry);
    // An agent knows its own command only where it opens the message. The record waits for the next one.
    const [first] = blocks;
    const isCommand =
      first?.type === 'text' &&
      this.commands.some(
        ({name}) => first.text.split(/\s/, 1)[0] === `/${name}`,
      );
    try {
      if (record && !isCommand) {
        const {handover} = record;
        const file =
          handover.kept < handover.total || handover.cut
            ? await this.host.keepRecord?.()
            : undefined;
        turn.stop.signal.throwIfAborted();
        this.sessionManager.appendCustomEntry(HANDOVER, {handover});
        this.emit({
          type: 'message_start',
          message: handoverMessage({handover}),
        });
        blocks.unshift({type: 'text', text: record.text(file)});
      } else if (!record) {
        this.saw(turn);
      }
      const {stopReason} = await link.agent.request(
        methods.agent.session.prompt,
        {sessionId: this.remoteId ?? '', prompt: blocks},
      );
      if (record && !isCommand) {
        // Not before: one that failed may not have the record, and gets it again.
        this.saw(turn);
      }
      return stopReason;
    } catch (error) {
      throw await this.failure(link, error);
    }
  }

  /** Notes that the agent knows the conversation up to the message of this turn. */
  private saw({entry}: Turn): void {
    this.seen = entry;
    this.save();
  }

  private reply(): AcpReply {
    return new AcpReply({
      cwd: this.sessionManager.getCwd(),
      provider: this.agentId,
      model: optionFor(this.options, 'model')?.value ?? '',
      emit: event => this.emit(event),
      save: message => {
        this.sessionManager.appendMessage(message);
      },
      read: fileText,
    });
  }

  private end(turn: Turn, error: string | undefined, aborted: boolean): void {
    if (this.closed) {
      return;
    }
    turn.reply ??= this.reply();
    try {
      if (aborted) {
        turn.reply.end('aborted');
      } else {
        turn.reply.end(error === undefined ? 'stop' : 'error', error);
      }
    } finally {
      this.turn = undefined;
      this.emit({type: 'agent_settled', aborted});
    }
  }

  /** What the agent tells while it works, and about the session at any time. */
  private update({sessionId, update}: SessionNotification): void {
    if (this.remoteId !== undefined && sessionId !== this.remoteId) {
      return;
    }
    const reply = this.turn?.reply;
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        reply?.say('text', update.content, update.messageId);
        break;
      case 'agent_thought_chunk':
        reply?.say('thinking', update.content, update.messageId);
        break;
      case 'tool_call':
      case 'tool_call_update':
        reply?.tool(update);
        break;
      case 'config_option_update':
        this.offered.configOptions = update.configOptions;
        this.retake();
        break;
      case 'current_mode_update': {
        const {modes} = this.offered;
        this.offered.modes = modes && {
          ...modes,
          currentModeId: update.currentModeId,
        };
        this.retake();
        break;
      }
      case 'available_commands_update':
        this.commands = update.availableCommands.map(
          ({name, description, input}) => ({
            name,
            description,
            argumentHint: input?.hint,
            source: 'agent',
            completes: false,
          }),
        );
        this.host.changed();
        break;
      case 'usage_update':
        this.context = {
          tokens: update.used,
          window: update.size,
          compactAt: null,
        };
        this.host.counted();
        break;
      case 'session_info_update':
        this.entitle(cleanTitle(update.title ?? ''));
        break;
      default:
      // The agent's list of steps to do, and what Trivium has not said that it can show.
    }
  }

  /** The agent changed its options by itself. While it opens the session, they wait for those chosen here. */
  private retake(): void {
    if (this.link) {
      this.take();
    }
  }

  /** The agent's own title stands until the user, or the helper model, gives the session another. */
  private entitle(title: string | undefined): void {
    const {sessionName} = this;
    const [first] = this.sessionManager
      .getBranch()
      .flatMap(entry =>
        entry.type === 'message' && entry.message.role === 'assistant'
          ? [entry.message]
          : [],
      );
    // One that took over names what it was given, not what the conversation began with.
    if (first && first.provider !== this.agentId) {
      return;
    }
    if (
      title &&
      title !== sessionName &&
      (sessionName === undefined || sessionName === this.title)
    ) {
      this.title = title;
      this.setSessionName(title);
    }
  }

  /** The agent wants the user's leave for a tool call. */
  private async permit(
    {sessionId, toolCall, options}: RequestPermissionRequest,
    signal: AbortSignal,
  ): Promise<RequestPermissionResponse> {
    const {turn} = this;
    const cancelled = {outcome: {outcome: 'cancelled'}} as const;
    if (!turn?.reply || sessionId !== this.remoteId) {
      return cancelled;
    }
    const call = turn.reply.tool(toolCall);
    const rule = this.host.rule?.(call) ?? 'ask';
    if (rule !== 'ask') {
      const kinds =
        rule === 'allow'
          ? ['allow_once', 'allow_always']
          : ['reject_once', 'reject_always'];
      const ruled = kinds.flatMap(kind =>
        options.filter(option => option.kind === kind),
      )[0]?.optionId;
      if (ruled !== undefined || rule === 'deny') {
        return ruled === undefined
          ? cancelled
          : {outcome: {outcome: 'selected', optionId: ruled}};
      }
    }
    const answers = permissionAnswers(options);
    const answer = await this.host.ask(
      permissionQuestion(this.name, call, this.sessionManager.getCwd()),
      [...answers.keys()],
      AbortSignal.any([signal, turn.stop.signal]),
    );
    if (turn.stop.signal.aborted) {
      return cancelled;
    }
    // Closing the question is a no.
    const optionId =
      answer === undefined
        ? options.find(option => option.kind === 'reject_once')?.optionId
        : answers.get(answer);
    return optionId === undefined
      ? cancelled
      : {outcome: {outcome: 'selected', optionId}};
  }

  /** Whether unloading the session would lose something: a run, or the memory of an agent that can't come back to one. */
  get busy(): boolean {
    const can = this.link?.info.agentCapabilities;
    return (
      this.turn !== undefined ||
      (this.link !== undefined &&
        this.latest !== undefined &&
        !can?.sessionCapabilities?.resume &&
        !can?.loadSession)
    );
  }

  /** A message is in its run as soon as it is sent, so there is none to give back. */
  stop(): void {}

  close(): void {}

  waitForIdle(): Promise<void> {
    return this.turn?.done ?? Promise.resolve();
  }

  /** Stops the run, and resolves once it has. */
  async abort(): Promise<void> {
    const {turn} = this;
    if (!turn) {
      return;
    }
    if (!turn.stop.signal.aborted) {
      turn.stop.abort();
      const {link} = turn;
      if (link) {
        turn.overdue = setTimeout(() => link.stop(true), STOP_MS);
        void link.agent
          .notify(methods.agent.session.cancel, {
            sessionId: this.remoteId ?? '',
          })
          .catch(() => {});
      }
    }
    await turn.done;
  }

  /** Ends the agent. What there is of a reply it was writing is kept. */
  dispose(): void {
    if (this.closed) {
      return;
    }
    this.turn?.reply?.end('aborted');
    this.closed = true;
    this.listener = undefined;
    clearTimeout(this.turn?.overdue);
    this.turn?.stop.abort();
    void this.opening?.then(
      link => link.stop(),
      () => {},
    );
  }
}
