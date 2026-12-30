import {setMaxListeners} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import {join} from 'node:path';
import {type InitializeResponse, methods} from '@agentclientprotocol/sdk';
import {
  type AgentConfig,
  type AgentInfo,
  type AgentInput,
  type AgentOption,
  type AgentSignIn,
  optionFor,
  parseAgentKey,
  type RegistryAgent,
} from '../shared/acp-agents.ts';
import {t} from '../shared/i18n.ts';
import type {TerminalSnapshot, TriviumSettings} from '../shared/protocol.ts';
import {readOptions} from './acp-events.ts';
import {
  type AgentHandlers,
  agentLaunch,
  type AgentLink,
  needsSignIn,
  startAgent,
  within,
} from './acp-process.ts';
import type {AcpRegistry} from './acp-registry.ts';
import type {SettingsStore} from './settings.ts';
import {terminalEnv, type TerminalManager} from './terminals.ts';
import {newerThan} from './updater.ts';

/** How often the registry is asked for newer versions while an agent from it is installed. */
const DAY_MS = 24 * 60 * 60_000;
/** How long an agent may take to say what it offers, and the user to sign in. */
const CHECK_MS = 60_000;
const SIGN_IN_MS = 10 * 60_000;

/** For an agent that is only looked at: it has no session to report on or ask about. */
const LOOKING: AgentHandlers = {
  update: () => {},
  permission: () => Promise.resolve({outcome: {outcome: 'cancelled'}}),
};

const signInWays = (info: InitializeResponse): AgentSignIn[] =>
  (info.authMethods ?? []).map(method => ({
    id: method.id,
    name: method.name,
    ...('type' in method
      ? {terminal: {args: method.args ?? [], env: method.env ?? {}}}
      : {}),
  }));

/** What an agent offers, from the agent itself when it can say so without a session, else from one opened and left again. */
async function offered(link: AgentLink, cwd: string): Promise<AgentOption[]> {
  const {session} = methods.agent;
  const can = link.info.agentCapabilities?.sessionCapabilities;
  if (can?.options) {
    return readOptions(await link.agent.request(session.options, {cwd}));
  }
  const opened = await link.agent.request(session.new, {cwd, mcpServers: []});
  const {sessionId} = opened;
  if (can?.close) {
    await link.agent.request(session.close, {sessionId}).catch(() => {});
  }
  if (can?.delete) {
    await link.agent.request(session.delete, {sessionId}).catch(() => {});
  }
  return readOptions(opened);
}

/** An option with this value, if that is one of its choices. */
const withValue = (
  option: AgentOption,
  value: string | undefined,
): AgentOption =>
  value !== undefined && option.choices.some(choice => choice.value === value)
    ? {...option, value}
    : option;

/** The agents other than pi that the user added: installing, checking and signing in to them, and what each offers. */
export class AcpAgents {
  private readonly options: {
    settings: SettingsStore;
    registry: AcpRegistry;
    terminals: Pick<TerminalManager, 'run' | 'kill'>;
    /** Trivium's version, which agents are told. */
    version: string;
    emit: (agents: AgentInfo[]) => void;
    environment?: () => Promise<Record<string, string>>;
  };
  /** Agents being installed for the first time, or that failed to; settings have them once they are. */
  private readonly installing = new Map<string, AgentConfig>();
  /** The downloads under way, each with what stops it and cleans up after it. */
  private readonly downloads = new Map<string, () => Promise<unknown>>();
  /** The latest check of each agent that is being checked. */
  private readonly checks = new Map<string, symbol>();
  private readonly quit = new AbortController();
  private timer?: NodeJS.Timeout;

  constructor(options: AcpAgents['options']) {
    this.options = options;
    // Every agent that runs listens to it.
    setMaxListeners(0, this.quit.signal);
  }

  private saved(): AgentConfig[] {
    return this.options.settings.get().agents;
  }

  /** An agent as it is set up, or undefined once it is removed. */
  get(id: string): AgentConfig | undefined {
    return this.saved().find(agent => agent.id === id);
  }

  private known(id: string): AgentConfig {
    const agent = this.get(id) ?? this.installing.get(id);
    if (!agent) {
      throw new Error(t('That agent is no longer in Settings.'));
    }
    return agent;
  }

