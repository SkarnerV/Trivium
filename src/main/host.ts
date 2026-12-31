import {existsSync, mkdirSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {AgentMessage} from '@earendil-works/pi-agent-core';
import {
  getSupportedThinkingLevels,
  type ImageContent,
} from '@earendil-works/pi-ai';
import {
  type AgentSession,
  type AgentSessionEvent,
  createAgentSession,
  type CreateAgentSessionOptions,
  createEventBus,
  type EventBus,
  createBashToolDefinition,
  createCodemodeExtension,
  createMcpExtension,
  createToolSearchExtension,
  type Extension,
  hasTrustRequiringProjectResources,
  ProjectTrustStore,
  type InlineExtension,
  DefaultPackageManager,
  DefaultResourceLoader,
  getAgentDir,
  ModelRuntime,
  type SessionInfo,
  SessionManager,
  type SessionMessageEntry,
  SettingsManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import type {
  AppDetails,
  AppId,
  BranchSwitch,
  BranchTarget,
  CompletionItem,
  ContextInfo,
  ExtensionInfo,
  ExtensionSource,
  FileChange,
  Handover,
  CompareMode,
  GitAction,
  GitCommitDetail,
  GitCommitFile,
  GitBranches,
  GitCompare,
  GitCompareRefs,
  GitDiff,
  GitFile,
  GitHistory,
  GitRef,
  GitStatus,
  HostEvent,
  ModelOption,
  NewSessionInput,
  PermissionSettings,
  ProjectFile,
  ProjectTree,
  QueueInfo,
  SendOutcome,
  SendResult,
  SessionStatus,
  SessionSummary,
  SessionView,
  SkillDraft,
  SkillImport,
  SkillInfo,
  SlashCommand,
  SubagentChild,
  SubagentSession,
  TrustChoice,
  TrustRequest,
} from '../shared/protocol.ts';
import type {Run} from '../shared/protocol.ts';
import {
  AGENT_TASK_TOOL,
  BUILT_IN_AGENT,
  parseAgentKey,
} from '../shared/acp-agents.ts';
import {t, worded} from '../shared/i18n.ts';
import type {AcpAgents} from './acp-agents.ts';
import {AcpSession} from './acp-session.ts';
import {AgentTasks, agentTaskTool, taskMessage} from './agent-tasks.ts';
import {
  agentOf,
  handoverToPi,
  pickAgent,
  recordFile,
  writeRecord,
} from './handover.ts';
import {
  agentSessionsDir,
  chatsDir,
  profileFor,
  profileInfo,
  skillDir,
  triviumDir,
} from './apps.ts';
import * as skillFiles from './skills.ts';
import {
  type BackgroundEnd,
  endedMessage,
  LONG_COMMANDS_NAME,
  LONG_COMMANDS_PATH,
  withLongCommands,
} from './long-commands.ts';
import type {ServiceTracker} from './services.ts';
import {activeBuiltIns, dropClashingBuiltIns} from './builtin-packages.ts';
import {onlyReads, permissionGate} from './permission-gate.ts';
import {
  DEFAULT_PERMISSION_MODE,
  type PermissionModeId,
} from '../shared/permissions.ts';
import {bindWithChildGate, CHILD_GATE_FILE} from './session-binding.ts';
import {
  AgentCountWatch,
  agentsOf,
  BackgroundRuns,
  hasLiveAgents,
  markBackground,
} from './background-runs.ts';
import {delegationHooks} from './delegation-hooks.ts';
import {Dispatcher} from './dispatch.ts';
import {HandoffCache} from './handoffs.ts';
import {agentSteps} from '../shared/agent-counts.ts';
import {
  requestBackgroundStop,
  sessionUsage,
  stopTarget,
  subagentRpc,
  SUPERVISOR_TOOL,
} from './subagents.ts';
import {handoffRoots} from './extension-paths.ts';
import {WorkModeIndex, workModeExtension} from './work-modes.ts';
import {goalExtension, GoalIndex, pausedGoal, workflowHeld} from './goals.ts';
import {agentTool} from './agent-tool.ts';
import {launchTool, type LaunchToolHost} from './launch-tool.ts';
import {designTool} from './design-tool.ts';
import {deleteDesigns, designsDir, sessionDesigns} from './designs.ts';
import {browserTool} from './browser-tool.ts';
import type {BrowserManager} from './browser.ts';
import type {CredentialStore} from './credentials.ts';
import {writerLock, writerOf} from './writer-lock.ts';
import {isWorkMode, type WorkModeId} from '../shared/work-modes.ts';
import {
  type GoalReason,
  type GoalUpdate,
  type GoalWaiting,
  isGoalCommand,
  type SessionGoal,
} from '../shared/goals.ts';
import {packageName} from '../shared/packages.ts';
import {ChangeTracker} from './changes.ts';
import {
  commitChanges,
  discardFiles,
  draftSource,
  fetchRemotes,
  initRepo,
  addWorktree,
  listProjectFiles,
  pullBranch,
  pushBranch,
  readBranchCompare,
  readBranches,
  readCompareDiff,
  readCompareRefs,
  readFileAtCommit,
  readGitCommit,
  readGitCommitDiff,
  readGitDiff,
  readGitHistory,
  readGitStatus,
  readProjectFile,
  repoDirs,
  restoreStash,
  stageFiles,
  switchBranch,
  undoLastCommit,
  unstageFiles,
  withSessionTrailer,
} from './git.ts';
import {isInside} from './reader.ts';
import type {ExportInfo} from './export.ts';
import {createUiContext, type DialogBroker} from './dialogs.ts';
import type {SettingsStore} from './settings.ts';
import {
  type AssistRequest,
  cleanReply,
  cleanSuggestion,
  cleanTitle,
  nextStepRequest,
  rewriteRequest,
  titleRequest,
} from './assist.ts';
import {
  attachmentsOf,
  branchMessages,
  HANDOVER,
  handoverMessage,
  type MessageFile,
  messageFiles,
  RunTracker,
  splitAttachments,
  type Thumbnail,
} from './transcript.ts';

interface Live {
  /** pi's event bus for this session's extensions, which pi-subagents takes requests on. */
  events: EventBus;
  handoffs: HandoffCache;
  background: BackgroundRuns;
  agentWatch: AgentCountWatch;
  handoffSeen: Set<string>;
  path: string;
  app: AppId;
  cwd: string;
  /** pi's, or one on another agent, which has no part in extensions, subagents, goals or work modes. */
  session: AgentSession | AcpSession;
  tracker: RunTracker;
  /** The tasks its main agent gave to other agents. */
  tasks?: AgentTasks;
  changes: ChangeTracker;
  /** From agent_start to agent_settled. pi is busy from before that, which isRunning counts in. */
  running: boolean;
  /** Between compaction_start and compaction_end, whether started by /compact or automatically. */
  compacting: boolean;
  /** What the host is doing with it that unloading it would cut off, such as starting it or sending an edit. */
  holds: number;
  dispatcher: Pick<Dispatcher, 'send' | 'busy' | 'stop' | 'close'>;
  unread: boolean;
  unsubscribe: () => void;
  flushTimer?: ReturnType<typeof setTimeout>;
  sentRuns: number;
  lastActive: number;
  /** The git status last sent to the renderer, as JSON, so an unchanged one is not sent again. */
  git?: string;
  gitTimer?: ReturnType<typeof setTimeout>;
  /** Set while a recount of this session's agents is waiting to run. */
  agentTimer?: ReturnType<typeof setTimeout>;
  /** Set while what its tasks in the background are doing waits to be shown. */
  taskTimer?: ReturnType<typeof setTimeout>;
  /** When the reply being written sent its first token. */
  firstTokenAt?: number;
  /** Runs started since it loaded, so a suggestion asked for after one run is dropped once the next begins. */
  runsStarted: number;
  /** The helper model has been asked to name it, so it is asked once. */
  titleAsked?: boolean;
  /** What the helper model suggests the user send next, since the last run finished. */
  suggestion?: string;
  /** Tells the goal extension that this session's goal changed. */
  goalChanged: () => void;
}

/** A session forked before a message, and that message taken back out to edit and send. */
export interface Rewound {
  view: SessionView;
  prompt: string;
  files: MessageFile[];
}

/** An edited message that did not go out once the conversation had gone back for it. */
export interface Unsent {
  outcome: 'returned';
  status: SessionStatus;
  prompt: string;
  files: MessageFile[];
  /** Unset when the user stopped it. */
  error?: string;
}

type UserEntry = SessionMessageEntry & {
  message: Extract<AgentMessage, {role: 'user'}>;
};

const FLUSH_MS = 40;
/** Several tool calls in a row read git once. */
const GIT_MS = 300;
/** A fan-out reports each child's progress many times a second; its agents are counted at most this often. */
const AGENTS_MS = 1000;
const devFaux = fileURLToPath(
  new URL('../dev/faux-extension.ts', import.meta.url),
);

function isChat(cwd: string): boolean {
  return Boolean(cwd) && resolve(cwd) === resolve(chatsDir);
}

function shortPath(path: string): string {
  const home = homedir();
  return path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path;
}

/**
 * A readable name: the file name without extension, or the folder name for index files. A package's
 * index often sits in a build folder such as dist; the package's own name says more, without its scope.
 */
function extensionName(path: string, packageSource?: string): string {
  if (path.includes(':') && !path.includes(sep)) {
    return path.split(':').pop() ?? path;
  }
  const file = basename(path).replace(/\.(ts|js|mjs)$/, '');
  const name = file === 'index' ? basename(join(path, '..')) : file;
  if (
    packageSource &&
    /^(src|dist|lib|bundle|build|out|extensions?)$/.test(name)
  ) {
    return packageName(packageSource).split('/').pop()!;
  }
  return name;
}

/**
 * The extensions the pi CLI loads on its own: codemode, tool search and MCP. SDK sessions only get
 * them when asked. Marked built-in and replaceable like the CLI's, so pi's `extensions` setting can
 * turn them off and a third-party MCP extension can take over. Fresh per session, since each keeps
 * its own connections.
 */
function builtinExtensions(): InlineExtension[] {
  return [
    {
      name: 'codemode',
      factory: createCodemodeExtension(),
      replaceable: true,
      builtin: true,
    },
    {
      name: 'tool-search',
      factory: createToolSearchExtension(),
      replaceable: true,
      builtin: true,
    },
    {
      name: 'mcp',
      factory: createMcpExtension(),
      replaceable: true,
      builtin: true,
    },
  ];
}

/** The tools of other agents that change nothing, as acp-events.ts names them. */
const READING_TOOLS = new Set(['read', 'search', 'fetch']);

/** Commands Trivium handles itself, because pi's SDK leaves them to the terminal UI. */
const TRIVIUM_COMMANDS: SlashCommand[] = [
  {
    name: 'compact',
    description: 'Summarize the conversation so far to free up context',
    argumentHint: '[instructions]',
    source: 'trivium',
    completes: false,
  },
  {
    name: 'name',
    // Read each time, as the word for a session can change while Trivium runs.
    get description() {
      return worded('Rename this session');
    },
    argumentHint: '<title>',
    source: 'trivium',
    completes: false,
  },
  {
    name: 'goal',
    description: 'Set a goal the agent keeps working toward, or clear it',
    argumentHint: '<objective> | clear',
    source: 'trivium',
    completes: false,
  },
];

/** The description in a package's package.json, if it has one. */
async function packageDescription(
  dir: string | undefined,
): Promise<string | undefined> {
  if (!dir) {
    return undefined;
  }
  try {
    const {description} = JSON.parse(
      await readFile(join(dir, 'package.json'), 'utf8'),
    );
    return typeof description === 'string' && description.trim()
      ? description.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function registers(extension: Extension): string[] {
  return [
    ...[...extension.tools.keys()].map(name => `tool ${name}`),
    ...[...extension.commands.keys()].map(name => `/${name}`),
    ...[...extension.handlers.keys()].map(name => `on ${name}`),
  ];
}

/** The first line the user typed, without the <file> tags of attachments; their names when that is all there is. */
function titleOf(text: string | undefined): string {
  const {prompt, attachments} = splitAttachments(text ?? '');
  // A stored first message can be cut short inside a text file's tag; its name still makes a title.
  const cut = /^<file name="([^"]*)">/
    .exec(prompt.trimStart())?.[1]
    ?.split(/[\\/]/)
    .pop();
  const line =
    cut ??
    (prompt.trim().split('\n')[0] ||
      attachments?.map(file => file.name).join(', ') ||
      '');
  return line.length > 80
    ? `${line.slice(0, 79)}…`
    : line || worded('New session');
}

/**
 * Owns every live session. Sessions keep running when the user switches
 * to another session or app; the renderer only chooses which one it shows.
 */
export class SessionHost {
  private live = new Map<string, Live>();
  private onDeleting?: (path: string) => Promise<void>;
  private onDeleted?: (path: string) => void;
  private launchTool?: LaunchToolHost;
  private browser?: () => BrowserManager;
  private readonly agents?: AcpAgents;
  private readonly credentials?: CredentialStore;
  /** Sessions being loaded, so that opening one twice loads it once. */
  private loading = new Map<string, Promise<Live>>();
  private deleting = new Set<string>();
  /** Never starts over, so what a session said before it was unloaded counts as older than what it says once reopened. */
  private rev = 0;
  /**
   * Each session's mode, by session id, as saved. A session filed under Research or Write, modes Trivium no longer
   * has, keeps its entry so it stays out of the list; sessions without one are Code's.
   */
  private appIndex: Record<string, string> = {};
  private savingIndex: Promise<void> = Promise.resolve();
  private workModes: WorkModeIndex;
  private readonly goals: GoalIndex;
  /** Sessions unloaded before their first message was saved, so they can start again where they were. */
  private unsaved = new Map<
    string,
    {app: AppId; cwd: string; workMode?: WorkModeId; goal?: SessionGoal}
  >();
  private summaries: SessionSummary[] = [];
  private modelRuntime!: ModelRuntime;
  private readonly agentDir = getAgentDir();
  /** The sessions on screen, as the window last said: their runs finish read, and they are never unloaded for being idle. */
  private viewing = new Set<string>();
  /** The sessions the window has messages for that go out as soon as their run ends. */
  private queuedIn = new Set<string>();
  private listTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly emit: (event: HostEvent) => void;
  private readonly broker: DialogBroker;
  private readonly indexFile: string;
  private readonly childGate: string;
  private readonly settings: SettingsStore;
  private readonly onDone: (path: string, title: string) => void;
  private readonly thumbnail: Thumbnail | undefined;
  private readonly services: ServiceTracker;
  private idleTimer: ReturnType<typeof setInterval> | undefined;
  private trustStore!: ProjectTrustStore;
  /** Decisions made for this run of the app only. */
  private sessionTrust = new Map<string, boolean>();
  /** One question per project, shared by sessions that start while it is open. */
  private trustAsks = new Map<string, Promise<boolean>>();
  private trustAnswers = new Map<
    string,
    {
      request: TrustRequest;
      resolve: (choice: TrustChoice | undefined) => void;
    }
  >();
  /** Prompt rewrites the window is waiting for, by the id it gave each, so it can stop one. */
  private rewrites = new Map<string, AbortController>();
  /** Extension info and warnings already shown in this run of the app, such as pi-memory's qmd setup at every session start. */
  private extensionNotices = new Set<string>();

  constructor(options: {
    emit: (event: HostEvent) => void;
    broker: DialogBroker;
    indexFile: string;
    settings: SettingsStore;
    /** Called when a run settles, for system notifications. */
    onDone: (path: string, title: string) => void;
    /** Previews for images in the transcript. */
    thumbnail?: Thumbnail;
    /** Runs agent commands and keeps the processes they leave running. */
    services: ServiceTracker;
    /** Told when a session is being deleted, before its services stop, so what it launched lets go. */
    onDeleting?: (path: string) => Promise<void>;
    /** Told once a session's deletion is over. */
    onDeleted?: (path: string) => void;
    /** The Launch button's manager, for the agent's launch tool in Code sessions with a project. */
    launchTool?: LaunchToolHost;
    /** The Browser tabs, for the agent's browser tool in Code sessions. */
    browser?: () => BrowserManager;
    /** The agents other than pi that a session can run on. */
    agents?: AcpAgents;
    /** The sign-ins the browser tool fills in, never showing their values. */
    credentials?: CredentialStore;
    /** The permission gate every pi child of a Code session loads. The build puts it beside main.mjs. */
    childGate?: string;
  }) {
    this.launchTool = options.launchTool;
    this.browser = options.browser;
    this.agents = options.agents;
    this.credentials = options.credentials;
    this.onDeleting = options.onDeleting;
    this.onDeleted = options.onDeleted;
    this.emit = options.emit;
    this.broker = options.broker;
    this.indexFile = options.indexFile;
    this.childGate =
      options.childGate ??
      fileURLToPath(new URL(`./${CHILD_GATE_FILE}`, import.meta.url));
    this.workModes = new WorkModeIndex(
      join(dirname(options.indexFile), 'session-work-modes.json'),
    );
    this.goals = new GoalIndex(
      join(dirname(options.indexFile), 'session-goals.json'),
    );
    this.settings = options.settings;
    this.onDone = options.onDone;
    this.thumbnail = options.thumbnail;
    this.services = options.services;
  }

  get runtime(): ModelRuntime {
    return this.modelRuntime;
  }

  async setWorkMode(path: string, mode: WorkModeId): Promise<void> {
    const live = this.require(path);
    if (
      live.app !== 'code' ||
      isChat(live.cwd) ||
      !isWorkMode(mode) ||
      live.session instanceof AcpSession
    ) {
      return;
    }
    await this.workModes.set(live.session.sessionId, mode);
    const now = this.live.get(path);
    if (now) {
      await this.emitView(now);
    }
  }

  async init(): Promise<void> {
    this.modelRuntime = await ModelRuntime.create();
    this.trustStore = new ProjectTrustStore(this.agentDir);
    this.idleTimer = setInterval(() => {
      // A subagent whose process was killed never says so, and a goal may be waiting for it.
      for (const live of this.live.values()) {
        this.restGoal(live, 'interrupted');
      }
      this.unloadIdle();
    }, 60_000);
    if (existsSync(this.indexFile)) {
      try {
        const parsed = JSON.parse(
          await readFile(this.indexFile, 'utf8'),
        ) as Record<string, string>;
        for (const [id, app] of Object.entries(parsed)) {
          if (typeof app === 'string') {
            this.appIndex[id] = app;
          }
        }
      } catch {
        // A damaged index only loses the app grouping; sessions themselves stay in pi's storage.
      }
    }
  }

  /** Filed under a mode Trivium no longer has. Its file stays where it is, but Trivium leaves it out. */
  private isRetired(id: string): boolean {
    return (this.appIndex[id] ?? 'code') !== 'code';
  }

  /** The sessions pi saved, and those on other agents, which each have a folder of their own. */
  private async savedSessions(): Promise<SessionInfo[]> {
    const folders = await readdir(agentSessionsDir, {
      withFileTypes: true,
    }).catch(() => []);
    const lists = await Promise.all([
      SessionManager.listAll(),
      ...folders
        .filter(entry => entry.isDirectory())
        .map(entry =>
          SessionManager.listAll(join(agentSessionsDir, entry.name)),
        ),
    ]);
    return lists.flat();
  }

  async listSessions(): Promise<SessionSummary[]> {
    const infos = (await this.savedSessions()).filter(
      info => !this.isRetired(info.id),
    );
    const onDisk = new Set(infos.map(info => info.path));
    const archived = new Set(this.settings.get().archivedSessions);
    const summaries: SessionSummary[] = infos.map(info => {
      const live = this.live.get(info.path);
      return {
        ...(live && live.app === 'code' ? this.attentionOf(live) : {}),
        path: info.path,
        id: info.id,
        cwd: info.cwd,
        title:
          live?.session.sessionName ?? info.name ?? titleOf(info.firstMessage),
        app: 'code',
        // A damaged header has no date.
        created: info.created.getTime() || info.modified.getTime(),
        modified: info.modified.getTime(),
        messageCount: info.messageCount,
        running: live ? this.isRunning(live) : false,
        unread: live?.unread ?? false,
        chat: isChat(info.cwd),
        archived: archived.has(info.id),
      };
    });
    for (const live of this.live.values()) {
      if (onDisk.has(live.path)) {
        continue;
      }
      summaries.push({
        ...(live.app === 'code' ? this.attentionOf(live) : {}),
        path: live.path,
        id: live.session.sessionId,
        cwd: live.cwd,
        title: this.titleFor(live),
        app: live.app,
        created: new Date(
          live.session.sessionManager.getHeader()?.timestamp ?? Date.now(),
        ).getTime(),
        modified: Date.now(),
        messageCount:
          live.session instanceof AcpSession ? 0 : live.session.messages.length,
        running: this.isRunning(live),
        unread: live.unread,
        chat: isChat(live.cwd),
        archived: archived.has(live.session.sessionId),
      });
    }
    summaries.sort((a, b) => b.modified - a.modified);
    this.summaries = summaries;
    return summaries;
  }

  refreshAttention(): void {
    this.scheduleList();
  }

  /** Counted as the renderer counts: a background child only while there is evidence it runs (background-runs.ts). */
  private attentionOf(live: Live) {
    const runs = live.tracker.all();
    const last = runs.at(-1)?.status;
    return {
      needsYou: this.broker.hasPending(live.path),
      agents: agentsOf(runs, live.background),
      ended: last === 'running' ? undefined : last,
    };
  }

  /**
   * A child may have started, finished or begun waiting: refresh the list, whose counts the sidebar shows when off
   * screen. Counting builds every run of the session again, so it waits for the events to settle rather than
   * running on each one: a fan-out sends progress for every child's every tool call.
   */
  private noteAgents(live: Live): void {
    if (live.app !== 'code' || live.agentTimer) {
      return;
    }
    live.agentTimer = setTimeout(() => {
      live.agentTimer = undefined;
      if (!this.isCurrent(live)) {
        return;
      }
      if (live.agentWatch.changed(this.attentionOf(live).agents)) {
        this.scheduleList();
      }
    }, AGENTS_MS);
  }

  /** What the views show beyond the transcript: captured handoffs, whether background runs still go, and what tasks do. */
  private decorate(live: Live, runs: Run[]): Run[] {
    const marked = markBackground(live.handoffs.attach(runs), live.background);
    return live.tasks?.attach(marked) ?? marked;
  }

  /** Shows what tasks in the background are doing. They may have begun many runs ago, so those runs are sent again. */
  private noteTasks(live: Live): void {
    live.taskTimer ??= setTimeout(() => {
      live.taskTimer = undefined;
      if (!this.isCurrent(live)) {
        return;
      }
      const runs = this.decorate(live, live.tracker.all());
      for (const [index, run] of runs.slice(0, live.sentRuns + 1).entries()) {
        const works = run.steps.some(step =>
          step.subagent?.children.some(child => child.liveSince),
        );
        if (works) {
          this.emit({
            type: 'run',
            path: live.path,
            rev: ++this.rev,
            index,
            run,
          });
        }
      }
    }, AGENTS_MS);
  }

  recentProjects(): string[] {
    const seen = new Set<string>();
    for (const summary of this.summaries) {
      if (summary.cwd && !summary.chat) {
        seen.add(summary.cwd);
      }
    }
    return [...seen].slice(0, 8);
  }

  async listModels(): Promise<ModelOption[]> {
    const hidden = new Set(this.settings.get().hiddenModels);
    const models = (await this.modelRuntime.getAvailable()).filter(
      model => !hidden.has(`${model.provider}/${model.id}`),
    );
    return models.map(model => ({
      key: `${model.provider}/${model.id}`,
      provider: model.provider,
      id: model.id,
      name: model.name ?? model.id,
      reasoning: Boolean((model as {reasoning?: boolean}).reasoning),
      thinkingLevels: getSupportedThinkingLevels(model),
      images: Boolean((model as {input?: string[]}).input?.includes('image')),
    }));
  }

  setVisible(paths: string[]): void {
    this.viewing = new Set(paths);
  }

  /** Which sessions have messages waiting in the window for their run to end. A goal does not go on before those. */
  setQueued(paths: string[]): void {
    const before = this.queuedIn;
    this.queuedIn = new Set(paths);
    for (const path of before) {
      const live = this.live.get(path);
      if (live && !this.queuedIn.has(path)) {
        this.goalAtRest(live, 'interrupted');
      }
    }
  }

  async openSession(path: string): Promise<SessionView> {
    for (;;) {
      const live = await this.load(path);
      live.lastActive = Date.now();
      const changes = await live.changes.list();
      // Unloaded meanwhile, it has nothing to show; another may be in its place already.
      if (!this.isCurrent(live)) {
        continue;
      }
      if (live.unread) {
        live.unread = false;
        this.scheduleList();
      }
      return this.view(live, changes);
    }
  }

  private async load(path: string): Promise<Live> {
    if (this.deleting.has(path)) {
      throw new Error(t('This session no longer exists.'));
    }
    const known = this.loading.get(path) ?? this.live.get(path);
    if (known) {
      return known;
    }
    const loading = this.startAgain(path).finally(() =>
      this.loading.delete(path),
    );
    this.loading.set(path, loading);
    return loading;
  }

  /** Starts a session from its file, or as it was when it has none yet. */
  private async startAgain(path: string): Promise<Live> {
    const unsaved = this.unsaved.get(path);
    // pi would start a new, empty session at a path that is gone, and it would show under Code.
    if (!unsaved && !existsSync(path)) {
      throw new Error(t('This session no longer exists.'));
    }
    const manager = SessionManager.open(path, undefined, unsaved?.cwd);
    if (this.isRetired(manager.getSessionId())) {
      throw new Error(t('This session no longer exists.'));
    }
    const app = unsaved?.app ?? 'code';
    await this.workModes.reopened(manager.getSessionId(), unsaved?.workMode);
    await this.goals.reopened(manager.getSessionId(), unsaved?.goal);
    const agent = agentOf(manager);
    const live =
      agent === undefined
        ? await this.start(app, manager.getCwd(), manager)
        : this.startOnAgent(app, manager, agent);
    if (unsaved) {
      this.unsaved.delete(path);
      this.appIndex[manager.getSessionId()] = app;
      await this.saveIndex();
    }
    return live;
  }

  async newSession(input: NewSessionInput): Promise<SessionView> {
    const defaults = this.settings.app(input.app);
    const choice = input.model ? input : defaults;
    const on = parseAgentKey(choice.model);
    // The default model's agent may be gone from Settings, which leaves pi's own default.
    const agent = on && this.agents?.get(on.agent);
    const model = choice.model ? this.findModel(choice.model) : undefined;
    if (input.model && !model && !agent) {
      throw new Error(t('Unknown model {model}', {model: input.model}));
    }
    const thinkingLevel = model
      ? getSupportedThinkingLevels(model).find(
          level => level === choice.thinkingLevel,
        )
      : undefined;
    // A worktree is made before the session, so a branch git refuses leaves no empty session behind.
    const project =
      input.cwd && input.worktree
        ? await addWorktree(
            input.cwd,
            input.worktree.branch,
            input.worktree.from,
          )
        : input.cwd;
    const cwd = project ?? chatsDir;
    if (!project) {
      mkdirSync(chatsDir, {recursive: true});
    }
    const manager = SessionManager.create(
      cwd,
      agent && join(agentSessionsDir, agent.id),
    );
    await this.workModes.created(
      manager.getSessionId(),
      input.app,
      Boolean(project) && !agent,
      defaults.workMode,
    );
    const live =
      on && agent
        ? this.startOnAgent(input.app, manager, agent.id, {
            model: on.model,
            thinkingLevel: choice.thinkingLevel,
          })
        : await this.start(input.app, cwd, manager, {
            model,
            thinkingLevel,
          });
    return this.holding(live, async () => {
      this.appIndex[live.session.sessionId] = input.app;
      await this.saveIndex();
      this.requireCurrent(live);
      // The session shows at once; its first message may wait for extensions and compaction.
      if (input.message?.trim()) {
        void this.sendFirst(live, input.message);
      }
      this.scheduleList();
      return this.view(live, []);
    });
  }

  /** A new session's first message. One that does not go out shows in the message box, where it can be sent again. */
  private async sendFirst(live: Live, text: string): Promise<void> {
    try {
      const {outcome} = await this.sendTo(live, text, 'prompt');
      if (outcome !== 'stopped') {
        return;
      }
    } catch (error) {
      this.failed(error);
    }
    if (this.isCurrent(live)) {
      this.emit({
        type: 'returned',
        path: live.path,
        draft: {text, attachments: []},
      });
    }
  }

  /** Resolves once the message has an outcome; its run goes on by itself. Rejects when it reached none and will not. */
  async send(
    path: string,
    text: string,
    mode: 'prompt' | 'steer' | 'followUp',
    attachments?: {prefix: string; images: ImageContent[]},
  ): Promise<SendResult> {
    return this.sendTo(this.require(path), text, mode, attachments);
  }

  private sendTo(
    live: Live,
    text: string,
    mode: 'prompt' | 'steer' | 'followUp',
    attachments?: {prefix: string; images: ImageContent[]},
  ): Promise<SendResult> {
    return this.holding(live, async () => {
      try {
        const outcome =
          text.startsWith('/') && (!attachments || isGoalCommand(text))
            ? await this.runCommand(live, text, mode, attachments)
            : // Attached files go in front of the message as <file> tags, like pi's CLI sends them.
              await this.dispatch(
                live,
                (attachments?.prefix ?? '') + text,
                mode,
                attachments?.images.length ? attachments.images : undefined,
              );
        this.requireCurrent(live);
        if (outcome === 'started' || outcome === 'queued') {
          // The user has had a say, which nothing an extension sends counts as.
          this.recountGoal(live);
        } else {
          this.goalAtRest(
            live,
            outcome === 'stopped' ? 'stopped' : 'interrupted',
          );
        }
        if (outcome === 'stopped') {
          this.emitStatus(live);
        }
        return {outcome, status: this.status(live)};
      } catch (error) {
        this.goalAtRest(live, 'error');
        // A run that could not start may have shown as running while pi prepared it.
        this.emitStatusOf(live);
        throw error;
      }
    });
  }

  /** A message sent while a run is going steers it or waits for it to finish. */
  private dispatch(
    live: Live,
    text: string,
    mode: 'prompt' | 'steer' | 'followUp',
    images?: ImageContent[],
  ): Promise<SendOutcome> {
    return live.dispatcher.send(text, {
      mode: mode === 'steer' ? 'steer' : 'followUp',
      images,
    });
  }

  /** Keeps a session from being unloaded while the host works on it. */
  private async holding<T>(live: Live, work: () => Promise<T>): Promise<T> {
    live.holds++;
    try {
      return await work();
    } finally {
      live.holds--;
    }
  }

  /** The files and images a run's message carried, to edit with it. */
  messageFiles(path: string, index: number): MessageFile[] {
    const live = this.require(path);
    return filesToEdit(this.userEntry(live, index).message.content);
  }

  /**
   * Sends a new version of an earlier message: the conversation goes back to just before it, then the new
   * text goes out with `attached`, the files and images the edit carries, or without it those the original
   * carried. pi keeps the replies that followed on their own branch of the session file. Files on disk stay
   * as they are. Undefined when an extension refused.
   */
  async editMessage(
    path: string,
    index: number,
    text: string,
    attached?: {prefix: string; images: ImageContent[]},
  ): Promise<SendResult | Unsent | undefined> {
    const live = this.require(path);
    return this.holding(live, async () => {
      // Read first, so that nothing is waited for between going back and sending.
      const changes = await live.changes.list();
      this.requireCurrent(live);
      if (this.isRunning(live)) {
        throw new Error(t('Stop the run before editing an earlier message.'));
      }
      const {content} = this.userEntry(live, index).message;
      const carried = attached ?? attachmentsOf(content);
      const files =
        carried.prefix || carried.images.length ? carried : undefined;
      if (!text.trim() && !files) {
        throw new Error(t('Write a message to send.'));
      }
      if (live.session instanceof AcpSession) {
        // Another agent can't go back in a conversation, so the message goes out again at its end.
        return this.sendTo(live, text, 'prompt', files);
      }
      const result = await live.session.navigateTree(
        this.userEntry(live, index).id,
      );
      this.requireCurrent(live);
      if (result.cancelled) {
        return undefined;
      }
      const messages = branchMessages(live.session.sessionManager.getBranch());
      live.tracker = new RunTracker(
        messages,
        this.thumbnail,
        live.session.sessionManager.getSessionFile() ?? path,
      );
      this.followTasks(live.tasks, live.session, messages);
      // The shorter transcript must reach the window before the new run's events do.
      this.emit({type: 'view', view: this.view(live, changes)});
      this.scheduleList();
      let failure: unknown;
      try {
        const sent = await this.sendTo(live, text, 'prompt', files);
        if (sent.outcome !== 'stopped') {
          return sent;
        }
      } catch (error) {
        this.requireCurrent(live);
        failure = error;
      }
      // The message went with the conversation, so its files and images go back with the new text.
      const error =
        failure === undefined
          ? undefined
          : failure instanceof Error
            ? failure.message
            : String(failure);
      return {
        outcome: 'returned',
        status: this.status(live),
        prompt: text,
        files: filesToEdit(content),
        error,
      };
    });
  }

  /**
   * Copies the conversation before a run's message into a new session in the same project, and shows that
   * one with the message ready to edit. This session stays as it is, and keeps running if it was.
   */
  async fork(path: string, index: number): Promise<Rewound | undefined> {
    const live = this.require(path);
    if (live.session instanceof AcpSession) {
      throw new Error(t("Sessions on another agent can't be forked."));
    }
    const entry = this.userEntry(live, index);
    const runner = live.session.extensionRunner;
    if (runner.hasHandlers('session_before_fork')) {
      const result = await runner.emit({
        type: 'session_before_fork',
        entryId: entry.id,
        position: 'before',
      });
      if (result?.cancel) {
        return undefined;
      }
    }
    if (!existsSync(path)) {
      throw new Error(
        t(
          'This session has not been saved yet. Send a message before forking it.',
        ),
      );
    }
    // A second manager on the same file, as pi's own fork does, so the live session is left alone.
    const source = SessionManager.open(path);
    let manager = source;
    if (entry.parentId) {
      source.createBranchedSession(entry.parentId);
    } else {
      manager = SessionManager.create(live.cwd, source.getSessionDir());
      manager.newSession({parentSession: path});
    }
    await this.workModes.forked(live.session.sessionId, manager.getSessionId());
    await this.goals.forked(live.session.sessionId, manager.getSessionId());
    // Its file may be in the folder of the agent that the conversation began with.
    pickAgent(manager, undefined);
    const forked = await this.start(live.app, manager.getCwd(), manager);
    return this.holding(forked, async () => {
      this.appIndex[forked.session.sessionId] = live.app;
      await this.saveIndex();
      this.requireCurrent(forked);
      this.scheduleList();
      return {
        view: this.view(forked, []),
        ...messageFiles(entry.message.content),
      };
    });
  }

  /** The user message a run began with, on the session's current branch. */
  private userEntry(live: Live, index: number): UserEntry {
    const wanted = live.tracker.userMessage(index);
    // Counted from the end of the branch, which the transcript holds in full.
    const entries = live.session.sessionManager
      .getBranch()
      .filter(
        (entry): entry is UserEntry =>
          entry.type === 'message' && entry.message.role === 'user',
      );
    const entry = wanted
      ? entries[entries.length - 1 - wanted.later]
      : undefined;
    if (
      !entry ||
      splitAttachments(entry.message.content).prompt !== wanted?.prompt
    ) {
      throw new Error(t('That message is no longer in this session.'));
    }
    return entry;
  }

  /**
   * Trivium's own commands run here. Everything else starting with "/" goes through prompt(),
   * which runs extension commands at once, even mid-run, and expands prompt templates and skills.
   * steer() would reject an extension command.
   */
  private async runCommand(
    live: Live,
    text: string,
    mode: 'prompt' | 'steer' | 'followUp',
    attachments?: {prefix: string; images: ImageContent[]},
  ): Promise<SendOutcome> {
    const {session} = live;
    const [, name = '', args = ''] = /^\/(\S*)\s*([\s\S]*)$/.exec(text) ?? [];
    if (name === 'name') {
      if (!args.trim()) {
        throw new Error(t('Give the session a name: /name <title>'));
      }
      session.setSessionName(args.trim());
      return 'handled';
    }
    if (session instanceof AcpSession) {
      const named = (command: SlashCommand) => command.name === name;
      if (TRIVIUM_COMMANDS.some(named) && !session.commands.some(named)) {
        throw new Error(
          t('{agent} has no /{command} command.', {
            agent: session.agentInfo.name,
            command: name,
          }),
        );
      }
      return this.dispatch(
        live,
        (attachments?.prefix ?? '') + text,
        mode,
        attachments?.images,
      );
    }
    if (name === 'compact') {
      if (this.isRunning(live)) {
        throw new Error(
          t('Wait for the run to finish, or stop it, before compacting.'),
        );
      }
      // compaction_start and compaction_end show the progress and the outcome, as they do for automatic compaction.
      await session.compact(args.trim() || undefined).catch(() => {});
      return 'handled';
    }
    if (name === 'goal') {
      if (args.trim() === 'clear') {
        if (attachments) {
          throw new Error(
            t('/goal clear takes no attachments. Remove them first.'),
          );
        }
        this.changeGoal(live, undefined);
        return 'handled';
      }
      const objective = objectiveOf(args);
      this.changeGoal(live, {
        text: objective,
        status: 'active',
        continuations: 0,
      });
      return this.pursue(live, objective, () =>
        this.dispatch(
          live,
          (attachments?.prefix ?? '') + objective,
          mode,
          attachments?.images.length ? attachments.images : undefined,
        ),
      );
    }
    return this.dispatch(live, text, mode);
  }

  private goalOf(live: Live): SessionGoal | undefined {
    return this.goals.get(live.session.sessionId);
  }

  private changeGoal(live: Live, goal: SessionGoal | undefined): void {
    const id = live.session.sessionId;
    // It counts from now on; the file follows.
    void (goal ? this.goals.set(id, goal) : this.goals.delete(id)).catch(
      (error: unknown) => this.failed(error),
    );
    live.goalChanged();
    this.emitStatusOf(live);
  }

  private recountGoal(live: Live): void {
    const goal = this.goalOf(live);
    if (goal?.status === 'active' && goal.continuations) {
      this.changeGoal(live, {...goal, continuations: 0});
    }
  }

  /**
   * Sends the message that sets a goal to work. When no run comes of it the goal is paused, so that a later message
   * about something else does not set it going. Not one the user has changed, paused or cleared meanwhile.
   */
  private async pursue(
    live: Live,
    objective: string,
    send: () => Promise<SendOutcome>,
  ): Promise<SendOutcome> {
    const pause = (reason: GoalReason, note?: string) => {
      const goal = this.goalOf(live);
      if (
        this.isCurrent(live) &&
        goal?.status === 'active' &&
        goal.text === objective
      ) {
        this.changeGoal(live, pausedGoal(goal, reason, note));
      }
    };
    try {
      const outcome = await send();
      if (outcome === 'stopped') {
        pause('stopped');
      } else if (outcome === 'handled') {
        pause('interrupted');
      }
      return outcome;
    } catch (error) {
      pause('error', error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  /** What an active goal waits for: Plan mode, or once nothing runs, subagents and commands in the background. */
  private goalWaiting(live: Live): GoalWaiting | undefined {
    if (
      this.permissionsOf(live.app)?.level === 'plan' ||
      workflowHeld(live.events, live.session.sessionManager)
    ) {
      return 'plan';
    }
    return this.hasLiveAgents(live) || this.services.hasBackground(live.path)
      ? 'background'
      : undefined;
  }

  /**
   * An active goal has a run at work on it, or something it waits for. With neither, such as after a run that broke
   * off, it is paused: it must not look busy, or set out again with a message about something else.
   */
  private restGoal(live: Live, reason: GoalReason): void {
    const goal = this.goalOf(live);
    if (
      goal?.status !== 'active' ||
      !this.isCurrent(live) ||
      this.isRunning(live) ||
      live.holds > 0 ||
      live.dispatcher.busy ||
      this.queuedIn.has(live.path) ||
      this.goalWaiting(live)
    ) {
      return;
    }
    this.changeGoal(live, pausedGoal(goal, reason));
  }

  /** restGoal once what just ended has let go of the session, and what extensions put off until then has begun. */
  private goalAtRest(live: Live, reason: GoalReason): void {
    if (this.goalOf(live)?.status !== 'active') {
      return;
    }
    void live.session
      .waitForIdle()
      .then(() => setImmediate(() => this.restGoal(live, reason)));
  }

  /** Changes a session's goal from the row above its message box. One that is gone or done by now stays so. */
  async updateGoal(path: string, update: GoalUpdate): Promise<void> {
    const live = this.require(path);
    const goal = this.goalOf(live);
    if (!goal) {
      return;
    }
    if (update.action === 'clear') {
      this.changeGoal(live, undefined);
    } else if (update.action === 'set') {
      const text = objectiveOf(update.text);
      if (goal.status !== 'complete' && text !== goal.text) {
        this.changeGoal(live, {...goal, text});
      }
    } else if (update.action === 'pause') {
      if (goal.status === 'active') {
        this.changeGoal(live, pausedGoal(goal, 'user'));
      }
    } else if (goal.status === 'paused') {
      const {text} = goal;
      this.changeGoal(live, {text, status: 'active', continuations: 0});
      // A run that is going takes it up as it ends, and what it waits for starts one.
      if (
        !this.isRunning(live) &&
        !live.dispatcher.busy &&
        !this.goalWaiting(live)
      ) {
        await this.pursue(live, text, async () => {
          const {outcome} = await this.sendTo(
            live,
            t('Keep working toward the goal.'),
            'prompt',
          );
          return outcome;
        });
      }
    }
  }

  commands(path: string): SlashCommand[] {
    const {session} = this.require(path);
    if (session instanceof AcpSession) {
      return [
        ...TRIVIUM_COMMANDS.filter(command => command.name === 'name'),
        ...session.commands.filter(command => command.name !== 'name'),
      ];
    }
    const commands: SlashCommand[] = [...TRIVIUM_COMMANDS];
    const taken = new Set(commands.map(command => command.name));
    const add = (command: SlashCommand) => {
      if (taken.has(command.name)) {
        return;
      }
      taken.add(command.name);
      commands.push(command);
    };
    for (const command of session.extensionRunner.getRegisteredCommands()) {
      add({
        name: command.invocationName,
        description: command.description,
        source: 'extension',
        completes: Boolean(command.getArgumentCompletions),
      });
    }
    for (const template of session.promptTemplates) {
      add({
        name: template.name,
        description: template.description,
        argumentHint: template.argumentHint,
        source: 'prompt',
        completes: false,
      });
    }
    for (const skill of session.resourceLoader.getSkills().skills) {
      add({
        name: `skill:${skill.name}`,
        description: skill.description,
        source: 'skill',
        completes: false,
      });
    }
    return commands;
  }

  async completeCommand(
    path: string,
    name: string,
    prefix: string,
  ): Promise<CompletionItem[]> {
    const {session} = this.require(path);
    if (session instanceof AcpSession) {
      return [];
    }
    const command = session.extensionRunner
      .getRegisteredCommands()
      .find(c => c.invocationName === name);
    if (!command?.getArgumentCompletions) {
      return [];
    }
    try {
      const items = await command.getArgumentCompletions(prefix);
      return (items ?? []).map(item => ({
        value: item.value,
        label: item.label,
        description: item.description,
      }));
    } catch {
      // A failing completion source only means no suggestions.
      return [];
    }
  }

  /** Stops the run, and gives back messages that have not reached one yet. */
  async abort(path: string): Promise<void> {
    const live = this.require(path);
    const goal = this.goalOf(live);
    if (goal?.status === 'active') {
      // Here rather than as the run ends: one stopped before it began never says so.
      this.changeGoal(live, pausedGoal(goal, 'stopped'));
    }
    live.dispatcher.stop();
    await live.session.abort();
  }

  private findModel(key: string) {
    const slash = key.indexOf('/');
    return slash > 0
      ? this.modelRuntime.getModel(key.slice(0, slash), key.slice(slash + 1))
      : undefined;
  }

  async setModel(
    path: string,
    modelKey: string,
    thinkingLevel: string,
  ): Promise<void> {
    const live = this.require(path);
    const {session} = live;
    const on = parseAgentKey(modelKey);
    if (
      on?.agent !==
      (session instanceof AcpSession ? session.agentInfo.id : undefined)
    ) {
      await this.switchAgent(live, modelKey, thinkingLevel);
      return;
    }
    if (session instanceof AcpSession) {
      await session.setModel(on?.model ?? '', thinkingLevel);
      return;
    }
    const model = this.findModel(modelKey);
    if (!model) {
      throw new Error(t('Unknown model {model}', {model: modelKey}));
    }
    if (
      session.model?.provider !== model.provider ||
      session.model?.id !== model.id
    ) {
      await session.setModel(model);
    }
    session.setThinkingLevel(
      thinkingLevel as Parameters<AgentSession['setThinkingLevel']>[0],
    );
    this.emitStatus(this.require(path));
  }

  /**
   * Has another agent go on with a session, on the same file. It gets the conversation with the user's next message, not
   * now: see handover.ts. Nothing may be going on in the session, as the agent it was on is ended.
   */
  private async switchAgent(
    live: Live,
    modelKey: string,
    level: string,
  ): Promise<void> {
    const {path, app, cwd} = live;
    const on = parseAgentKey(modelKey);
    const model = on ? undefined : this.findModel(modelKey);
    if (on ? !this.agents?.get(on.agent) : !model) {
      throw new Error(t('Unknown model {model}', {model: modelKey}));
    }
    if (this.hasLiveAgents(live) || this.services.hasBackground(path)) {
      throw new Error(
        t(
          'Subagents or commands of this session still work in the background. Wait for them, or stop them, before another agent takes over.',
        ),
      );
    }
    if (this.inUse(live)) {
      throw new Error(
        t(
          'Wait for the run to finish, or stop it, before another agent takes over.',
        ),
      );
    }
    const goal = this.goalOf(live);
    if (goal?.status === 'active') {
      // Only pi works toward one.
      this.changeGoal(live, pausedGoal(goal, 'stopped'));
    }
    const {sessionManager: manager} = live.session;
    const before = agentOf(manager);
    const next = async (): Promise<Live> => {
      this.unload(live);
      // It goes on from what is in memory, also when nothing was written yet.
      this.unsaved.delete(path);
      pickAgent(manager, on?.agent);
      try {
        if (on) {
          return this.startOnAgent(app, manager, on.agent, {
            model: on.model,
            thinkingLevel: level,
          });
        }
        const thinkingLevel =
          model &&
          getSupportedThinkingLevels(model).find(each => each === level);
        if (model) {
          // Otherwise pi would look for the model of the last answer, which the other agent gave.
          manager.appendModelChange(model.provider, model.id);
        }
        if (thinkingLevel) {
          manager.appendThinkingLevelChange(thinkingLevel);
        }
        return await this.start(app, cwd, manager, {model, thinkingLevel});
      } catch (error) {
        pickAgent(manager, before);
        // The window loads it again, as it was.
        this.emit({type: 'unloaded', paths: [path]});
        throw error;
      }
    };
    const loading = next().finally(() => this.loading.delete(path));
    this.loading.set(path, loading);
    const now = await loading;
    await this.holding(now, () => this.emitView(now));
    this.scheduleList();
  }

  /** What the thread calls an agent, by its id; pi without one. */
  private nameOf(agent: string | undefined): string {
    return agent === undefined
      ? BUILT_IN_AGENT
      : (this.agents?.get(agent)?.name ?? agent);
  }

  /** What the agent of a session at rest will be given of the conversation with the next message, once it was changed. */
  private handoverOf({session}: Live): Handover | undefined {
    if (session instanceof AcpSession) {
      return session.handover;
    }
    return handoverToPi(
      session.sessionManager.getBranch(),
      {
        name: session.model?.name ?? session.model?.id,
        level: session.supportsThinking() ? session.thinkingLevel : undefined,
      },
      agent => this.nameOf(agent),
    );
  }

  /** Changes one of the other options of the agent a session is on, such as its mode. */
  async setAgentOption(
    path: string,
    option: string,
    value: string,
  ): Promise<void> {
    const {session} = this.require(path);
    if (session instanceof AcpSession) {
      await session.choose(option, value);
    }
  }

  async keepChanges(path: string, files?: string[]): Promise<FileChange[]> {
    const live = this.require(path);
    await live.changes.keep(files);
    return this.emitChanges(live);
  }

  async revertChanges(path: string, files?: string[]): Promise<FileChange[]> {
    const live = this.require(path);
    if (this.isRunning(live)) {
      throw new Error(t('Stop the run before reverting its changes.'));
    }
    await live.changes.revert(files);
    return this.emitChanges(live);
  }

  /** A transcript image of this session, by the id the transcript gave it. */
  image(path: string, id: string): {data: string; mimeType: string} {
    const image = this.require(path).tracker.image(id);
    if (!image) {
      throw new Error(t('That image is no longer in this session.'));
    }
    return image;
  }

  async readChangedFile(path: string, file: string): Promise<string> {
    const live = this.require(path);
    // Only files this session changed, so the renderer cannot read arbitrary paths.
    if (!live.changes.has(file)) {
      throw new Error(t('This session did not change that file.'));
    }
    return existsSync(file) ? readFile(file, 'utf8') : '';
  }

  /** What the Launch button needs of a loaded session: its folder, whether it is a Code project, its title and shell. */
  launchSession(
    path: string,
  ):
    | {cwd: string; eligible: boolean; title: string; shellPath?: string}
    | undefined {
    const live = this.live.get(path);
    if (!live) {
      return undefined;
    }
    let shellPath: string | undefined;
    try {
      // pi's own setting, from the global settings only: a project's settings are no reason to run another shell.
      shellPath = SettingsManager.create(
        homedir(),
        this.agentDir,
      ).getShellPath();
    } catch {
      // The default shell.
    }
    return {
      cwd: live.cwd,
      eligible: live.app === 'code' && !isChat(live.cwd) && Boolean(live.cwd),
      title: this.titleFor(live),
      shellPath,
    };
  }

  /** A session's title, loaded or not. */
  sessionTitle(path: string): string {
    const live = this.live.get(path);
    return live
      ? this.titleFor(live)
      : (this.summaries.find(summary => summary.path === path)?.title ??
          'Session');
  }

  /**
   * Whether Launch is off for a project: the user said never for it, this run or for good, or no decision was made
   * and undecided projects are set to never. Unlike loading .pi resources, a project with nothing in .pi still
   * needs this, since Launch runs the project's own commands.
   */
  launchTrustDenied(cwd: string): boolean {
    const known = this.sessionTrust.get(cwd) ?? this.trustStore.get(cwd);
    if (known === false) {
      return true;
    }
    if (known === true) {
      return false;
    }
    try {
      return (
        SettingsManager.create(
          homedir(),
          this.agentDir,
        ).getDefaultProjectTrust() === 'never'
      );
    } catch {
      return false;
    }
  }

  /** The project folder a session works in. */
  cwdOf(path: string): string {
    return this.require(path).cwd;
  }

  /**
   * A file the Preview panel may show: one in the session's project, or in the folder chats share, one this session
   * changed, or a design an agent drew. Resolves it past any links, with the folder its page may load from and the
   * name the panel gives it.
   */
  async previewTarget(
    path: string,
    file: string,
  ): Promise<{file: string; root: string; rel: string}> {
    const live = this.require(path);
    const absolute = isAbsolute(file) ? file : resolve(live.cwd, file);
    const real = await realpath(absolute).catch(() => {
      throw new Error(t("There's no file at {path}.", {path: file}));
    });
    const project = await realpath(live.cwd).catch(() => undefined);
    if (project && isInside(project, real)) {
      return {
        file: real,
        root: project,
        rel: relative(project, real).split(sep).join('/'),
      };
    }
    const designs = await realpath(designsDir).catch(() => undefined);
    if (
      live.changes.has(absolute) ||
      live.changes.has(real) ||
      (designs && isInside(designs, real))
    ) {
      return {file: real, root: dirname(real), rel: real};
    }
    throw new Error(
      t("Only files in this session's project can be previewed."),
    );
  }

  private async emitChanges(live: Live): Promise<FileChange[]> {
    const changes = await live.changes.list();
    if (this.isCurrent(live)) {
      this.emit({type: 'changes', path: live.path, rev: ++this.rev, changes});
      this.scheduleGit(live);
    }
    return changes;
  }

  private async emitView(live: Live): Promise<void> {
    const changes = await live.changes.list();
    if (this.isCurrent(live)) {
      this.emit({type: 'view', view: this.view(live, changes)});
    }
  }

  /** Chats have no repository to show. */
  private hasGit(live: Live): boolean {
    return live.app === 'code' && !isChat(live.cwd);
  }

  async gitStatus(path: string): Promise<GitStatus | null> {
    const live = this.require(path);
    await this.dropCommitted(live);
    const git = this.hasGit(live) ? await readGitStatus(live.cwd) : null;
    live.git = JSON.stringify(git);
    return git;
  }

  async gitDiff(
    path: string,
    file: Pick<GitFile, 'rel' | 'area'>,
  ): Promise<GitDiff> {
    const live = this.require(path);
    const git = this.hasGit(live) ? await readGitStatus(live.cwd) : null;
    // Only files git lists as changed, so the renderer cannot read arbitrary paths.
    const listed = git?.files.find(
      f => f.rel === file.rel && f.area === file.area,
    );
    if (!git || !listed) {
      this.scheduleGit(live);
      throw new Error(t('That file has no changes any more.'));
    }
    return readGitDiff(git.root, listed);
  }

  async gitHistory(path: string, limit: number): Promise<GitHistory> {
    const live = this.require(path);
    return this.hasGit(live)
      ? readGitHistory(live.cwd, limit)
      : {commits: [], more: false};
  }

  async gitCommit(path: string, id: string): Promise<GitCommitDetail> {
    return readGitCommit(this.require(path).cwd, id);
  }

  async gitCommitDiff(
    path: string,
    id: string,
    file: Pick<GitCommitFile, 'rel' | 'from'>,
  ): Promise<GitDiff> {
    return readGitCommitDiff(this.require(path).cwd, id, file);
  }

  async gitCompareRefs(path: string): Promise<GitCompareRefs> {
    const live = this.require(path);
    return this.hasGit(live) ? readCompareRefs(live.cwd) : {refs: []};
  }

  async gitCompare(
    path: string,
    base: GitRef,
    compare: GitRef,
    mode: CompareMode,
  ): Promise<GitCompare> {
    return readBranchCompare(this.require(path).cwd, base, compare, mode);
  }

  async gitCompareDiff(
    path: string,
    from: string,
    to: string,
    file: Pick<GitCommitFile, 'rel' | 'from'>,
  ): Promise<GitDiff> {
    return readCompareDiff(this.require(path).cwd, from, to, file);
  }

  async gitFileAt(path: string, id: string, rel: string): Promise<ProjectFile> {
    return readFileAtCommit(this.require(path).cwd, id, rel);
  }

  /**
   * Stages, commits, pushes and the rest. Files must be ones git lists as changed in that area, so the renderer
   * cannot reach other paths. Discarding waits for the run to stop, as reverting does.
   */
  async gitAction(path: string, action: GitAction): Promise<GitStatus | null> {
    const live = this.require(path);
    if (!this.hasGit(live)) {
      throw new Error(t("Source control works in a Code session's project."));
    }
    if (action.kind === 'init') {
      await initRepo(live.cwd);
      return this.gitStatus(path);
    }
    const git = await readGitStatus(live.cwd);
    if (!git) {
      throw new Error(t('This folder is not a git repository.'));
    }
    const listed = (files: Pick<GitFile, 'rel' | 'area'>[]) => {
      const known = files.filter(file =>
        git.files.some(f => f.rel === file.rel && f.area === file.area),
      );
      if (known.length !== files.length) {
        this.scheduleGit(live);
        throw new Error(t('That file has no changes any more.'));
      }
      return known;
    };
    try {
      switch (action.kind) {
        case 'stage':
          await stageFiles(
            git.root,
            listed(action.files).map(file => file.rel),
          );
          break;
        case 'unstage':
          await unstageFiles(
            git.root,
            listed(action.files).map(file => file.rel),
          );
          break;
        case 'discard':
          if (this.isRunning(live)) {
            throw new Error(t('Stop the run before discarding changes.'));
          }
          await discardFiles(git.root, listed(action.files));
          break;
        case 'commit': {
          const sessionId = action.linkSession
            ? live.session.sessionId
            : undefined;
          const message = action.message.trim()
            ? withSessionTrailer(action.message, sessionId)
            : '';
          await commitChanges(git.root, {
            message,
            all: action.all,
            amend: action.amend,
          });
          if (action.push) {
            await pushBranch(git.root);
          }
          break;
        }
        case 'undoCommit':
          await undoLastCommit(git.root);
          break;
        case 'push':
          await pushBranch(git.root);
          break;
        case 'pull':
          await pullBranch(git.root);
          break;
        case 'fetch':
          await fetchRemotes(git.root);
          break;
      }
    } catch (error) {
      throw new Error(gitError(error));
    }
    if (action.kind === 'discard') {
      await this.emitChanges(live);
    }
    return this.gitStatus(path);
  }

  /** The open sessions that work in the same checkout as `cwd`, whichever folder of it they are in. */
  private async sharingCheckout(cwd: string): Promise<Live[]> {
    const root = (await repoDirs(cwd))?.root;
    const lives = [...this.live.values()].filter(live => this.hasGit(live));
    const roots = await Promise.all(lives.map(live => repoDirs(live.cwd)));
    return lives.filter(
      (_, index) => root !== undefined && roots[index]?.root === root,
    );
  }

  async gitBranches(cwd: string): Promise<GitBranches> {
    const [refs, lives] = await Promise.all([
      readBranches(cwd),
      this.sharingCheckout(cwd),
    ]);
    return {...refs, busy: lives.some(live => this.isRunning(live))};
  }

  /** Changes a checkout's files for every session in it, so it waits for their runs to stop, as discarding does. */
  private async changeCheckout<T>(
    cwd: string,
    change: () => Promise<T>,
  ): Promise<T> {
    const lives = await this.sharingCheckout(cwd);
    if (lives.some(live => this.isRunning(live))) {
      throw new Error(
        t(
          'An agent is working in this folder. You can switch when it finishes.',
        ),
      );
    }
    try {
      return await change();
    } catch (error) {
      throw new Error(gitError(error));
    } finally {
      await Promise.all(lives.map(live => this.emitChanges(live)));
    }
  }

  async switchBranch(
    cwd: string,
    target: BranchTarget,
    stash: boolean,
  ): Promise<BranchSwitch> {
    return this.changeCheckout(cwd, () => switchBranch(cwd, target, stash));
  }

  async restoreStash(cwd: string, branch: string): Promise<boolean> {
    return this.changeCheckout(cwd, () => restoreStash(cwd, branch));
  }

  /** The model set in Settings for short requests beside a conversation. */
  private helperModel() {
    const {helperModel} = this.settings.get();
    return helperModel ? this.findModel(helperModel) : undefined;
  }

  /**
   * A commit message for the staged changes, or for all of them when nothing is staged, from the session's model. The
   * models of another agent can't be asked, so the helper model writes for a session on one.
   */
  async gitDraftMessage(path: string): Promise<string> {
    const live = this.require(path);
    const git = this.hasGit(live) ? await readGitStatus(live.cwd) : null;
    if (!git) {
      throw new Error(t('This folder is not a git repository.'));
    }
    const model =
      live.session instanceof AcpSession
        ? this.helperModel()
        : live.session.model;
    if (!model) {
      throw noModel(live.session instanceof AcpSession);
    }
    const {diff, subjects} = await draftSource(git.root);
    if (!diff.trim()) {
      throw new Error(t('There are no changes to describe.'));
    }
    const prompt = [
      'Write a git commit message for this diff.',
      'First line: a short summary in the imperative mood, at most 72 characters, no trailing period.',
      'If the change needs explaining, add a blank line and a short body that says why. No lists of files, no Markdown, no quotes around the message.',
      subjects.length
        ? `Match the style of this repository's recent subjects:\n${subjects.map(subject => `- ${subject}`).join('\n')}`
        : '',
      `The work came from a session titled: ${this.titleFor(live)}`,
      'Reply with the message only.',
      '',
      diff,
    ]
      .filter((line, index) => line || index > 4)
      .join('\n');
    const reply = await this.modelRuntime.completeSimple(model, {
      messages: [{role: 'user', content: prompt, timestamp: Date.now()}],
    });
    const text = reply.content
      .flatMap(part => (part.type === 'text' ? [part.text] : []))
      .join('')
      .trim();
    if (!text) {
      throw new Error(reply.errorMessage || t('The model wrote no message.'));
    }
    return text.replace(/^```\w*\n?|\n?```$/g, '').trim();
  }

  /**
   * The message being written, rewritten by the helper model so the agent can act on it. `id` names the request for
   * cancelRewrite; a cancelled one resolves with undefined.
   */
  async rewritePrompt(
    text: string,
    to: {path: string} | {model: string | undefined},
    id: string,
  ): Promise<string | undefined> {
    const draft = String(text).trim();
    if (!draft) {
      throw new Error(t('Write a message to rewrite first.'));
    }
    const live = 'path' in to ? this.require(to.path) : undefined;
    const last = live?.tracker.current()?.run;
    const previous =
      last?.status === 'done' && last.answer.trim()
        ? {prompt: splitAttachments(last.prompt).prompt, answer: last.answer}
        : undefined;
    const controller = new AbortController();
    this.rewrites.set(String(id), controller);
    try {
      const reply = cleanReply(
        await this.assist(
          rewriteRequest(draft, previous),
          live,
          'model' in to ? to.model : undefined,
          controller.signal,
        ),
      );
      if (controller.signal.aborted) {
        return undefined;
      }
      if (!reply) {
        throw new Error(t('The model wrote no message.'));
      }
      return reply;
    } catch (error) {
      if (controller.signal.aborted) {
        return undefined;
      }
      throw error;
    } finally {
      this.rewrites.delete(String(id));
    }
  }

  /** Stops a rewrite the window no longer waits for. One that already finished is left alone. */
  cancelRewrite(id: string): void {
    this.rewrites.get(String(id))?.abort();
  }

  /**
   * One request outside any conversation, and its reply's text. It goes to the helper model set in Settings, else
   * the session's own, else `fallback`, the one a new session will start with. Another agent's models can't be asked,
   * so only the helper model answers for a session on one.
   */
  private async assist(
    request: AssistRequest,
    live: Live | undefined,
    fallback?: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const {helperThinkingLevel} = this.settings.get();
    const chosen = this.helperModel();
    const own =
      live?.session instanceof AcpSession ? undefined : live?.session.model;
    const model =
      chosen ??
      (own && own.provider !== 'unknown'
        ? this.modelRuntime.getModel(own.provider, own.id)
        : fallback
          ? this.findModel(fallback)
          : undefined);
    if (!model) {
      throw noModel(
        live
          ? live.session instanceof AcpSession
          : parseAgentKey(fallback) !== undefined,
      );
    }
    // The level set beside the helper model, if it has that level; the session's own model answers without thinking.
    const level = chosen
      ? getSupportedThinkingLevels(chosen).find(
          each => each === helperThinkingLevel,
        )
      : undefined;
    const reply = await this.modelRuntime.completeSimple(
      model,
      {
        systemPrompt: request.system,
        messages: [
          {role: 'user', content: request.user, timestamp: Date.now()},
        ],
      },
      level && level !== 'off' ? {reasoning: level, signal} : {signal},
    );
    const text = reply.content
      .flatMap(part => (part.type === 'text' ? [part.text] : []))
      .join('')
      .trim();
    if (!text) {
      throw new Error(reply.errorMessage || t('The model wrote no message.'));
    }
    return text;
  }

  /** Names a session from its first message, unless the user named it. A failure keeps the first line as its title. */
  private nameSession(live: Live): void {
    const first = live.tracker.current();
    const prompt = first ? splitAttachments(first.run.prompt).prompt : '';
    if (
      live.titleAsked ||
      live.session.sessionName ||
      first?.index !== 0 ||
      !prompt.trim()
    ) {
      return;
    }
    live.titleAsked = true;
    void this.assist(titleRequest(prompt), live)
      .then(reply => {
        const title = cleanTitle(reply);
        // Unloaded, deleted or named by the user meanwhile.
        if (title && this.isCurrent(live) && !live.session.sessionName) {
          live.session.setSessionName(title);
        }
      })
      .catch(() => {});
  }

  /** Asks what the user might send next once a run finished well. One that starts meanwhile drops the answer. */
  private suggestNext(live: Live): void {
    const run = live.tracker.current()?.run;
    const prompt = run ? splitAttachments(run.prompt).prompt.trim() : '';
    if (
      run?.status !== 'done' ||
      !run.answer.trim() ||
      !prompt ||
      this.queueOf(live).followUp.length
    ) {
      return;
    }
    const turn = live.runsStarted;
    void this.assist(nextStepRequest(prompt, run.answer), live)
      .then(reply => {
        const suggestion = cleanSuggestion(reply);
        if (
          !suggestion ||
          !this.isCurrent(live) ||
          live.runsStarted !== turn ||
          this.isRunning(live)
        ) {
          return;
        }
        live.suggestion = suggestion;
        this.emitStatus(live);
      })
      .catch(() => {});
  }

  /** The files of a Code session's project folder. */
  async projectFiles(path: string, ignored: boolean): Promise<ProjectTree> {
    const live = this.require(path);
    if (!this.hasGit(live)) {
      throw new Error(t("Files are listed for a Code session's project."));
    }
    return listProjectFiles(live.cwd, {ignored});
  }

  /** A file in the session's project folder, which it may not leave by `..` or a link. */
  async projectFile(path: string, rel: string): Promise<ProjectFile> {
    const live = this.require(path);
    if (!this.hasGit(live)) {
      throw new Error(t("Files are listed for a Code session's project."));
    }
    const project = await realpath(live.cwd);
    const real = await realpath(resolve(project, rel)).catch(() => {
      throw new Error(t("There's no file at {path}.", {path: rel}));
    });
    if (!isInside(project, real)) {
      throw new Error(
        t("Only files in this session's project can be read here."),
      );
    }
    return readProjectFile(real);
  }

  /** Takes files committed since the last look off the session's list. A run's commit waits for the run to end, when its edits have settled. */
  private async dropCommitted(live: Live): Promise<void> {
    if (!this.hasGit(live) || this.isRunning(live)) {
      return;
    }
    if (await live.changes.dropCommitted()) {
      await this.emitChanges(live);
    }
  }

  /** Reads git again once files may have changed, and sends the status when it differs from the last one. */
  private scheduleGit(live: Live): void {
    if (!this.hasGit(live) || live.gitTimer) {
      return;
    }
    live.gitTimer = setTimeout(() => {
      live.gitTimer = undefined;
      if (!this.isCurrent(live)) {
        return;
      }
      this.dropCommitted(live)
        .then(() => readGitStatus(live.cwd))
        .then(git => {
          const text = JSON.stringify(git);
          if (text === live.git || !this.isCurrent(live)) {
            return;
          }
          live.git = text;
          this.emit({type: 'git', path: live.path, git});
        })
        // The last status stays up; the next run or window focus reads again.
        .catch(() => {});
    }, GIT_MS);
  }

  /**
   * A subagent's conversation, read from the session file pi-subagents writes for it. The file must sit in
   * the parent session's own subagent folder (or the temporary folder pi-subagents uses for a session
   * without a file), so a page can't ask for any file it likes. The child's last reported state comes
   * from the parent, while it is open, so a window knows whether the child is still working.
   */
  subagentSession(parent: string, file: string): SubagentSession {
    const target = this.subagentFile(parent, file);
    const live = this.live.get(parent);
    // As the thread shows it: with the patch a writer handed back, and how a background child ended.
    const steps = live
      ? agentSteps(this.decorate(live, live.tracker.all()))
      : [];
    const child = steps
      .flatMap(step => step.subagent!.children)
      .findLast(
        item => item.sessionFile && resolve(item.sessionFile) === target,
      );
    // Only a task of another agent, or a child in a workflow or a background run, can be stopped without the turn.
    const stoppable =
      live?.tasks?.has(target) || stopTarget(steps, target) !== undefined;
    if (!existsSync(target)) {
      return {runs: [], missing: true, child, stoppable};
    }
    try {
      const manager = SessionManager.open(target);
      const branch = manager.getBranch();
      return {
        runs: new RunTracker(
          branchMessages(branch),
          this.thumbnail,
          target,
        ).all(),
        missing: false,
        child,
        stoppable,
        ...sessionUsage(
          branch,
          (provider, model) =>
            this.modelRuntime.getModel(provider, model)?.contextWindow,
        ),
      };
    } catch {
      // A file the child is still writing can end in half a line; the next read gets it whole.
      return {runs: [], missing: true, child, stoppable};
    }
  }

  /** Stops one working subagent and leaves the rest of its run going, through pi-subagents' own stop. */
  async stopSubagent(parent: string, file: string): Promise<void> {
    const target = this.subagentFile(parent, file);
    const live = this.live.get(parent);
    if (live?.tasks?.has(target)) {
      live.tasks.stop(target);
      return;
    }
    const stop =
      live &&
      stopTarget(agentSteps(this.decorate(live, live.tracker.all())), target);
    if (!live || !stop) {
      throw new Error(
        t(
          "This agent can't be stopped on its own. Stop the whole run instead.",
        ),
      );
    }
    const {id, childId, workflow, asyncDir} = stop;
    // A background run's runner watches its folder for a stop, whether or not the parent is mid-turn.
    if (!workflow && asyncDir) {
      requestBackgroundStop(asyncDir, childId);
    } else {
      await subagentRpc(live.events, 'stop', {
        id,
        ...(childId ? {childId} : {}),
      });
    }
  }

  /**
   * A subagent's session file, checked: it must sit in the parent session's own subagent folder (or the temporary
   * folder pi-subagents uses for a session without a file), so a page can't name any file it likes.
   */
  private subagentFile(parent: string, file: string): string {
    const known =
      this.live.has(parent) ||
      this.summaries.some(summary => summary.path === parent);
    const target = resolve(file);
    const roots = [join(dirname(parent), basename(parent, '.jsonl'))];
    const temporary = relative(tmpdir(), target).split(/[\\/]/)[0] ?? '';
    const allowed =
      target.endsWith('.jsonl') &&
      (roots.some(root => isInside(root, target) && root !== target) ||
        (temporary.startsWith('pi-subagent-session-') &&
          isInside(tmpdir(), target)));
    if (!known || !allowed) {
      throw new Error(t("That isn't a subagent of this session."));
    }
    return target;
  }

  /** The conversation on a session's current branch, read from its file, for export. Compacted messages are kept. */
  exportInfo(path: string): ExportInfo {
    const manager = SessionManager.open(path);
    const title =
      this.summaries.find(summary => summary.path === path)?.title ??
      manager.getSessionName() ??
      'Session';
    return {
      title,
      id: manager.getSessionId(),
      cwd: manager.getCwd(),
      messages: branchMessages(manager.getBranch()),
    };
  }

  private idOf(path: string): string | undefined {
    return (
      this.live.get(path)?.session.sessionId ??
      this.summaries.find(summary => summary.path === path)?.id
    );
  }

  /** Gives a session a name, as /name does. One that isn't loaded gets it in its file. */
  renameSession(path: string, name: string): void {
    const live = this.live.get(path);
    if (live) {
      live.session.setSessionName(name);
      return;
    }
    // pi would start a new session at a path that is gone.
    if (!existsSync(path)) {
      throw new Error(t('This session no longer exists.'));
    }
    SessionManager.open(path).appendSessionInfo(name);
    this.scheduleList();
  }

  /**
   * Moves sessions to the Archived panel, or back to the sidebar. Their files, changes and services stay.
   * Refuses to archive while any of them is running.
   */
  async archiveSessions(paths: string[], archived: boolean): Promise<string[]> {
    const ids = new Set(this.settings.get().archivedSessions);
    const moved: string[] = [];
    for (const path of paths) {
      const live = this.live.get(path);
      if (archived && live && this.isRunning(live)) {
        throw new Error(
          t('“{title}” is still running. Stop it before archiving.', {
            title: this.titleFor(live),
          }),
        );
      }
      const id = this.idOf(path);
      if (!id) {
        continue;
      }
      if (archived) {
        ids.add(id);
      } else {
        ids.delete(id);
      }
      moved.push(path);
    }
    await this.settings.update({archivedSessions: [...ids]});
    this.scheduleList();
    return moved;
  }

  /**
   * Deletes sessions: unloads them, stops the services they left running, moves their files with `trash`
   * (the system Trash), and drops Trivium's own records of them. Refuses while any of them is running.
   */
  async deleteSessions(
    paths: string[],
    trash: (path: string) => Promise<void>,
  ): Promise<string[]> {
    for (const path of paths) {
      const live = this.live.get(path);
      if (live && this.isRunning(live)) {
        throw new Error(
          t('“{title}” is still running. Stop it before deleting.', {
            title: this.titleFor(live),
          }),
        );
      }
    }
    const idOf = new Map(paths.map(path => [path, this.idOf(path)]));
    const unloaded: string[] = [];
    // All at once, before any of them can start a run, and none is opened again meanwhile.
    for (const path of paths) {
      this.deleting.add(path);
      const live = this.live.get(path);
      if (!live) {
        continue;
      }
      this.unload(live);
      unloaded.push(path);
    }
    const deleted: string[] = [];
    const ids = new Set<string>();
    try {
      for (const path of paths) {
        const id = idOf.get(path);
        // Never fails: a launch's cleanup that can't finish says how to, and deleting goes on.
        await this.onDeleting?.(path).catch(() => {});
        await this.services.stopSession(path);
        this.viewing.delete(path);
        // A new session has no file until its first message.
        if (!path.startsWith('memory:') && existsSync(path)) {
          await trash(path);
        }
        this.unsaved.delete(path);
        if (id) {
          ids.add(id);
          delete this.appIndex[id];
          await this.workModes.delete(id);
          await this.goals.delete(id);
          await rm(join(triviumDir, 'changes', `${id}.json`), {force: true});
          // Drafts that can't be deleted are no reason to keep the session.
          await deleteDesigns(id).catch(() => {});
          await rm(recordFile(id), {force: true}).catch(() => {});
          // And what it kept to tell what the session's commands changed.
          for (const kept of ['git', 'blobs']) {
            await rm(join(triviumDir, 'changes', `${id}.${kept}`), {
              recursive: true,
              force: true,
              maxRetries: 3,
            });
          }
        }
        deleted.push(path);
      }
    } finally {
      for (const path of paths) {
        this.deleting.delete(path);
        this.onDeleted?.(path);
      }
      const left = unloaded.filter(path => !deleted.includes(path));
      if (left.length) {
        this.emit({type: 'unloaded', paths: left});
      }
    }
    await this.saveIndex();
    await this.settings.update({
      archivedSessions: this.settings
        .get()
        .archivedSessions.filter(id => !ids.has(id)),
    });
    this.scheduleList();
    return deleted;
  }

  /** Unloads a session from memory. Its file stays; opening it again reloads it. Its services keep running. */
  private unload(live: Live): void {
    live.dispatcher.close();
    this.broker.cancelAll(live.path);
    clearTimeout(live.flushTimer);
    clearTimeout(live.gitTimer);
    clearTimeout(live.agentTimer);
    clearTimeout(live.taskTimer);
    live.unsubscribe();
    live.tasks?.dispose();
    live.session.dispose();
    // Reopening reads the manifests again from the session's history; a deleted session's patches go with it.
    live.handoffs.clear();
    live.background.dispose();
    this.live.delete(live.path);
    if (!live.path.startsWith('memory:') && !existsSync(live.path)) {
      this.unsaved.set(live.path, {
        app: live.app,
        cwd: live.cwd,
        workMode: this.workModes.unsaved(live.session.sessionId, live.app),
        goal: this.goalOf(live),
      });
    }
  }

  /** A child at work, some of which live in this process and would be killed with the session. */
  private hasLiveAgents(live: Live): boolean {
    return hasLiveAgents(live.tracker.all(), live.background);
  }

  /** Whether pi holds messages for a run. */
  private hasQueued(live: Live): boolean {
    return (
      !(live.session instanceof AcpSession) &&
      live.session.agent.hasQueuedMessages()
    );
  }

  /** Whether unloading a session would cut something off or lose it, such as messages a stopped run left with pi. */
  private inUse(live: Live): boolean {
    return (
      this.isRunning(live) ||
      live.holds > 0 ||
      live.dispatcher.busy ||
      this.hasQueued(live) ||
      this.hasLiveAgents(live)
    );
  }

  private unloadIdle(): void {
    const minutes = this.settings.get().idleMinutes;
    if (!minutes) {
      return;
    }
    const cutoff = Date.now() - minutes * 60_000;
    const paths: string[] = [];
    for (const live of this.live.values()) {
      if (
        this.viewing.has(live.path) ||
        live.lastActive > cutoff ||
        live.path.startsWith('memory:')
      ) {
        continue;
      }
      if (this.services.hasBackground(live.path)) {
        continue;
      }
      if (this.inUse(live)) {
        continue;
      }
      this.unload(live);
      paths.push(live.path);
    }
    if (paths.length) {
      this.emit({type: 'unloaded', paths});
    }
  }

  /** Reloads an app's idle sessions so extension and model settings take effect. Those in use keep their setup. */
  reloadApp(app: AppId): string[] {
    const paths: string[] = [];
    for (const live of [...this.live.values()]) {
      if (
        live.app !== app ||
        live.path.startsWith('memory:') ||
        // Another agent has no use for these settings.
        live.session instanceof AcpSession ||
        this.inUse(live)
      ) {
        continue;
      }
      this.unload(live);
      paths.push(live.path);
    }
    if (paths.length) {
      this.emit({type: 'unloaded', paths});
    }
    return paths;
  }

  /**
   * Whether to load a project's own .pi settings, extensions, skills, prompts and MCP servers.
   * Follows pi's CLI: a decision saved in pi's trust.json, then the defaultProjectTrust setting,
   * then a question. Projects with nothing in .pi need no decision.
   */
  private projectTrusted(cwd: string, ask: boolean): Promise<boolean> {
    if (!hasTrustRequiringProjectResources(cwd)) {
      return Promise.resolve(true);
    }
    const known = this.sessionTrust.get(cwd) ?? this.trustStore.get(cwd);
    if (known !== null && known !== undefined) {
      return Promise.resolve(known);
    }
    const fallback = SettingsManager.create(
      homedir(),
      this.agentDir,
    ).getDefaultProjectTrust();
    if (fallback === 'always') {
      return Promise.resolve(true);
    }
    if (fallback === 'never' || !ask) {
      return Promise.resolve(false);
    }
    const pending = this.trustAsks.get(cwd);
    if (pending) {
      return pending;
    }
    const id = randomUUID();
    const resources = [
      'settings.json',
      'mcp.json',
      'extensions',
      'skills',
      'prompts',
      'themes',
    ].filter(entry => existsSync(join(cwd, '.pi', entry)));
    const request = {id, cwd, resources};
    const asked = new Promise<boolean>(resolve => {
      this.trustAnswers.set(id, {
        request,
        resolve: choice => {
          this.trustAnswers.delete(id);
          this.trustAsks.delete(cwd);
          this.emit({type: 'trust_closed', id});
          if (choice === 'trust') {
            this.trustStore.set(cwd, true);
          } else if (choice === 'never') {
            this.trustStore.set(cwd, false);
          } else {
            this.sessionTrust.set(cwd, choice === 'once');
          }
          resolve(choice === 'trust' || choice === 'once');
        },
      });
    });
    this.trustAsks.set(cwd, asked);
    this.emit({type: 'trust', request});
    return asked;
  }

  /** The projects still waiting to be trusted or not, oldest first, for a window that loads after they asked. */
  trustRequests(): TrustRequest[] {
    return [...this.trustAnswers.values()].map(pending => pending.request);
  }

  answerTrust(id: string, choice: TrustChoice): void {
    this.trustAnswers.get(id)?.resolve(choice);
  }

  /**
   * Installs a pi package as `pi install` does: fetched from npm, git or a URL and recorded in pi's own
   * settings, so every app and the pi CLI load it. Each app can still turn its extensions off.
   */
  async installPackage(source: string): Promise<void> {
    const settingsManager = SettingsManager.create(homedir(), this.agentDir, {
      projectTrusted: false,
    });
    const manager = new DefaultPackageManager({
      cwd: homedir(),
      agentDir: this.agentDir,
      settingsManager,
    });
    try {
      await manager.installAndPersist(source);
    } catch (error) {
      // pi reports only the command and its exit code; npm and git print the reason to the console.
      const message = error instanceof Error ? error.message : String(error);
      const tool =
        /\bspawn (npm|git)\b.*ENOENT/i.exec(message)?.[1] ??
        (/ENOENT/.test(message)
          ? /^(npm|git)\b/.exec(message)?.[1]
          : undefined);
      if (tool) {
        throw new Error(
          t(
            "Installing {source} needs {tool}, and it isn't installed or isn't on your PATH.",
            {source, tool},
          ),
        );
      }
      if (/^npm install /.test(message)) {
        throw new Error(
          t(
            "npm couldn't install {name}. Check the package name and your network connection.",
            {name: source.replace(/^npm:/, '')},
          ),
        );
      }
      if (/^git clone /.test(message)) {
        throw new Error(
          t(
            "git couldn't clone {name}. Check the address and that you can access the repository.",
            {name: source.replace(/^git:/, '')},
          ),
        );
      }
      throw error;
    }
    await settingsManager.flush();
    const [failed] = settingsManager.drainErrors();
    if (failed) {
      throw new Error(
        t("Installed, but pi's settings could not be saved: {error}", {
          error: failed.error.message,
        }),
      );
    }
  }

  /** What a new session in this app would load, with every extension pi finds, on or off. */
  async describeApp(app: AppId): Promise<AppDetails> {
    const projectDir =
      this.summaries.find(summary => summary.app === app && summary.cwd)?.cwd ??
      homedir();
    const settingsManager = SettingsManager.create(projectDir, this.agentDir, {
      projectTrusted: false,
    });
    const loader = this.resourceLoader(app, projectDir, settingsManager, {
      keepDisabled: true,
    });
    // Settings shows what would load without asking; an undecided project counts as untrusted.
    await loader.reload({
      resolveProjectTrust: () => this.projectTrusted(projectDir, false),
    });
    const profile = profileInfo(app);
    const appSettings = this.settings.app(app);
    const disabled = new Set(appSettings.disabled);
    const added = new Set(appSettings.added);
    const builtIns = activeBuiltIns(
      app,
      appSettings.removed,
      settingsManager.getPackages(),
    );
    const builtInOf = (path: string) =>
      builtIns.find(entry => path.startsWith(entry.dir + sep))?.name;
    const sourceOf = (path: string, extension?: Extension): ExtensionSource => {
      if (path === devFaux) {
        return 'Dev';
      }
      if (path.startsWith(profile.extensionDir + sep)) {
        return 'App';
      }
      if (builtInOf(path) || path === LONG_COMMANDS_PATH) {
        return 'Trivium';
      }
      if (
        [...added].some(entry => path === entry || path.startsWith(entry + sep))
      ) {
        return 'Added';
      }
      if (path.startsWith('builtin:')) {
        return 'Built-in';
      }
      if (extension?.sourceInfo.origin === 'package') {
        return 'Package';
      }
      if (extension?.sourceInfo.scope === 'project') {
        return 'Project';
      }
      return 'Global';
    };
    const result = loader.getExtensions();
    const extensions: ExtensionInfo[] = await Promise.all(
      result.extensions
        // pi hides its built-in extensions, but this one is here to be turned off.
        .filter(
          extension =>
            (!extension.hidden || extension.path === LONG_COMMANDS_PATH) &&
            !extension.path.startsWith('<'),
        )
        .map(async extension => {
          const builtIn = builtIns.find(entry =>
            extension.resolvedPath.startsWith(entry.dir + sep),
          );
          const fromPackage = extension.sourceInfo.origin === 'package';
          return {
            path: extension.resolvedPath,
            name: extensionName(
              extension.resolvedPath,
              builtIn?.name ??
                (fromPackage ? extension.sourceInfo.source : undefined),
            ),
            display:
              builtIn?.name ??
              (fromPackage
                ? extension.sourceInfo.source
                : shortPath(extension.resolvedPath)),
            // pi sets baseDir to an installed package's root.
            description:
              extension.path === LONG_COMMANDS_PATH
                ? t(
                    "Moves a command still running after 10 minutes to the background, so the session carries on and the work isn't lost.",
                  )
                : await packageDescription(
                    builtIn?.dir ??
                      (fromPackage ? extension.sourceInfo.baseDir : undefined),
                  ),
            source: sourceOf(extension.resolvedPath, extension),
            on: !disabled.has(extension.resolvedPath),
            registers: registers(extension),
            builtIn: builtIn?.name,
          };
        }),
    );
    for (const error of result.errors) {
      extensions.push({
        path: error.path,
        name: extensionName(error.path),
        display: shortPath(error.path),
        source: sourceOf(error.path),
        on: !disabled.has(error.path),
        registers: [],
        error: error.error,
        builtIn: builtInOf(error.path),
      });
    }
    const order: ExtensionSource[] = [
      'App',
      'Added',
      'Trivium',
      'Global',
      'Package',
      'Project',
      'Built-in',
      'Dev',
    ];
    extensions.sort(
      (a, b) => order.indexOf(a.source) - order.indexOf(b.source),
    );
    const skillDiagnostics = loader.getSkills().diagnostics;
    const disabledSkills = new Set(appSettings.disabledSkills);
    const skillOrder = ['App', 'Global', 'Trivium', 'Package', 'Project'];
    const skills: SkillInfo[] = loader
      .getSkills()
      .skills.map(skill => {
        const replaced = skillDiagnostics.find(
          d =>
            d.collision?.resourceType === 'skill' &&
            d.collision.winnerPath === skill.filePath,
        );
        return {
          name: skill.name,
          description: skill.description,
          path: skill.filePath,
          display: shortPath(skill.filePath),
          source: skillFiles.skillSource(
            skill,
            profile.skillDir,
            builtIns.map(entry => entry.dir),
          ),
          on: !disabledSkills.has(skill.filePath),
          manual: skill.disableModelInvocation,
          warnings: skillDiagnostics
            .filter(d => d.type === 'warning' && d.path === skill.filePath)
            .map(d => d.message),
          replaces:
            replaced?.collision && shortPath(replaced.collision.loserPath),
        };
      })
      .sort(
        (a, b) =>
          skillOrder.indexOf(a.source) - skillOrder.indexOf(b.source) ||
          a.name.localeCompare(b.name),
      );
    const lives = [...this.live.values()].filter(live => live.app === app);
    return {
      id: app,
      extensionDir: profile.extensionDir,
      projectDir,
      extensions,
      tools: profile.tools,
      skillDir: profile.skillDir,
      skills,
      prompts: loader.getPrompts().prompts.length,
      systemPrompt: profileFor(app).appendSystemPrompt,
      running: lives.filter(live => this.isRunning(live)).length,
      loaded: lives.length,
      packages: new DefaultPackageManager({
        cwd: projectDir,
        agentDir: this.agentDir,
        settingsManager,
      })
        .listConfiguredPackages()
        .filter(entry => entry.scope === 'user')
        .map(entry => entry.source),
      permissions: this.permissionsOf(app),
    };
  }

  async createSkill(app: AppId, draft: SkillDraft): Promise<AppDetails> {
    await skillFiles.createSkill(skillDir(app), draft);
    return this.describeApp(app);
  }

  async readSkill(app: AppId, path: string): Promise<string> {
    return skillFiles.readSkill(await this.skillPath(app, path));
  }

  async saveSkill(app: AppId, path: string, text: string): Promise<AppDetails> {
    await skillFiles.saveSkill(await this.skillPath(app, path), text);
    return this.describeApp(app);
  }

  async inspectSkill(app: AppId, path: string): Promise<SkillImport> {
    const found = await skillFiles.findSkill(path);
    await found.dispose();
    return {
      name: found.name,
      description: found.description,
      exists: existsSync(join(skillDir(app), found.name)),
    };
  }

  async importSkill(
    app: AppId,
    path: string,
    replace: boolean,
    trash: (path: string) => Promise<void>,
  ): Promise<AppDetails> {
    const found = await skillFiles.findSkill(path);
    try {
      await skillFiles.addSkill(
        skillDir(app),
        found,
        replace ? trash : undefined,
      );
    } finally {
      await found.dispose();
    }
    return this.describeApp(app);
  }

  /** A copy in the app's folder replaces the original in this app only, and updating its package leaves the copy alone. */
  async customizeSkill(app: AppId, path: string): Promise<AppDetails> {
    const file = await this.skillPath(app, path);
    return this.importSkill(
      app,
      basename(file) === 'SKILL.md' ? dirname(file) : file,
      false,
      async () => {},
    );
  }

  async deleteSkill(
    app: AppId,
    path: string,
    trash: (path: string) => Promise<void>,
  ): Promise<AppDetails> {
    const target = skillFiles.skillTarget(
      await this.skillPath(app, path),
      skillDir(app),
    );
    await trash(target);
    const appSettings = this.settings.app(app);
    if (appSettings.disabledSkills.includes(path)) {
      const disabledSkills = appSettings.disabledSkills.filter(
        entry => entry !== path,
      );
      await this.settings.update({
        apps: {
          ...this.settings.get().apps,
          [app]: {...appSettings, disabledSkills},
        },
      });
    }
    return this.describeApp(app);
  }

  /** Only a skill this app loads, so the renderer cannot read or write arbitrary files. */
  async skillPath(app: AppId, path: string): Promise<string> {
    const details = await this.describeApp(app);
    if (!details.skills.some(skill => skill.path === path)) {
      throw new Error(t('That skill is no longer in this mode.'));
    }
    return path;
  }

  dispose(): void {
    if (this.idleTimer) {
      clearInterval(this.idleTimer);
    }
    for (const pending of [...this.trustAnswers.values()]) {
      pending.resolve(undefined);
    }
    this.broker.cancelAll();
    for (const live of this.live.values()) {
      live.dispatcher.close();
      live.unsubscribe();
      live.tasks?.dispose();
      live.session.dispose();
    }
    this.live.clear();
  }

  private resourceLoader(
    app: AppId,
    cwd: string,
    settingsManager: SettingsManager,
    options: {
      keepDisabled?: boolean;
      factories?: InlineExtension[];
      sessionPath?: () => string;
      events?: EventBus;
    } = {},
  ): DefaultResourceLoader {
    const sessionPath = options.sessionPath ?? (() => '');
    const longCommands: InlineExtension = {
      name: LONG_COMMANDS_NAME,
      // Not replaceable: pi would let a bash that is turned off here replace it. dropClashingBuiltIns decides instead.
      builtin: true,
      factory: pi => {
        const bash = this.bashTool(cwd, settingsManager, sessionPath, end =>
          this.backgroundEnded(sessionPath(), end),
        );
        pi.registerTool(withLongCommands(bash) as ToolDefinition<any, any>);
      },
    };
    const profile = profileFor(app);
    const appSettings = this.settings.app(app);
    const builtIns = activeBuiltIns(
      app,
      appSettings.removed,
      settingsManager.getPackages(),
    );
    const extensions = [
      ...profile.extensions,
      ...builtIns.map(entry => entry.dir),
      ...appSettings.added.filter(path => existsSync(path)),
    ];
    // First, so its scripted subagent tool wins over pi-subagents' own, which registers the same name.
    if (process.env.TRIVIUM_DEV_FAUX) {
      extensions.unshift(devFaux);
    }
    const disabled = new Set(appSettings.disabled);
    const disabledSkills = new Set(appSettings.disabledSkills);
    const appendPrompt = profile.appendSystemPrompt;
    return new DefaultResourceLoader({
      cwd,
      agentDir: this.agentDir,
      settingsManager,
      eventBus: options.events,
      additionalExtensionPaths: extensions,
      appendSystemPromptOverride: appendPrompt
        ? base => [...base, appendPrompt]
        : undefined,
      extensionFactories: [
        ...builtinExtensions(),
        ...(profileInfo(app).tools.includes('bash') ? [longCommands] : []),
        ...(options.factories ?? []),
      ],
      skillsOverride: loaded =>
        skillFiles.appSkills(
          loaded,
          profile.skillDir,
          disabledSkills,
          options.keepDisabled,
        ),
      extensionsOverride: loaded => {
        // A shipped package gives way to the user's own extension with the same tools, unless that one is off here.
        const base = dropClashingBuiltIns(
          loaded,
          [...builtIns.map(entry => entry.dir), LONG_COMMANDS_PATH],
          disabled,
        );
        if (options.keepDisabled || disabled.size === 0) {
          return base;
        }
        // Extensions turned off for this app still load from pi's discovery; drop them here.
        const off = base.extensions.filter(extension =>
          disabled.has(extension.resolvedPath),
        );
        const offPaths = new Set(
          off.flatMap(extension => [extension.path, extension.resolvedPath]),
        );
        // Providers an extension registered while loading are queued separately; drop those too.
        base.runtime.pendingProviderRegistrations =
          base.runtime.pendingProviderRegistrations.filter(
            registration => !offPaths.has(registration.extensionPath),
          );
        return {
          ...base,
          extensions: base.extensions.filter(
            extension => !offPaths.has(extension.resolvedPath),
          ),
          errors: base.errors.filter(error => !disabled.has(error.path)),
        };
      },
    });
  }

  /** pi's bash tool, running commands so the processes they leave show as services. */
  private bashTool(
    cwd: string,
    settingsManager: SettingsManager,
    sessionPath: () => string,
    onBackgroundEnd?: (end: BackgroundEnd) => void,
  ) {
    const shell = {
      shellPath: settingsManager.getShellPath(),
      commandPrefix: settingsManager.getShellCommandPrefix(),
    };
    return createBashToolDefinition(cwd, {
      ...shell,
      operations: this.services.bashOperations(sessionPath, {
        ...shell,
        onBackgroundEnd,
      }),
    });
  }

  /** Tracks what a session changes, by its id. */
  private trackChanges(id: string, cwd: string): ChangeTracker {
    return new ChangeTracker(
      join(triviumDir, 'changes', `${id}.json`),
      cwd,
      () =>
        this.notice(
          t(
            'This folder is too large to track what commands change. Edits are still tracked.',
          ),
          'info',
        ),
    );
  }

  /** Loads a session on an agent other than pi, starting it at once for a new one. What only pi has stays empty. */
  private startOnAgent(
    app: AppId,
    manager: SessionManager,
    agentId: string,
    chosen?: {model: string; thinkingLevel?: string},
  ): Live {
    if (!this.agents) {
      throw new Error(t('This session no longer exists.'));
    }
    const path = manager.getSessionFile() ?? `memory:${randomUUID()}`;
    const cwd = manager.getCwd();
    const changes = this.trackChanges(manager.getSessionId(), cwd);
    const ui = createUiContext(
      this.broker,
      () => path,
      () => {},
    );
    const session = new AcpSession(
      {
        agents: this.agents,
        ask: (question, answers, signal) =>
          ui.select(question, answers, {signal}),
        beforeRun: () => changes.beforeCommand(),
        changed: () => void this.emitView(live).catch(() => {}),
        counted: () => this.emitStatusOf(live),
        failed: error => this.failed(error),
        nameOf: agent => this.nameOf(agent),
        keepRecord: () =>
          writeRecord(
            manager.getSessionId(),
            branchMessages(manager.getBranch()),
          ),
      },
      agentId,
      manager,
      chosen,
    );
    const live: Live = {
      events: createEventBus(),
      handoffs: new HandoffCache({trees: [], temp: []}),
      background: new BackgroundRuns({
        openWindow: () => Promise.resolve(),
        closeWindow: () => Promise.resolve(),
        writerOf: () => undefined,
        onChange: () => {},
      }),
      agentWatch: new AgentCountWatch(),
      handoffSeen: new Set(),
      path,
      app,
      cwd,
      session,
      tracker: new RunTracker(
        branchMessages(manager.getBranch()),
        this.thumbnail,
        path,
      ),
      changes,
      running: false,
      compacting: false,
      holds: 0,
      dispatcher: session,
      unread: false,
      unsubscribe: session.subscribe(event => this.onEvent(live, event)),
      sentRuns: 0,
      lastActive: Date.now(),
      runsStarted: 0,
      goalChanged: () => {},
    };
    live.sentRuns = live.tracker.length;
    this.live.set(path, live);
    if (chosen) {
      session.prepare();
    }
    return live;
  }

  private async start(
    app: AppId,
    cwd: string,
    sessionManager: SessionManager,
    initial?: Pick<CreateAgentSessionOptions, 'model' | 'thinkingLevel'>,
  ): Promise<Live> {
    const profile = profileFor(app);
    // What the extension may write for this session: its session folder, the temp root and the project's .pi folder.
    const handoffs = new HandoffCache(
      handoffRoots({
        agentDir: this.agentDir,
        cwd,
        sessionFile: sessionManager.getSessionFile(),
      }),
    );
    const history = branchMessages(sessionManager.getBranch());
    for (const message of history) {
      if (message.role === 'toolResult' || message.role === 'custom') {
        await handoffs.capture(message.details);
      }
    }
    let sessionPath = '';
    // Untrusted until the reload hook below decides: project settings must not apply before that.
    const settingsManager = SettingsManager.create(cwd, this.agentDir, {
      projectTrusted: false,
    });
    const changes = this.trackChanges(sessionManager.getSessionId(), cwd);
    /** The command of a shell call that may change files, which is one that does more than read. */
    const changing = (event: {toolName: string; input: unknown}) => {
      const command = (event.input as {command?: unknown}).command;
      return (
        (event.toolName === 'bash' || event.toolName === 'powershell') &&
        typeof command === 'string' &&
        !onlyReads(command)
      );
    };
    const emitChanges = async () => {
      const live = this.live.get(sessionPath);
      if (live) {
        await this.emitChanges(live);
      }
    };
    // Background launches: whether each still runs, and the window in which its edits count as this session's.
    const background = new BackgroundRuns({
      closeWindow: async () => {
        if (await changes.afterSubagents()) {
          await emitChanges().catch(() => {});
        }
      },
      openWindow: () => changes.beforeSubagents(),
      writerOf: input => writerOf('subagent', input, cwd),
      onChange: () => {
        const live = this.live.get(sessionPath);
        if (!live) {
          return;
        }
        void this.emitView(live).catch(() => {});
        this.noteAgents(live);
      },
    });
    const events = createEventBus();
    await this.goals.loaded(sessionManager.getSessionId());
    const goal = goalExtension({
      get: () => this.goals.get(sessionManager.getSessionId()),
      set: next => {
        const live = this.live.get(sessionPath);
        if (live) {
          this.changeGoal(live, next);
        }
      },
      hold: () => {
        const live = this.live.get(sessionPath);
        return (
          live &&
          (this.goalWaiting(live) ??
            // What pi has queued goes into this run, and what the window has, into the next.
            (this.hasQueued(live) || this.queuedIn.has(live.path)
              ? 'queued'
              : undefined))
        );
      },
    });
    const {agents} = this;
    const tasks =
      app === 'code' && !isChat(cwd) && agents
        ? new AgentTasks({
            agents,
            sessionFile: () => sessionPath,
            permission: () => this.permissionMode(),
            ask: (question, answers, signal) =>
              createUiContext(
                this.broker,
                () => sessionPath,
                () => {},
              ).select(question, answers, {signal}),
            failed: error => this.failed(error),
            left: (id, agent) =>
              background.detached(id, Number.POSITIVE_INFINITY, agent),
            moved: () => {
              const live = this.live.get(sessionPath);
              if (live) {
                this.noteTasks(live);
              }
            },
            ended: (child, told) =>
              void this.taskEnded(sessionPath, child, told).catch(
                (error: unknown) => this.failed(error),
              ),
          })
        : undefined;
    const resourceLoader = this.resourceLoader(app, cwd, settingsManager, {
      events,
      sessionPath: () => sessionPath,
      factories: [
        ...(app === 'code' && !isChat(cwd)
          ? [
              {
                name: 'writer-lock',
                factory: writerLock({
                  orchestrator: () =>
                    this.workModes.get(sessionManager.getSessionId()) ===
                    'orchestrator',
                  permission: () => this.permissionMode(),
                  background,
                  changing,
                }),
              },
            ]
          : []),
        pi => {
          // Record each file before the agent first changes it, for the Changes panel.
          pi.on('tool_call', async event => {
            const target = (event.input as {path?: unknown}).path;
            if (
              (event.toolName === 'edit' || event.toolName === 'write') &&
              typeof target === 'string'
            ) {
              await changes.capture(target);
            }
          });
        },
        ...(app === 'code'
          ? [
              {
                name: 'permissions',
                factory: permissionGate(() => this.permissionMode()),
              },
            ]
          : []),
        ...(app === 'code' && !isChat(cwd)
          ? [
              {
                name: 'work-mode',
                factory: workModeExtension(() =>
                  this.workModes.get(sessionManager.getSessionId()),
                ),
              },
            ]
          : []),
        ...(app === 'code' ? [{name: 'goal', factory: goal.factory}] : []),
        ...(app === 'code' && !isChat(cwd) && this.launchTool
          ? [
              {
                name: 'launch',
                factory: launchTool(
                  () => this.launchTool,
                  () => sessionPath,
                ),
              },
            ]
          : []),
        // Only in a chat: which agents Trivium has is no project's business, nor that of the files in one.
        ...(app === 'code' && isChat(cwd) && this.agents
          ? [{name: 'agents', factory: agentTool(this.agents)}]
          : []),
        ...(agents && tasks
          ? [
              {
                name: 'agent-tasks',
                factory: agentTaskTool(tasks, () => agents.list()),
              },
            ]
          : []),
        ...(app === 'code' && this.browser
          ? [
              {
                name: 'browser',
                factory: browserTool(
                  () => this.browser?.(),
                  () => sessionPath,
                  this.credentials,
                ),
              },
            ]
          : []),
        ...(app === 'code'
          ? [
              {
                name: 'design',
                factory: designTool({
                  dir: () => sessionDesigns(sessionManager.getSessionId()),
                  show: file =>
                    this.emit({type: 'canvas_show', path: sessionPath, file}),
                  ask: async (question, signal) => {
                    const answer = await this.broker.ask(
                      sessionPath,
                      {kind: 'design', ...question},
                      {signal},
                    );
                    return answer &&
                      ('board' in answer ||
                        'change' in answer ||
                        'youPick' in answer)
                      ? answer
                      : undefined;
                  },
                }),
              },
            ]
          : []),
        // After the gate, so the project is snapshotted only for a command that was allowed to run.
        delegationHooks({
          app,
          changes,
          handoffs,
          background,
          changing,
          afterSubagents: () => changes.afterSubagents(),
          onChanges: emitChanges,
          onNotice: async () => {
            const live = this.live.get(sessionPath);
            if (!live) {
              return;
            }
            await this.emitChanges(live);
            await this.emitView(live);
            // The sidebar counts this session's agents too, also while it is not on screen.
            this.noteAgents(live);
          },
        }),
      ],
    });
    // Global extensions load first; project resources only once the project is trusted.
    await resourceLoader.reload({
      resolveProjectTrust: () => this.projectTrusted(cwd, true),
    });
    // An extension's bash wins, long-commands' included, so this one runs only with that extension off.
    const ownBash = resourceLoader
      .getExtensions()
      .extensions.some(extension => extension.tools.has('bash'));
    const customTools =
      profileInfo(app).tools.includes('bash') && !ownBash
        ? [
            this.bashTool(
              cwd,
              settingsManager,
              () => sessionPath,
            ) as ToolDefinition<any, any>,
          ]
        : undefined;
    const {session} = await createAgentSession({
      cwd,
      agentDir: this.agentDir,
      modelRuntime: this.modelRuntime,
      settingsManager,
      resourceLoader,
      sessionManager,
      tools: profile.tools,
      customTools,
      ...initial,
    });
    const path = session.sessionFile ?? `memory:${randomUUID()}`;
    sessionPath = path;
    const live: Live = {
      events,
      handoffs,
      background,
      agentWatch: new AgentCountWatch(),
      handoffSeen: new Set(),
      path,
      app,
      cwd,
      session,
      // The whole branch rather than session.messages, so messages from before a compaction still show.
      tracker: new RunTracker(
        branchMessages(sessionManager.getBranch()),
        this.thumbnail,
        sessionManager.getSessionFile() ?? path,
      ),
      tasks,
      changes,
      running: false,
      compacting: false,
      // Until its extensions are ready.
      holds: 1,
      dispatcher: new Dispatcher(session, error => {
        this.failed(error);
        this.emitStatusOf(live);
      }),
      unread: false,
      unsubscribe: () => {},
      sentRuns: 0,
      lastActive: Date.now(),
      runsStarted: 0,
      goalChanged: goal.changed,
    };
    live.sentRuns = live.tracker.length;
    this.live.set(path, live);
    // Before the extensions are bound: one can start a run as soon as its session starts.
    const unsubscribe = session.subscribe(event => this.onEvent(live, event));
    let release = () => {};
    live.unsubscribe = () => {
      unsubscribe();
      release();
    };
    release = await bindWithChildGate({
      app,
      sessionId: session.sessionId,
      gatePath: this.childGate,
      bind: async () => {
        // Launches in the history whose result never arrived: read their status, never reopen a Changes window.
        await background.restore(live.tracker.all());
        await session.bindExtensions({
          uiContext: createUiContext(
            this.broker,
            () => path,
            (message, level) => this.extensionNotice(message, level),
          ),
          mode: 'rpc',
          onError: error => {
            // What a closed session's extensions still try does not matter any more.
            if (!this.isCurrent(live)) {
              return;
            }
            this.notice(`${error.extensionPath}: ${error.error}`, 'error');
            // It may be a run the extension asked for that could not start.
            this.emitStatusOf(live);
          },
        });
      },
      undo: () => {
        if (!this.isCurrent(live)) {
          return;
        }
        live.dispatcher.close();
        unsubscribe();
        background.dispose();
        this.live.delete(path);
        session.dispose();
      },
    });
    this.followTasks(tasks, session, history);
    live.holds--;
    if (!this.isCurrent(live)) {
      // Deleted meanwhile.
      release();
      this.requireCurrent(live);
    }
    return live;
  }

  /** Has the main agent hear, with the user's next message, how tasks ended that it still counts on. */
  private followTasks(
    tasks: AgentTasks | undefined,
    session: AgentSession,
    messages: AgentMessage[],
  ): void {
    for (const child of tasks?.follow(messages) ?? []) {
      const {message, options} = taskMessage(child, true);
      void session
        .sendCustomMessage(message, options)
        .catch((error: unknown) => this.failed(error));
    }
  }

  /** Tells a session that a task it left with another agent has ended, unless its main agent stopped that itself. */
  private async taskEnded(
    path: string,
    child: SubagentChild,
    told: boolean,
  ): Promise<void> {
    const live = this.live.get(path);
    if (!live || live.session instanceof AcpSession || !child.runId) {
      return;
    }
    const {session} = live;
    const {message, options} = taskMessage(child);
    const tell = () => {
      if (told) {
        return;
      }
      void session
        .sendCustomMessage(message, options)
        .catch((error: unknown) => {
          this.failed(error);
          this.emitStatusOf(live);
        });
    };
    // One the user stopped is written down at once, as their next message may already be on its way.
    if (!options.triggerTurn) {
      tell();
    }
    const how =
      child.status === 'done'
        ? 'completed'
        : child.status === 'error'
          ? 'failed'
          : 'stopped';
    // What it changed is the session's, which is looked up before the main agent goes on and changes more.
    await this.holding(live, () =>
      live.background.finished(
        [child.runId],
        new Map([[child.runId ?? '', how]]),
      ),
    );
    if (!this.isCurrent(live)) {
      return;
    }
    this.scheduleGit(live);
    if (options.triggerTurn) {
      tell();
    }
    await this.emitView(live);
    this.noteAgents(live);
    // One the user stopped starts no run, and a goal may be waiting for it.
    this.goalAtRest(live, 'interrupted');
  }

  /** Tells a session that a command it left in the background has ended. */
  private backgroundEnded(path: string, end: BackgroundEnd): void {
    const live = this.live.get(path);
    if (!live || live.session instanceof AcpSession) {
      return;
    }
    // It may have changed files, committed or switched branches. The user may have edited some of them meanwhile.
    this.scheduleGit(live);
    if (!onlyReads(end.command)) {
      void live.changes
        .afterBackground()
        .then(changed => (changed ? this.emitChanges(live) : undefined))
        .catch(() => {});
    }
    const {message, options} = endedMessage(end);
    void live.session
      .sendCustomMessage(message, options)
      .catch((error: unknown) => {
        this.failed(error);
        this.emitStatusOf(live);
      });
    // One the user stopped starts no run, and a goal may be waiting for it.
    this.goalAtRest(live, 'interrupted');
  }

  private onEvent(live: Live, event: AgentSessionEvent): void {
    live.lastActive = Date.now();
    if (event.type === 'agent_settled') {
      this.onSettled(live, event);
      return;
    }
    if (event.type === 'message_start' && event.message.role === 'user') {
      this.noteHandover(live);
    }
    // Before the tracker, so the finished reply it shows carries its first token's time.
    this.timeFirstToken(live, event);
    if (live.tracker.apply(event)) {
      this.scheduleFlush(live, event.type === 'message_start');
    }
    if (
      (event.type === 'tool_execution_start' ||
        event.type === 'tool_execution_update' ||
        event.type === 'tool_execution_end') &&
      (event.toolName === 'subagent' ||
        event.toolName === AGENT_TASK_TOOL ||
        event.toolName === SUPERVISOR_TOOL)
    ) {
      this.noteAgents(live);
    }
    if (
      event.type === 'tool_execution_update' &&
      event.toolName === 'subagent'
    ) {
      const details = (
        event.partialResult as
          {details?: {parallelHandoff?: {path?: unknown}}} | undefined
      )?.details;
      const path = details?.parallelHandoff?.path;
      if (typeof path === 'string' && !live.handoffSeen.has(path)) {
        live.handoffSeen.add(path);
        // Pending manifests carry lane/worktree identities. Read once at launch, then again at completion.
        void live.handoffs.capture(details).then(() => this.flush(live));
      }
    }
    switch (event.type) {
      case 'agent_start':
        live.running = true;
        live.runsStarted++;
        live.suggestion = undefined;
        this.emitStatus(live);
        this.scheduleList();
        break;
      case 'tool_execution_end':
        if (live.session instanceof AcpSession) {
          if (!READING_TOOLS.has(event.toolName)) {
            this.recordEdits(live, live.session);
          }
        } else if (event.toolName === 'edit' || event.toolName === 'write') {
          void this.emitChanges(live).catch((error: unknown) =>
            this.notice(String(error), 'error'),
          );
        } else if (event.toolName === 'bash') {
          // A command can change files, commit or switch branches.
          this.scheduleGit(live);
        }
        break;
      case 'compaction_start':
        live.compacting = true;
        this.emitStatus(live);
        break;
      case 'compaction_end':
        live.compacting = false;
        this.emitStatus(live);
        if (event.errorMessage) {
          this.notice(event.errorMessage, 'error');
        } else if (event.result) {
          this.notice(t('Conversation compacted'), 'info');
        }
        break;
      case 'message_start':
        if (event.message.role === 'user') {
          this.nameSession(live);
        }
        break;
      case 'queue_update':
      case 'message_end':
        this.emitStatus(live);
        break;
      case 'session_info_changed':
        this.emitStatus(live);
        this.scheduleList();
        break;
    }
  }

  /** Writes down that pi took over from another agent, in front of the first message it gets since. */
  private noteHandover(live: Live): void {
    if (live.session instanceof AcpSession) {
      return;
    }
    const handover = this.handoverOf(live);
    if (handover) {
      const entry = {handover, next: true};
      live.session.sessionManager.appendCustomEntry(HANDOVER, entry);
      live.tracker.apply({
        type: 'message_start',
        message: handoverMessage(entry),
      });
    }
  }

  /** Lists what another agent has changed by now, which only a look at the whole project tells. */
  private recordEdits(live: Live, session: AcpSession): void {
    void live.changes
      .afterEdits(session.edited())
      .then(() => this.emitChanges(live))
      .catch((error: unknown) => this.failed(error));
  }

  /**
   * The window sends its next queued message once it hears the session is idle, so that goes out first and nothing
   * else here may stop it. An error thrown into pi would also strand what extensions asked for at the run's end.
   */
  private onSettled(live: Live, event: AgentSessionEvent): void {
    live.running = false;
    live.unread = !this.viewing.has(live.path);
    this.emitStatus(live);
    const parts = [
      () => void live.tracker.apply(event),
      () => this.onDone(live.path, this.titleFor(live)),
      () => this.flush(live),
      () => this.suggestNext(live),
    ];
    for (const part of parts) {
      try {
        part();
      } catch (error) {
        this.failed(error);
      }
    }
    this.scheduleList();
    this.scheduleGit(live);
    if (live.session instanceof AcpSession) {
      this.recordEdits(live, live.session);
    }
    this.goalAtRest(live, 'interrupted');
  }

  /**
   * pi saves how long each reply took but not when its first token came, so it is noted here on the reply before pi
   * saves it: listeners hear message_end before the session file is written. The usage page reads it back.
   */
  private timeFirstToken(live: Live, event: AgentSessionEvent): void {
    if (event.type === 'message_start' && event.message.role === 'assistant') {
      live.firstTokenAt = undefined;
    } else if (
      event.type === 'message_update' &&
      event.message.role === 'assistant'
    ) {
      if (event.assistantMessageEvent.type.endsWith('_delta')) {
        live.firstTokenAt ??= Date.now();
      }
    } else if (
      event.type === 'message_end' &&
      event.message.role === 'assistant'
    ) {
      const message = event.message as typeof event.message & {
        firstTokenMs?: number;
      };
      if (
        live.firstTokenAt !== undefined &&
        message.firstTokenMs === undefined
      ) {
        message.firstTokenMs = Math.max(
          0,
          live.firstTokenAt - message.timestamp,
        );
      }
      live.firstTokenAt = undefined;
    }
  }

  private scheduleFlush(live: Live, immediate: boolean): void {
    if (immediate) {
      this.flush(live);
      return;
    }
    live.flushTimer ??= setTimeout(() => this.flush(live), FLUSH_MS);
  }

  private flush(live: Live): void {
    if (live.flushTimer) {
      clearTimeout(live.flushTimer);
    }
    live.flushTimer = undefined;
    if (!this.isCurrent(live)) {
      return;
    }
    const current = live.tracker.current();
    if (!current) {
      return;
    }
    this.decorate(live, [current.run]);
    // A run that started since the last flush means earlier runs may have changed too.
    if (current.index > live.sentRuns) {
      const all = this.decorate(live, live.tracker.all());
      for (let index = live.sentRuns; index < all.length; index++) {
        this.emit({
          type: 'run',
          path: live.path,
          rev: ++this.rev,
          index,
          run: all[index],
        });
      }
    } else {
      this.emit({
        type: 'run',
        path: live.path,
        rev: ++this.rev,
        index: current.index,
        run: current.run,
      });
    }
    live.sentRuns = current.index;
  }

  private scheduleList(): void {
    if (this.listTimer) {
      return;
    }
    this.listTimer = setTimeout(() => {
      this.listTimer = undefined;
      void this.listSessions()
        .then(sessions => this.emit({type: 'sessions', sessions}))
        .catch((error: unknown) => this.notice(String(error), 'error'));
    }, 150);
  }

  /**
   * Whether a run is going, including while pi prepares one, which it compacts for and asks extensions about before
   * agent_start, and while extensions hear that one settled.
   */
  private isRunning(live: Live): boolean {
    return live.running || live.session.isStreaming;
  }

  private goalStatus(live: Live): Pick<SessionView, 'goal' | 'goalWaiting'> {
    const goal = this.goalOf(live);
    if (goal?.status !== 'active') {
      return {goal, goalWaiting: undefined};
    }
    const waiting = this.goalWaiting(live);
    return {
      goal,
      // A run that is going is work on the goal, though not one that plans.
      goalWaiting:
        waiting === 'background' && this.isRunning(live) ? undefined : waiting,
    };
  }

  private status(live: Live): SessionStatus {
    return {
      path: live.path,
      rev: ++this.rev,
      running: this.isRunning(live),
      compacting: live.compacting,
      context: this.contextOf(live),
      queue: this.queueOf(live),
      title: this.titleFor(live),
      suggestion: live.suggestion,
      ...this.goalStatus(live),
      handover: this.isRunning(live) ? undefined : this.handoverOf(live),
    };
  }

  private emitStatus(live: Live): void {
    this.emit({type: 'status', ...this.status(live)});
  }

  /** After something that can fail long after it began, when the session may have been unloaded. */
  private emitStatusOf(live: Live): void {
    if (this.isCurrent(live)) {
      this.emitStatus(live);
    }
  }

  private view(live: Live, changes: FileChange[]): SessionView {
    const {session} = live;
    live.sentRuns = Math.max(0, live.tracker.length - 1);
    return {
      path: live.path,
      id: session.sessionId,
      cwd: live.cwd,
      chat: isChat(live.cwd),
      app: live.app,
      title: this.titleFor(live),
      runs: this.decorate(live, live.tracker.all()),
      rev: ++this.rev,
      running: this.isRunning(live),
      compacting: live.compacting,
      agent: session instanceof AcpSession ? session.agentInfo : undefined,
      // pi uses an "unknown" placeholder when no model is configured; show that as no model.
      model:
        session instanceof AcpSession
          ? session.modelKey
          : session.model && session.model.provider !== 'unknown'
            ? `${session.model.provider}/${session.model.id}`
            : undefined,
      thinkingLevel: session.thinkingLevel,
      context: this.contextOf(live),
      queue: this.queueOf(live),
      changes,
      suggestion: live.suggestion,
      ...this.goalStatus(live),
      handover: this.isRunning(live) ? undefined : this.handoverOf(live),
      // Another agent has its own modes instead of these.
      ...(session instanceof AcpSession
        ? {}
        : {permissions: this.permissionsOf(live.app)}),
      ...(live.app === 'code' &&
      !isChat(live.cwd) &&
      !(session instanceof AcpSession)
        ? {workMode: this.workModes.get(session.sessionId)}
        : {}),
    };
  }

  private permissionMode() {
    return this.settings.get().permissionMode ?? DEFAULT_PERMISSION_MODE;
  }

  /** Sets Code's permission mode. A goal waits while it is Plan mode, and is the user's to resume after it. */
  async setPermissionMode(permissionMode: PermissionModeId): Promise<void> {
    await this.settings.update({permissionMode});
    for (const live of this.live.values()) {
      if (this.goalOf(live)?.status === 'active') {
        this.emitStatus(live);
        this.goalAtRest(live, 'interrupted');
      }
    }
  }

  /** Code's sessions run behind the permission gate; the other apps have no bash and keep pi's own behavior. */
  private permissionsOf(app: AppId): PermissionSettings | undefined {
    return app === 'code' ? {level: this.permissionMode()} : undefined;
  }

  private titleFor(live: Live): string {
    return live.session.sessionName ?? titleOf(live.tracker.all()[0]?.prompt);
  }

  private queueOf(live: Live): QueueInfo {
    if (live.session instanceof AcpSession) {
      return {steering: [], followUp: []};
    }
    return {
      steering: [...live.session.getSteeringMessages()],
      followUp: [...live.session.getFollowUpMessages()],
    };
  }

  private contextOf(live: Live): ContextInfo | undefined {
    const {session} = live;
    if (session instanceof AcpSession) {
      return session.context;
    }
    const usage = session.getContextUsage();
    if (!usage) {
      return undefined;
    }
    const active = new Set(session.getActiveToolNames());
    const tools = session
      .getAllTools()
      .filter(tool => active.has(tool.name))
      .map(tool => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      }));
    // Roughly four characters per token: good enough for a breakdown, not for billing.
    const systemTokens = Math.ceil(
      (session.systemPrompt.length + JSON.stringify(tools).length) / 4,
    );
    const compaction = session.settingsManager.getCompactionSettings(
      session.model,
    );
    return {
      tokens: usage.tokens,
      window: usage.contextWindow,
      systemTokens,
      compactAt: compaction.enabled
        ? Math.round(
            ((usage.contextWindow - compaction.reserveTokens) /
              usage.contextWindow) *
              100,
          )
        : null,
    };
  }

  private failed(error: unknown): void {
    this.notice(
      error instanceof Error ? error.message : String(error),
      'error',
    );
  }

  private notice(message: string, level: 'info' | 'warning' | 'error'): void {
    this.emit({type: 'notice', notice: {id: randomUUID(), message, level}});
  }

  /** Errors always show; an extension repeating the same info or warning in every session shows it once. */
  private extensionNotice(
    message: string,
    level: 'info' | 'warning' | 'error',
  ): void {
    if (level !== 'error') {
      if (this.extensionNotices.has(message)) {
        return;
      }
      this.extensionNotices.add(message);
    }
    this.notice(message, level);
  }

  /** Whether this is the instance of its session that is loaded. Work on one unloaded meanwhile says nothing about the next. */
  private isCurrent(live: Live): boolean {
    return this.live.get(live.path) === live;
  }

  private requireCurrent(live: Live): void {
    if (!this.isCurrent(live)) {
      throw new Error(t('This session is not open.'));
    }
  }

  private require(path: string): Live {
    const live = this.live.get(path);
    if (!live) {
      throw new Error(t('This session is not open.'));
    }
    return live;
  }

  /** One save at a time, as they share a temporary file: sessions that waited for the same answer go on at once. */
  private saveIndex(): Promise<void> {
    const contents = JSON.stringify(this.appIndex, null, 2);
    this.savingIndex = this.savingIndex
      .catch(() => {})
      .then(async () => {
        const tmp = `${this.indexFile}.tmp`;
        await writeFile(tmp, contents, {mode: 0o600});
        await rename(tmp, this.indexFile);
      });
    return this.savingIndex;
  }
}

/** The objective of a goal as the user wrote it, which goes out as their message and must not run a command. */
function objectiveOf(text: string): string {
  const objective = text.trim();
  if (!objective) {
    throw new Error(t('Say what to work toward: /goal <objective>'));
  }
  if (objective.startsWith('/')) {
    throw new Error(t("A goal can't start with “/”."));
  }
  return objective;
}

/** Why a short request can't be made: there is no model to ask, or only another agent's, which can't be. */
function noModel(onAgent: boolean): Error {
  return new Error(
    onAgent
      ? t('Pick a helper model in Settings → Agent first.')
      : t('Pick a model for this session first.'),
  );
}

/** What git said when it refused, without the command line Node puts in front of it. */
function gitError(error: unknown): string {
  const stderr = (error as {stderr?: unknown}).stderr;
  const text = typeof stderr === 'string' ? stderr.trim() : '';
  if (text) {
    return text
      .replace(/^(error|fatal|hint): /gm, '')
      .split(/\r?\n/)
      .slice(0, 6)
      .join('\n');
  }
  return error instanceof Error ? error.message : String(error);
}

/** The files and images a message carried, each once: images sent without a tag are named Image. */
function filesToEdit(content: unknown): MessageFile[] {
  const {files} = messageFiles(content);
  const tagged = files.filter(file => file.image).length;
  const untagged = attachmentsOf(content)
    .images.slice(tagged)
    .map((image): MessageFile => ({label: 'Image', image}));
  return [...files, ...untagged];
}