  list(): AgentInfo[] {
    const {registry} = this.options;
    const entries = registry.entries();
    return [...this.saved(), ...this.installing.values()].map(agent => {
      const newest = entries.find(entry => entry.id === agent.id)?.version;
      return {
        ...agent,
        state: this.downloads.has(agent.id)
          ? 'installing'
          : this.checks.has(agent.id)
            ? 'checking'
            : (agent.state ?? 'failed'),
        update:
          agent.version && newest && newerThan(newest, agent.version)
            ? newest
            : undefined,
        logo: agent.version ? registry.logo(agent.id) : undefined,
      };
    });
  }

  private emit(): void {
    this.options.emit(this.list());
  }

  private async store(
    agents: AgentConfig[],
    others: Partial<TriviumSettings> = {},
  ): Promise<void> {
    const saving = this.options.settings.update({...others, agents});
    this.emit();
    await saving;
  }

  /** Puts an agent in the place it has, or last when it is new. */
  private async put(agent: AgentConfig): Promise<void> {
    if (this.installing.has(agent.id)) {
      this.installing.set(agent.id, agent);
      this.emit();
      return;
    }
    const agents = this.saved();
    const known = agents.some(other => other.id === agent.id);
    await this.store(
      known
        ? agents.map(other => (other.id === agent.id ? agent : other))
        : [...agents, agent],
    );
  }

  /** Changes an agent, unless it was removed or nothing about it is different. */
  private async change(id: string, patch: Partial<AgentConfig>): Promise<void> {
    const agent = this.get(id);
    if (
      agent &&
      JSON.stringify({...agent, ...patch}) !== JSON.stringify(agent)
    ) {
      await this.put({...agent, ...patch});
    }
  }

  /** Tidies up after the last run, then looks for newer versions now and every day. */
  start(): void {
    for (const agent of this.saved()) {
      if (agent.version) {
        // Versions an update replaced, which sessions may still have been running on.
        void this.options.registry
          .remove(agent.id, agent.version)
          .catch(() => {});
      }
      if (!agent.state) {
        void this.check(agent.id);
      }
    }
    const look = () => {
      if (this.saved().some(agent => agent.version)) {
        void this.options.registry
          .list(DAY_MS)
          .then(() => this.emit())
          .catch(() => {});
      }
    };
    look();
    this.timer = setInterval(look, DAY_MS);
    this.timer.unref();
  }

  async registryAgents(): Promise<RegistryAgent[]> {
    const {registry} = this.options;
    const entries = await registry.list();
    this.emit();
    return entries.map(({id, name, description}) => ({
      id,
      name,
      description,
      logo: registry.logo(id),
    }));
  }

  /**
   * Downloads an agent from the registry and adds it, or puts its newer version in place. A first download that fails
   * stays in the list with the reason; an update that fails leaves the version there is and rejects.
   */
  async install(id: string): Promise<void> {
    const entries = await this.options.registry.list();
    const entry = entries.find(other => other.id === id);
    if (!entry) {
      throw new Error(t("The ACP Registry doesn't have that agent any more."));
    }
    if (this.downloads.has(id)) {
      return;
    }
    const current = this.get(id);
    const {name, description, version} = entry;
    const added: AgentConfig = {
      env: {},
      defaults: {},
      signIn: [],
      options: [],
      images: false,
      command: '',
      args: [],
      ...current,
      id,
      name,
      description,
      version,
      // A new version's models may think at other levels.
      levels: {},
      state: undefined,
      error: undefined,
    };
    const stop = new AbortController();
    const download = this.options.registry.install(entry, stop.signal);
    this.downloads.set(id, () => {
      stop.abort();
      return download.catch(() => {});
    });
    if (!current) {
      this.installing.set(id, added);
    }
    this.emit();
    try {
      const started = await download;
      stop.signal.throwIfAborted();
      this.downloads.delete(id);
      // It may have been edited meanwhile.
      const {env, defaults} = this.known(id);
      this.installing.delete(id);
      await this.put({
        ...added,
        ...started,
        registryEnv: entry.distribution.env,
        env,
        defaults,
      });
    } catch (error) {
      if (stop.signal.aborted) {
        return;
      }
      this.downloads.delete(id);
      if (current) {
        this.emit();
        throw error;
      }
      this.installing.set(id, {
        ...added,
        state: 'failed',
        error: error instanceof Error ? error.message : String(error),
      });
      this.emit();
      return;
    }
    void this.check(id);
  }

  /** An id for an agent added by its command. It comes from the name, so that adding it again goes on with its sessions. */
  private newId(name: string): string {
    const slug = name
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '');
    // The registry's ids have no dot, so the two never clash.
    const id = `custom.${slug || 'agent'}`;
    let free = id;
    for (let count = 2; this.get(free); count++) {
      free = `${id}-${count}`;
    }
    return free;
  }

  /** Adds an agent by its command, or changes the one with this id. One from the registry keeps its name and command. */
  async save(input: AgentInput, id?: string): Promise<void> {
    const {agent, starts} = await this.keep(input, id);
    if (starts) {
      void this.check(agent.id);
    }
  }

  /**
   * Adds an agent by its command, or changes the one added so under that name, and resolves once it was checked. Of a
   * changed one, what the user set for it stays, such as a key among its variables.
   */
  async add({
    name,
    command,
    env,
  }: Omit<AgentInput, 'defaults'>): Promise<AgentInfo> {
    const wanted = name.trim().toLowerCase();
    const known = this.saved().find(
      other => !other.version && other.name.toLowerCase() === wanted,
    );
    const {agent} = await this.keep(
      {
        name,
        command,
        env: {...known?.env, ...env},
        defaults: known?.defaults ?? {},
      },
      known?.id,
    );
    await this.check(agent.id);
    const checked = this.list().find(other => other.id === agent.id);
    if (!checked) {
      throw new Error(t('That agent is no longer in Settings.'));
    }
    return checked;
  }

  /** Saves an agent as `save` does, and says whether it is to be checked, as it starts another way than before. */
  private async keep(
    input: AgentInput,
    id?: string,
  ): Promise<{agent: AgentConfig; starts: boolean}> {
    const current = id === undefined ? undefined : this.known(id);
    const [command = '', ...args] = current?.version
      ? [current.command, ...current.args]
      : input.command;
    const name = current?.version ? current.name : input.name.trim();
    if (!name) {
      throw new Error(t('Give the agent a name.'));
    }
    if (!command) {
      throw new Error(t('Enter the command that starts the agent.'));
    }
    const isTaken = this.saved().some(
      other =>
        other.id !== id && other.name.toLowerCase() === name.toLowerCase(),
    );
    if (isTaken && name !== current?.name) {
      throw new Error(
        t('An agent called “{name}” exists already. Choose another name.', {
          name,
        }),
      );
    }
    const agent: AgentConfig = {
      signIn: [],
      options: [],
      levels: {},
      images: false,
      ...current,
      id: current?.id ?? this.newId(name),
      name,
      command,
      args,
      env: input.env,
      defaults: input.defaults,
      ...(input.tasks === undefined ? {} : {tasks: input.tasks}),
    };
    const start = ({command, args, env}: AgentConfig) =>
      JSON.stringify([command, args, env]);
    await this.put(agent);
    return {
      agent,
      starts:
        this.get(agent.id) !== undefined &&
        (!current || start(current) !== start(agent)),
    };
  }

  async remove(id: string): Promise<void> {
    const {version} = this.known(id);
    const stopped = this.downloads.get(id)?.();
    this.downloads.delete(id);
    this.installing.delete(id);
    this.checks.delete(id);
    this.options.terminals.kill(id);
    const {apps} = this.options.settings.get();
    const {code} = apps;
    await this.store(
      this.saved().filter(agent => agent.id !== id),
      // New sessions that were to start on it go back to pi.
      parseAgentKey(code.model)?.agent === id
        ? {
            apps: {
              ...apps,
              code: {...code, model: undefined, thinkingLevel: undefined},
            },
          }
        : {},
    );
    await stopped;
    if (version) {
      // On Windows a program that still runs can't be deleted; installing it again replaces it.
      await this.options.registry.remove(id).catch(() => {});
    }
  }

  /** Starts an agent in `cwd`, for a session or to look at it. */
  async connect(
    agent: AgentConfig,
    cwd: string,
    handlers = LOOKING,
  ): Promise<AgentLink> {
    return startAgent(
      await agentLaunch(agent, undefined, this.options.environment),
      cwd,
      {version: this.options.version, handlers, quit: this.quit.signal},
    );
  }

  /** Starts an agent to see that it runs, whether it is signed in and what it offers, and keeps what it finds. */
  async check(id: string): Promise<void> {
    const agent = this.known(id);
    // A download that failed, or one whose files are gone, has nothing to start.
    if (
      this.installing.has(id) ||
      (agent.version &&
        /[\\/]/.test(agent.command) &&
        !existsSync(agent.command))
    ) {
      await this.install(id);
      return;
    }
    const check = Symbol(id);
    this.checks.set(id, check);
    this.emit();
    const found = await this.look(agent);
    // A later check, or removing the agent, makes this one's answer moot.
    if (this.checks.get(id) !== check) {
      return;
    }
    this.checks.delete(id);
    await this.change(id, found);
    this.emit();
  }

  private async look(agent: AgentConfig): Promise<Partial<AgentConfig>> {
    const cwd = await mkdtemp(join(tmpdir(), 'trivium-agent-'));
    let link: AgentLink | undefined;
    let says: Partial<AgentConfig> = {};
    try {
      link = await this.connect(agent, cwd);
      const {agentCapabilities: can} = link.info;
      const signIn = signInWays(link.info);
      says = {signIn, images: Boolean(can?.promptCapabilities?.image)};
      const looking = async (
        link: AgentLink,
      ): Promise<Partial<AgentConfig>> => {
        if (signIn.length && can?.auth?.status) {
          const {state} = await link.agent.request(
            methods.agent.auth.status,
            {},
          );
          if (state === 'unauthenticated') {
            return {state: 'needs-auth'};
          }
        }
        return {state: 'ready', options: await offered(link, cwd)};
      };
      return {
        ...says,
        error: undefined,
        ...(await within(
          looking(link),
          CHECK_MS,
          t("It started, but didn't say what it offers."),
        )),
      };
    } catch (error) {
      if (needsSignIn(error) && says.signIn?.length) {
        return {...says, state: 'needs-auth', error: undefined};
      }
      const reason = link ? await link.explain(error) : error;
      return {
        ...says,
        state: 'failed',
        error: reason instanceof Error ? reason.message : String(reason),
      };
    } finally {
      link?.stop();
      await rm(cwd, {recursive: true, force: true, maxRetries: 5}).catch(
        () => {},
      );
    }
  }

  /** Keeps what a session learned: its agent works, or needs the user to sign in. */
  async report(id: string, state: 'ready' | 'needs-auth'): Promise<void> {
    if (state === 'ready' || this.get(id)?.signIn.length) {
      await this.change(id, {state, error: undefined});
    }
  }

  /**
   * Keeps what a session's agent offers now, for the model menu of the next one. `fresh` says that nothing was chosen in
   * the session yet, so its values are the agent's own.
   */
  async learn(
    id: string,
    options: AgentOption[],
    fresh: boolean,
  ): Promise<void> {
    const agent = this.get(id);
    if (!agent) {
      return;
    }
    const usual = (option: AgentOption) =>
      fresh
        ? option
        : withValue(
            option,
            agent.options.find(other => other.id === option.id)?.value,
          );
    // One that is gone may only be missing for the model this session uses.
    const gone = agent.options.filter(
      option => !fresh && !options.some(other => other.id === option.id),
    );
    const model = optionFor(options, 'model')?.value;
    const thinking = optionFor(options, 'thought_level');
    const known =
      !fresh && model !== undefined && Object.hasOwn(agent.levels, model)
        ? agent.levels[model]?.value
        : undefined;
    await this.change(id, {
      options: [...options.map(usual), ...gone],
      levels: {
        ...agent.levels,
        ...(model === undefined
          ? {}
          : {[model]: thinking ? withValue(usual(thinking), known) : null}),
      },
    });
  }

  /** Has an agent sign in, usually in the browser, and checks it once that is done. */
  async signIn(id: string, method: string): Promise<void> {
    const link = await this.connect(this.known(id), homedir());
    try {
      await within(
        link.agent.request(methods.agent.authenticate, {methodId: method}),
        SIGN_IN_MS,
        t('Signing in took too long. Try again.'),
      );
    } catch (error) {
      throw await link.explain(error);
    } finally {
      link.stop();
    }
    void this.check(id);
  }

  /** Runs an agent's own sign-in in the terminal named by its id, and checks the agent once that ends. */
  async terminal(
    id: string,
    method: string,
    cols: number,
    rows: number,
  ): Promise<TerminalSnapshot> {
    const agent = this.known(id);
    const way = agent.signIn.find(other => other.id === method)?.terminal;
    if (!way) {
      throw new Error(
        t("{agent} doesn't sign in through a terminal.", {agent: agent.name}),
      );
    }
    const launch = await agentLaunch(agent, way, this.options.environment);
    return this.options.terminals.run(
      id,
      {
        file: launch.file,
        args: launch.verbatim ? launch.args.join(' ') : launch.args,
        env: terminalEnv(launch.env),
        name: agent.name,
      },
      homedir(),
      cols,
      rows,
      () => void this.check(id),
    );
  }

  /** Ends every agent that runs, as Trivium quits. */
  dispose(): void {
    clearInterval(this.timer);
    for (const stop of this.downloads.values()) {
      void stop();
    }
    this.quit.abort();
  }
}
