// Types shared by the main process, the preload bridge and the renderer.

import type {
  AgentConfig,
  AgentInfo,
  AgentInput,
  RegistryAgent,
  SessionAgent,
} from './acp-agents.ts';
import type {DroppedFile} from './bridge.ts';
import type {GoalUpdate, GoalWaiting, SessionGoal} from './goals.ts';
import type {Language} from './i18n.ts';
import type {PermissionModeId} from './permissions.ts';
import type {Theme} from './theme-colors.ts';
import type {ThemeState} from './theme-file.ts';

export type {DroppedFile} from './bridge.ts';

/**
 * Code is Trivium's one mode. Its id stays in what Trivium saves, such as settings.apps.code, the session index
 * and ~/.trivium/apps/code, where Research and Write once had their own.
 */
export type AppId = 'code';

export interface SessionSummary {
  agents?: {running: number; waiting: number};
  needsYou?: boolean;
  path: string;
  id: string;
  cwd: string;
  title: string;
  app: AppId;
  created: number;
  /** When its latest message was written. */
  modified: number;
  messageCount: number;
  running: boolean;
  unread: boolean;
  /** How its last run ended, while the session is loaded and nothing runs. */
  ended?: Exclude<Run['status'], 'running'>;
  /** Started without a project, in Trivium's own chats folder. */
  chat: boolean;
  /** Out of the sidebar, in the Archived panel. */
  archived: boolean;
}

export interface ModelOption {
  key: string;
  provider: string;
  id: string;
  name: string;
  reasoning: boolean;
  thinkingLevels: string[];
  /** The model accepts images. */
  images: boolean;
  /** The other agent that runs it, by id. Unset for pi's models. */
  agent?: string;
  /** That agent's own names for its thinking levels, and the level it starts with. */
  levelNames?: Record<string, string>;
  defaultLevel?: string;
}

/** The most bytes of text an attached file or a mention can be. More would crowd out the conversation. */
export const MAX_ATTACHED_TEXT = 1024 * 1024;

/** An attachment waiting in the message box. Its content stays in the main process until sent. */
export interface AttachmentInfo {
  id: string;
  name: string;
  kind: 'image' | 'file';
  size: number;
  /** A data URL, for images. */
  preview?: string;
  /** Something worth knowing, such as "Resized to 1568×1045". */
  note?: string;
}

/** A project asking to load its own .pi settings and resources. */
export interface TrustRequest {
  id: string;
  cwd: string;
  /** What the project's .pi folder contains, such as "extensions" or "mcp.json". */
  resources: string[];
}

export type TrustChoice = 'trust' | 'once' | 'never';

export type StepStatus = 'running' | 'done' | 'error';

/** An image in the transcript. `id` fetches the full image from the session; `thumb` is a small data URL preview. */
export interface TranscriptImage {
  id: string;
  name: string;
  mimeType: string;
  thumb?: string;
}

export interface Step {
  id: string;
  tool: string;
  target: string;
  meta: string;
  tone: 'plain' | 'add' | 'error';
  status: StepStatus;
  startedAt?: number;
  durationMs?: number;
  /** Full thinking or commentary text, before the collapsed preview is shortened. */
  content?: string;
  /** Serialized tool arguments and available text output for the expanded step. */
  input?: string;
  output?: string;
  /** What a finished edit changed, with the unchanged lines around it. */
  diff?: DiffLine[];
  /** Images the tool returned, such as a read of a PNG. */
  images?: TranscriptImage[];
  /** Last lines of live output, shown for a running bash step. */
  tail?: string;
  /** The child agents a subagent step started, and what each is doing or did. */
  subagent?: Subagent;
  /** The main agent's answer to a subagent's question: which request it names, and whether it got there. */
  reply?: {request: string; message: string};
  /** The canvas a design step drew, to open again in Preview. */
  canvas?: string;
}

/** One child agent started by the subagent tool. */
export interface SubagentChild {
  /** A background child that stopped running without its result reaching this session. */
  unreported?: boolean;
  /** Not started because its run waits for a slot: pi-subagents reports the whole workflow as queued. */
  queued?: boolean;
  /** The tool it was using when it failed, as pi-subagents reports it. */
  failedTool?: string;
  /** It timed out or stopped with only part of its output written. */
  outputPartial?: boolean;
  childId?: string;
  /** A workflow child's own run, which its handoff manifest belongs to; or a detached child's. */
  runId?: string;
  /**
   * Its call ended while it works on, in this process, until its completion notice: it asked the main agent something,
   * or it is another agent with a task in the background. Its status is then the host's: running while there is
   * evidence of life.
   */
  detached?: boolean;
  /** When it began (epoch milliseconds), while it works on after its call and this keeps up with what it does. */
  liveSince?: number;
  role?: 'mutation' | 'review' | 'scout' | 'gate';
  worktree?: boolean;
  timedOut?: boolean;
  waitingOn?: 'main';
  inputTokens?: number;
  outputTokens?: number;
  handoff?: ChildHandoff;
  agent: string;
  /** What it was asked to do. */
  task: string;
  /** The workflow's name for it, which tells apart children of the same agent, such as "tests". */
  label?: string;
  status: StepStatus | 'pending' | 'stopped';
  /** The tool it is using now, such as { tool: "read", target: "src/auth.ts" }. */
  current?: {tool: string; target: string};
  /** Its latest tool calls, oldest first; `endMs` is when each one ended (epoch milliseconds), when reported. */
  steps: {
    tool: string;
    target: string;
    endMs?: number;
    input?: string;
    output?: string;
    status?: StepStatus;
  }[];
  tools: number;
  tokens?: number;
  durationMs?: number;
  model?: string;
  context?: 'fresh' | 'fork';
  /** Its answer, once it finishes. */
  output?: string;
  error?: string;
  /**
   * The pi session file it writes, which holds its whole conversation: opened beside the thread or
   * in a window of its own. It may not exist until the child starts.
   */
  sessionFile?: string;
}

/** What a background run is doing, from its status file; `gone` means there is no evidence it is still running. */
export type BackgroundState = 'running' | 'done' | 'error' | 'stopped' | 'gone';

export interface Subagent {
  asyncId?: string;
  /** The extension's folder for a background run, where its status file is. */
  asyncDir?: string;
  /** Set by the host for a background launch: whether its run is still going, and how it ended. */
  backgroundState?: BackgroundState;
  preflight?: {lanes: SubagentLane[]};
  phases?: string[];
  handoffPath?: string;
  keptWorktrees?: {path: string; branch: string; reason: string}[];
  budgetExhausted?: boolean;
  children: SubagentChild[];
  /** Started in the background: the step ends at launch, and the result arrives later as its own run. */
  background: boolean;
}

export interface SubagentLane {
  key: string;
  mode?: 'mutation' | 'review' | 'scout' | 'gate';
  claims?: string[];
  decision?: string;
  expectedOutput?: string;
  independence?: string;
}

export interface ChildHandoff {
  id: string;
  path: string;
  branch: string;
  changed: boolean;
  filesChanged: number;
  insertions: number;
  deletions: number;
  error?: string;
  files: string[];
}

export interface ChildPatchFile extends GitDiff {
  file: string;
}

/** A background subagent's result or a background command's end, which starts a run of its own instead of a user message. */
export interface SubagentNotice {
  runId?: string;
  runIds?: string[];
  agent: string;
  /** The command, when this is one rather than a subagent. */
  command?: string;
  /** "waiting" is a subagent's question to the main agent, which is the one to answer it. */
  status: 'completed' | 'failed' | 'paused' | 'stopped' | 'waiting';
  /** Set for a question: the request a reply names, and the child that waits for it. */
  request?: {id: string; runId: string; childIndex: number};
  durationMs?: number;
  /** The child's result, as pi-subagents previewed it. */
  text: string;
  /** The child's session file, when the notice names one. */
  sessionFile?: string;
}

/** A subagent's own conversation, read from its session file, and what the parent session last heard of it. */
/** A subagent's window: whose session, which file, its title, and the parent's project and title. */
export interface SubagentWindowInput {
  parent: string;
  file: string;
  title: string;
  crumb?: string;
}

export interface SubagentSession {
  runs: Run[];
  /** The file isn't there yet: the child hasn't started writing it. */
  missing: boolean;
  /** The child as the parent session last reported it, while that session is open. */
  child?: SubagentChild;
  /** It is working inside a workflow or a background run, so it can be stopped without stopping the turn. */
  stoppable?: boolean;
  /** Its thinking level, such as "high", when it thinks. */
  thinking?: string;
  /** How full its model's context was at its latest response, in percent. */
  context?: number;
}

/** A provider's usage-limit, quota or balance error, explained. */
export interface LimitNotice {
  /** What happened and what to do, in plain words. */
  message: string;
  /** Where to check usage, top up or renew. */
  link?: {label: string; url: string};
  /** The provider's own words. */
  detail: string;
}

export interface Run {
  id: string;
  prompt: string;
  /** Files and images sent with the prompt; an image carries what fetches and previews it. */
  attachments?: {
    name: string;
    kind: 'image' | 'file';
    id?: string;
    mimeType?: string;
    thumb?: string;
  }[];
  /** Set when a background subagent's result started the run; the prompt is then empty. */
  notice?: SubagentNotice;
  steps: Step[];
  /** Assistant text after the last tool call: the run's answer. */
  answer: string;
  status: 'running' | 'done' | 'aborted' | 'error';
  startedAt?: number;
  endedAt?: number;
  error?: string;
  /** Set when `error` is a usage limit or an empty balance Trivium recognizes. */
  limit?: LimitNotice;
  /** The run's last finished reply: when its request was sent, how long it took, and the output tokens it wrote. */
  reply?: ReplyTiming;
  /** The conversation was compacted after this run: it stays on screen, but the agent sees only a summary of it and what came before. */
  compacted?: boolean;
  /** An agent other than pi began again for this run, and knows nothing of the ones before it. */
  startedOver?: boolean;
  /** Another agent took over with this run, and what it was given of the ones before it. */
  handover?: Handover;
}

/** What an agent was given of a conversation as it took over, or will be given with the next message. */
export interface Handover {
  /** Who wrote it, by name: one agent, or several. The agent itself, when it has lost its memory of it. */
  from: string;
  /** Who takes over, and the model and thinking level it does so on, as the model menu names them. */
  to: string;
  model?: string;
  level?: string;
  /**
   * "whole" is all of the conversation, which pi reads itself. "record" is a record of it, up to a limit; "since" is one
   * of only the part that the agent, which remembers the rest, wasn't there for.
   */
  how: 'whole' | 'record' | 'since';
  /** How many of the messages and steps it is given, of how many there are. */
  kept: number;
  total: number;
  /** How many of those are shortened. */
  cut: number;
  /** The most tokens a record may have. */
  limit: number;
}

export interface ReplyTiming {
  at: number;
  durationMs?: number;
  /** Absent for replies Trivium didn't stream, such as those written before it timed first tokens. */
  firstTokenMs?: number;
  output: number;
}

export interface ContextInfo {
  tokens: number | null;
  window: number;
  /** Estimated tokens for the system prompt and tool definitions. Unset for another agent, which reports only a total. */
  systemTokens?: number;
  /** Percent of the window at which automatic compaction starts, or null when disabled. */
  compactAt: number | null;
}

export interface QueueInfo {
  steering: string[];
  followUp: string[];
}

export interface DiffLine {
  kind: 'hunk' | 'add' | 'del' | 'ctx';
  oldNo?: number;
  newNo?: number;
  text: string;
}

export interface FileChange {
  /** Absolute path. */
  path: string;
  /** Path relative to the session's project, or absolute when outside it. */
  rel: string;
  status: 'added' | 'modified' | 'deleted';
  adds: number;
  dels: number;
  lines: DiffLine[];
  tooLarge: boolean;
  /** Set for a file that is not text, which has no lines to show. */
  binary?: boolean;
  /** Changed while a subagent, a background command or an agent other than pi worked, so the changes may be the user's: reverting all leaves it alone. */
  uncertain?: boolean;
}

/** Where a changed file sits in git: in the index, the working tree only, not tracked, or mid-merge. */
export type GitArea = 'staged' | 'unstaged' | 'untracked' | 'conflicted';

export interface GitFile {
  /** Path relative to the repository root, with forward slashes, as git prints it. */
  rel: string;
  /** Absolute path. */
  path: string;
  /** The old path of a staged rename or copy. */
  from?: string;
  area: GitArea;
  status:
    | 'added'
    | 'modified'
    | 'deleted'
    | 'renamed'
    | 'copied'
    | 'typechange'
    | 'untracked'
    | 'conflicted';
}

/** The repository a Code session's folder is in. */
export interface GitStatus {
  root: string;
  /** null when HEAD is detached. */
  branch: string | null;
  /** Short commit id, or null before the first commit. */
  head: string | null;
  upstream?: string;
  ahead: number;
  behind: number;
  /** The newest commits not pushed to the upstream yet, newest first; at most a few of `ahead`. */
  outgoing?: GitCommit[];
  /** The newest commits on the upstream that this branch does not have, as of the last fetch. */
  incoming?: GitCommit[];
  /** When the remote was last fetched, so `behind` is only as fresh as this. Unset if it never was. */
  fetchedAt?: number;
  files: GitFile[];
  /** More files changed than are listed. */
  truncated: boolean;
}

export interface GitCommit {
  /** Short commit id. */
  id: string;
  subject: string;
}

/** What points at a commit: a branch, a remote's branch, a tag, or a detached HEAD. */
export interface GitRef {
  name: string;
  kind: 'head' | 'branch' | 'remote' | 'tag';
  /** The branch HEAD is on. */
  current?: boolean;
  /** The folder of the other worktree that has this branch checked out. Git checks a branch out in one place at a time. */
  worktree?: string;
}

/** A commit in the History view's graph. */
export interface GitHistoryCommit {
  /** Full commit id. */
  id: string;
  /** Full ids; a merge has more than one, and the first commit none. */
  parents: string[];
  author: string;
  /** When it was written, in milliseconds. */
  time: number;
  refs: GitRef[];
  subject: string;
}

/** The newest commits of a repository, children before parents. */
export interface GitHistory {
  commits: GitHistoryCommit[];
  /** There are older commits than the ones asked for. */
  more: boolean;
}

/** A file a commit changed, against its first parent. */
export interface GitCommitFile {
  /** Path relative to the repository root, with forward slashes, as git prints it. */
  rel: string;
  /** The old path of a rename or copy. */
  from?: string;
  status: GitFile['status'];
  adds: number;
  dels: number;
}

export interface GitCommitDetail {
  /** The message below its subject; empty when it has none. */
  body: string;
  files: GitCommitFile[];
  /** It changed more files than are listed. */
  truncated: boolean;
  /** The Trivium session its message names in a trailer, which the body leaves out. */
  session?: string;
}

/**
 * What a branch compare shows: "split" what one ref adds since it split from the other, as a pull request would,
 * or "tips" every difference between their tips, what only the base has too.
 */
export type CompareMode = 'split' | 'tips';

/** The branches, remote branches and tags a compare can pick from. */
export interface GitCompareRefs {
  /** The most recently committed first. */
  refs: GitRef[];
  /** The branch work merges into, as the base to compare with; unset when the repository has no main or master. */
  defaultBranch?: GitRef;
}

/** The branches a folder can check out: the local ones, then the remotes' that no local one has the name of. */
export interface GitBranches extends GitCompareRefs {
  /** An agent is working in this checkout, so switching waits for it. */
  busy: boolean;
}

/** What to check out: a branch, a remote's branch as a local one that tracks it, or a new branch from the current commit. */
export interface BranchTarget {
  name: string;
  kind: 'branch' | 'remote' | 'new';
}

/** How checking out a branch went. */
export type BranchSwitch =
  | {
      done: true;
      /** The branch checked out now. */
      branch: string;
      /** The one before it; empty when HEAD was detached. */
      from: string;
      /** How many files were stashed on `from` to get here. */
      stashed?: number;
      /** How many files an earlier switch stashed on `branch`, which can be restored now. */
      waiting?: number;
    }
  | {
      /** Nothing changed: git would have overwritten uncommitted changes to the `blocked` files. */
      done: false;
      from: string;
      blocked: string[];
      /** How many files have uncommitted changes, all of which a stash takes. */
      changed: number;
    };

/** The files that differ between two refs. */
export interface GitCompare {
  /** Full id of the commit the diff starts from: where the two split, or the base's tip. */
  from: string;
  /** Full id of the compared ref's tip. */
  to: string;
  /** Both refs point at the same commit. */
  same: boolean;
  files: GitCommitFile[];
  /** More files differ than are listed. */
  truncated: boolean;
}

export interface GitDiff {
  lines: DiffLine[];
  adds: number;
  dels: number;
  tooLarge: boolean;
  binary: boolean;
}

/** A file read for the Files tab: its text, or why there is none. */
export interface ProjectFile {
  text: string | null;
  binary: boolean;
  tooLarge: boolean;
}

/** The files of a session's project folder, by paths relative to it with forward slashes. */
export interface ProjectTree {
  files: string[];
  /** What git ignores, such as node_modules, by top folder (ending in a slash) or file; empty unless asked for. */
  ignored: string[];
  /** There are more files than are listed. */
  truncated: boolean;
  /** Git listed them, leaving out what it ignores; otherwise a walk of the folder. */
  git: boolean;
}

/** A change to the repository the Source Control tab asks for. */
export type GitAction =
  | {kind: 'stage'; files: Pick<GitFile, 'rel' | 'area'>[]}
  | {kind: 'unstage'; files: Pick<GitFile, 'rel' | 'area'>[]}
  | {kind: 'discard'; files: Pick<GitFile, 'rel' | 'area'>[]}
  | {
      kind: 'commit';
      message: string;
      all?: boolean;
      amend?: boolean;
      push?: boolean;
      linkSession?: boolean;
    }
  | {kind: 'undoCommit'}
  | {kind: 'push'}
  | {kind: 'pull'}
  | {kind: 'fetch'}
  | {kind: 'init'};

/**
 * How the Preview panel shows a file. "web" is a local service's page, by its address; "diagram" one drawn from the
 * conversation; "canvas" a canvas.json, drawn as the design boards it lays out; "slides" a presentation deck.
 */
export type ReaderKind =
  | 'html'
  | 'markdown'
  | 'image'
  | 'pdf'
  | 'slides'
  | 'table'
  | 'text'
  | 'binary'
  | 'web'
  | 'diagram'
  | 'canvas';

export type SlidesRenderer = 'pdf' | 'builtin';

export type SlidesEngine = 'libreoffice' | 'powerpoint';

/** How a presentation file is currently being previewed. */
export interface SlidesPreview {
  /** "pdf" when converted by a local office engine; "builtin" when the panel's own viewer draws the .pptx. */
  renderer: SlidesRenderer;
  /** Which local engine produced or is producing the high-fidelity PDF. */
  engine?: SlidesEngine;
  /** True while a newer high-fidelity PDF conversion is running in the background. */
  updating: boolean;
  /** Shown when no preview could be rendered (for example a legacy .ppt without LibreOffice or PowerPoint). */
  problem?: string;
}

/** The files the Preview panel draws as a design canvas: canvas.json, or a name ending in .canvas.json. */
export const CANVAS_FILE = /(?:^|[\\/.])canvas\.json$/i;

/** What the slides page posts to the panel when it can't draw the presentation. */
export const SLIDES_FAILED = 'trivium-slides-failed';

/** The files the Preview panel shows as slides. */
export const SLIDES_FILE = /\.(pptx|ppt)$/i;

/** One board of a design canvas: an HTML page beside its canvas.json, where it sits and its size, in CSS pixels. */
export interface CanvasBoard {
  /** As canvas.json names it, relative to the canvas's folder. */
  file: string;
  /** Absolute path, to open the board on its own. */
  path: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where its frame loads it from. It changes when the board's file does, so only that board reloads. */
  url: string;
  /** canvas.json lists it, but there is no such file. */
  missing: boolean;
}

/** Text on a canvas, between its boards: a heading or a note. */
export interface CanvasNote {
  x: number;
  y: number;
  text: string;
  heading: boolean;
  /** How wide it may get before it wraps, in canvas pixels. */
  maxW?: number;
}

export interface CanvasLayout {
  title?: string;
  boards: CanvasBoard[];
  notes: CanvasNote[];
}

/** A file open in the Preview panel. */
export interface ReaderFile {
  /** Its token, which its trivium-file URLs carry. A new one is issued when scripts are turned on or off. */
  id: string;
  /** Absolute path, past any links. */
  path: string;
  /** Path relative to the session's project, or absolute when outside it. */
  rel: string;
  name: string;
  kind: ReaderKind;
  size: number;
  mtime: number;
  /** Where the panel loads HTML, images and PDFs from. */
  url?: string;
  /** The text of Markdown, tables and other text files. */
  text?: string;
  /** The text stops short of the end of the file. */
  truncated?: boolean;
  /** The page may run its scripts. */
  scripts: boolean;
  /** A canvas's boards and notes. Unset when its file can't be read as one, and `problem` says why. */
  canvas?: CanvasLayout;
  problem?: string;
  /** Presentation preview state when `kind` is "slides". */
  slides?: SlidesPreview;
}

/** Text selected in a frame the Preview panel shows a file in: a page, a presentation or a PDF. */
export interface ReaderSelection {
  /** The open file's token. */
  id: string;
  /** The file it is in, named as `ReaderFile.rel` is: the open one, or another that a link in the page led to. */
  rel: string;
  /** Empty once nothing is selected. */
  text: string;
  /** The slides it is on, from 1, where the panel's own viewer draws them. */
  slides?: number[];
}

export interface SessionView {
  workMode?: import('./work-modes.ts').WorkModeId;
  /** The agent that runs it, when that isn't pi. */
  agent?: SessionAgent;
  path: string;
  id: string;
  cwd: string;
  /** Started without a project, in Trivium's own chats folder. */
  chat: boolean;
  app: AppId;
  title: string;
  runs: Run[];
  /** Counts on over everything the host sends about sessions, so what is older never replaces what is newer. */
  rev: number;
  running: boolean;
  /** pi is summarizing the conversation, after /compact or when the context ran full. */
  compacting: boolean;
  model?: string;
  thinkingLevel: string;
  context?: ContextInfo;
  queue: QueueInfo;
  changes: FileChange[];
  /** Set in Code, whose sessions run behind the permission gate. */
  permissions?: PermissionSettings;
  /** A message the model suggests sending next, once a run finished. Gone when the next run starts. */
  suggestion?: string;
  goal?: SessionGoal;
  /** Set while the goal is active and waits for something other than the run that is going. */
  goalWaiting?: GoalWaiting;
  /** Set after the user changed the agent: what the new one is given with the next message. */
  handover?: Handover;
}

/** The part of a session's view that changes as its runs come and go. */
export type SessionStatus = Pick<
  SessionView,
  | 'path'
  | 'rev'
  | 'running'
  | 'compacting'
  | 'context'
  | 'queue'
  | 'title'
  | 'suggestion'
  | 'goal'
  | 'goalWaiting'
  | 'handover'
>;

/**
 * What became of a message: it started a run, it waits in pi's queue for the run that is going, or a command or an
 * extension dealt with it and no run follows. "stopped" before any of that, it is still the sender's.
 */
export type SendOutcome = 'started' | 'queued' | 'handled' | 'stopped';

export interface SendResult {
  outcome: SendOutcome;
  /** The session once the message was taken. Status events can reach the window after this reply does. */
  status: SessionStatus;
}

/**
 * What became of an edited message. When the conversation went back but the new message did not go out, it is
 * "returned" with the files and images it would have carried, and the error unless the user stopped it.
 */
export type EditResult =
  | SendResult
  | {outcome: 'returned'; status: SessionStatus; draft: Draft; error?: string};

export type DialogRequest =
  | {
      id: string;
      sessionPath: string;
      kind: 'select';
      title: string;
      options: string[];
    }
  | {
      id: string;
      sessionPath: string;
      kind: 'confirm';
      title: string;
      message: string;
    }
  | {
      id: string;
      sessionPath: string;
      kind: 'input';
      title: string;
      placeholder?: string;
    }
  | {
      id: string;
      sessionPath: string;
      kind: 'editor';
      title: string;
      prefill?: string;
    }
  | ({id: string; sessionPath: string; kind: 'design'} & DesignQuestion);

/** A board to choose, named as its canvas names it. */
export interface DesignChoice {
  file: string;
  title: string;
}

/** Which of the boards on a canvas the agent should build. */
export interface DesignQuestion {
  title: string;
  /** The canvas's file, as the Preview panel knows it. */
  canvas: string;
  boards: DesignChoice[];
}

/** The board picked by its file, a change to draw first, or leave for the agent to choose. */
export type DesignAnswer = {board: string} | {change: string} | {youPick: true};

export type DialogAnswer =
  {cancelled: true} | {value: string} | {confirmed: boolean} | DesignAnswer;

export interface Notice {
  id: string;
  message: string;
  level: 'info' | 'warning' | 'error';
  /** A command to copy, such as one that finishes a cleanup Trivium could not; the notice stays until dismissed. */
  copy?: string;
}

export type HostEvent =
  | {type: 'sessions'; sessions: SessionSummary[]}
  | {type: 'view'; view: SessionView}
  | {type: 'run'; path: string; rev: number; index: number; run: Run}
  | ({type: 'status'} & SessionStatus)
  | {type: 'changes'; path: string; rev: number; changes: FileChange[]}
  /** A message the window did not send itself that did not go out, for the session's message box. */
  | {type: 'returned'; path: string; draft: Draft}
  | {type: 'git'; path: string; git: GitStatus | null}
  | {type: 'dialog'; request: DialogRequest}
  | {type: 'dialog_closed'; id: string}
  | {type: 'notice'; notice: Notice}
  /** The theme file or a saved preset changed on disk, by an agent or an editor. */
  | {type: 'theme'; theme: ThemeState}
  | {type: 'login'; event: LoginEvent}
  /** Every agent the user added, whenever one is added, removed or changes. */
  | {type: 'agents'; agents: AgentInfo[]}
  | {type: 'focus_session'; path: string}
  | {type: 'unloaded'; paths: string[]}
  | {type: 'trust'; request: TrustRequest}
  | {type: 'trust_closed'; id: string}
  | {type: 'reader_changed'; id: string}
  | {type: 'reader_selection'; selection: ReaderSelection}
  | {type: 'services'; services: Record<string, ServiceInfo[]>}
  | {type: 'launch'; state: LaunchState}
  /** Every page open in a Browser tab, whenever one opens, closes or changes. */
  | {type: 'browser'; tabs: BrowserTab[]}
  /** The agent drew a design: shows its canvas in the session's Preview panel. */
  | {type: 'canvas_show'; path: string; file: string}
  /** The agent opened a page: shows it in its session's panel. */
  | {type: 'browser_show'; session: string; id: string}
  /** Where the agent just clicked in a page, in its CSS pixels, to mark it. */
  | {type: 'browser_pointer'; id: string; x: number; y: number}
  | {type: 'update'; update: UpdateStatus}
  | {type: 'proxy'; status: ProxyStatus}
  /** A request to the API proxy was recorded or moved on. Every recorded one is gone after `proxy_log_cleared`. */
  | {type: 'proxy_log'; exchange: ProxyExchangeSummary}
  | {type: 'proxy_log_cleared'};

/** The storage every Browser tab shares, kept apart from Trivium's own. Its sign-ins last across restarts. */
export const BROWSER_PARTITION = 'persist:trivium-browser';

/** A page in a Code session's Browser tab, for the user and the agent's browser tool alike. */
export interface BrowserTab {
  id: string;
  /** The session it belongs to. */
  session: string;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** The agent is using it right now. */
  agent: boolean;
  /** Why the page didn't load, such as ERR_CONNECTION_REFUSED, until another loads. */
  error?: string;
}

/** A session's terminal as a window opening it finds it. */
export interface TerminalSnapshot {
  id: string;
  /** The shell's name, such as pwsh or zsh. */
  shell: string;
  cwd: string;
  /** Its latest output. */
  text: string;
  /** Characters written since it started, up to the end of `text`; output events start from here. */
  end: number;
  /** Its shell's exit code, once it has exited. */
  exit?: number;
}

/** Output from a terminal, starting `at` characters in, or its shell exiting. */
export type TerminalEvent =
  | {type: 'data'; id: string; session: string; at: number; data: string}
  | {type: 'exit'; id: string; session: string; code: number};

/** A Trivium release on GitHub newer than the one running. */
export interface ReleaseInfo {
  version: string;
  /** The release's page, with its notes and downloads. */
  url: string;
  notes: string;
  publishedAt: string;
  /** Trivium can download and install it itself; otherwise the release page opens. */
  installable: boolean;
  /** Why it can't, when it can't. */
  reason?: string;
}

/** One release's entry in CHANGELOG.md, as the What's new dialog shows it. */
export interface ReleaseNotes {
  version: string;
  /** As the changelog gives it, YYYY-MM-DD. */
  date: string;
  groups: ReleaseNotesGroup[];
}

/** One of a release's lists in CHANGELOG.md, such as Added or Fixed. */
export interface ReleaseNotesGroup {
  heading: string;
  /** Each item as Markdown. */
  items: string[];
}

/** Where updating Trivium stands. */
export type UpdateStatus =
  | {state: 'idle'}
  | {state: 'checking'}
  | {state: 'current'; checkedAt: number}
  | {state: 'available'; release: ReleaseInfo}
  | {
      state: 'downloading';
      release: ReleaseInfo;
      received: number;
      total: number;
    }
  /** Unpacking and putting the new version in place for the restart. */
  | {state: 'installing'; release: ReleaseInfo}
  /** In place, waiting for a restart the user put off. */
  | {state: 'ready'; release: ReleaseInfo}
  | {state: 'error'; message: string; release?: ReleaseInfo};

/** Processes an agent command left running, such as a dev server or a watcher, until they end or are stopped. */
export interface ServiceInfo {
  id: string;
  /** The command the agent ran. */
  command: string;
  cwd: string;
  startedAt: number;
  /** Its processes still running: the ones the command started, and theirs. */
  processes: {pid: number; name: string}[];
  /** TCP ports it listens on. */
  ports: number[];
  /** Where it serves pages: an address it printed, or its first port. */
  url?: string;
  /** The last of what it printed, while its output still comes to Trivium. */
  output: string;
  /** A stop is under way. */
  stopping: boolean;
  /** The tasks.json label it was launched from, for an app the Launch button started. */
  launch?: string;
}

/** A Docker Compose project Launch brought up for an app. */
export interface InfraInfo {
  /** Trivium's own Compose project name. */
  project: string;
  /** The docker-compose task's label. */
  label: string;
  files: string[];
  services?: string[];
  profiles?: string[];
  /** The sessions using it, by session path. */
  holders: string[];
  state: 'starting' | 'running' | 'failed' | 'unknown' | 'stopping';
  /** What the last `up` printed, at most a few thousand characters. */
  output: string;
  /** The containers' last log lines, after a failed `up`. */
  logs: string;
  error?: string;
  startedAt: number;
  /** The `down` that stops it, to run by hand when Trivium can't. */
  downCommand: string;
}

/** An app task in .vscode/tasks.json, as the Launch menu lists it. */
export interface LaunchTask {
  label: string;
  /** The command line it runs. */
  command: string;
  /** The docker-compose task it starts first. */
  dependsOn?: string;
  /** Its Compose files and services, in a few words. */
  dependsDetail?: string;
  /** Why it can't be launched. */
  error?: string;
}

export interface LaunchTaskList {
  /** .vscode/tasks.json, relative to the project. */
  file: string;
  tasks: LaunchTask[];
  /** Tasks that are neither: lint, test, build and the like. */
  hidden: number;
  /** The file is missing; `launchJson` says whether .vscode/launch.json is there instead. */
  missing?: boolean;
  launchJson?: boolean;
  /** The file can't be read as written. */
  error?: {message: string; line?: number; column?: number};
  /** Launch is off for this project, and why. */
  blocked?: string;
}

/** An app the Launch button is starting, or one that ended in a way to tell. Running apps are services. */
export interface AppLaunchInfo {
  sessionPath: string;
  label: string;
  state: 'waiting' | 'starting' | 'running' | 'exited' | 'not_started';
  /** Its service, once it runs. */
  serviceId?: string;
  /** The infrastructure it waits for or needs. */
  project?: string;
  exitCode?: number | null;
  /** The end of what it printed, after it exited. */
  tail?: string;
  reason?: string;
}

export interface LaunchState {
  infra: InfraInfo[];
  apps: AppLaunchInfo[];
  /** Trivium is quitting: nothing new starts. */
  shuttingDown: boolean;
}

/** What goes into a session's message box, unsent: such as an earlier message taken back to edit. */
/** Lines of a file the user picked to mention, shown in the message box as one chip and sent as a quote. */
export interface LineMention {
  id: string;
  /** The file's path from the session's project, or whole when outside it. */
  rel: string;
  /** Their numbers in the file as it is now. None for text picked in a page or PDF, which shows no lines. */
  lines: number[];
  /** The numbers are of slides in a presentation, not lines. */
  slides?: boolean;
  text: string;
}

export interface Draft {
  text: string;
  attachments: AttachmentInfo[];
  /** Lines mentioned, each a chip until the message goes out. */
  mentions?: LineMention[];
  /** Goes after, or before, what is already in the message box, which keeps its text and attachments, instead of replacing it. */
  place?: 'after' | 'before';
}

export interface NewSessionInput {
  app: AppId;
  /** The project folder. Left out, the session is a chat in Trivium's own folder. */
  cwd?: string;
  message?: string;
  /** Override the app default for this session, including its first message. */
  model?: string;
  thinkingLevel?: string;
  /** Work in a new worktree of the project's repository, on this new branch, instead of in the project folder. It starts from `from`, or else HEAD. */
  worktree?: {branch: string; from?: GitRef};
}

export interface AppProfileInfo {
  id: AppId;
  tools: string[];
  extensionDir: string;
  extensions: string[];
  skillDir: string;
}

export interface AppSettings {
  workMode?: import('./work-modes.ts').WorkModeId;
  /** Model for new sessions in this app, as provider/id. Unset uses pi's default. */
  model?: string;
  thinkingLevel?: string;
  /** Resolved paths of extensions pi would load that this app leaves out. */
  disabled: string[];
  /** Extension files or folders added to this app from elsewhere. */
  added: string[];
  /** Packages Trivium ships for this app that the user removed, by npm name. */
  removed: string[];
  /** Skill files pi would load that this app leaves out. */
  disabledSkills: string[];
}

/** The app's colors: "auto" follows the operating system's light or dark appearance. */
export type ThemeSetting = 'auto' | 'light' | 'black';

export interface TriviumSettings {
  /** The interface's language; "system" follows the operating system's. */
  language: Language;
  theme: ThemeSetting;
  /** Window zoom factor, 1 = 100%. */
  textSize: number;
  /** The widest the conversation and message box grow, in pixels. 0 fills the pane. */
  conversationWidth: number;
  /** Minutes before an idle, unviewed session is unloaded. 0 keeps sessions loaded. */
  idleMinutes: number;
  notifyDone: boolean;
  notifyWaiting: boolean;
  /** Look for a new Trivium release on GitHub at startup and every few hours. */
  checkUpdates: boolean;
  /** Offer prereleases, such as 0.19.0-beta.1, as updates too. */
  betaUpdates: boolean;
  /** Show What's new the first time a new version opens. */
  showWhatsNew: boolean;
  /**
   * Beta: the sidebar lists every project's sessions as one inbox, to settle them from as they get done, and Trivium
   * calls them threads.
   */
  threadInbox: boolean;
  /** The newest version whose What's new the user has seen; a new copy starts with its own. */
  seenVersion?: string;
  apps: Record<AppId, AppSettings>;
  /** Catalog models, as "provider/id", left out of the model picker: the provider doesn't serve them to this login. */
  hiddenModels: string[];
  /** Ids of the sessions in the Archived panel. */
  archivedSessions: string[];
  /** Code's permission mode. Unset until Trivium first starts with its own gate, which carries over the old policy. */
  permissionMode?: PermissionModeId;
  /** Sites the browser tool may sign in to, by the names of the environment variables that hold the values. */
  credentials: CredentialSite[];
  /** Prices set on the Usage page, by "provider/model". Each replaces pi's for every reply of its model counted there. */
  modelPrices: Record<string, ModelPrice>;
  /**
   * The model that names sessions, rewrites prompts and suggests next steps, as provider/id. Unset uses the session's
   * own model.
   */
  helperModel?: string;
  helperThinkingLevel?: string;
  /** The agents other than pi that sessions can run on. */
  agents: AgentConfig[];
}

/** What a model costs, in dollars per million tokens of each kind, as pi's price list gives it. */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** A site the browser tool may sign in to, and the environment variables holding what it fills in. Only names are saved. */
export interface CredentialSite {
  /**
   * How `pattern` picks pages. domain: a host such as example.com, which covers its subdomains, or a host and port such
   * as localhost:5173. regex: a regular expression tested against the page's whole address.
   */
  match: 'domain' | 'regex';
  pattern: string;
  fields: CredentialSiteField[];
}

/** One thing the agent can fill in on a site, by its key, such as username, password or tenant. */
export interface CredentialSiteField {
  key: string;
  variable: string;
  /** Typed only into a password field. */
  secret: boolean;
}

/**
 * Where a variable's value comes from: the user's environment variables, the computer's, which are set for every
 * account and Trivium never changes, or only the environment Trivium started with.
 */
export type CredentialSource = 'user' | 'system' | 'launch';

/** A sign-in variable as Settings shows it. Its value reaches only Trivium's own window, never the model. */
export interface CredentialVariable {
  name: string;
  value?: string;
  source?: CredentialSource;
  /** Whether Trivium can save a value for it: it is no system variable, and Trivium can write this computer's user environment. */
  editable: boolean;
}

export type ExtensionSource =
  | 'App'
  | 'Added'
  | 'Trivium'
  | 'Global'
  | 'Project'
  | 'Package'
  | 'Built-in'
  | 'Dev';

export interface ExtensionInfo {
  /** Resolved path, the key used to turn it off. */
  path: string;
  name: string;
  /** Path as shown: shortened, or a package or builtin name. */
  display: string;
  /** The package's own one-line description, when it comes from a package that has one. */
  description?: string;
  source: ExtensionSource;
  on: boolean;
  /** What it adds: tools, commands, event handlers. */
  registers: string[];
  error?: string;
  /** The npm name of the package Trivium ships it in, which the user can remove from this app. */
  builtIn?: string;
}

/** Where a skill comes from. "App" is the mode's own folder, whose skills win over others of the same name. */
export type SkillSource = 'App' | 'Trivium' | 'Global' | 'Project' | 'Package';

export interface SkillInfo {
  name: string;
  description: string;
  /** Its SKILL.md, or the .md file it is; the key used to turn it off. */
  path: string;
  /** Path as shown, shortened. */
  display: string;
  source: SkillSource;
  on: boolean;
  /** Only runs as /skill:name; the agent isn't told about it. */
  manual: boolean;
  /** pi's complaints about it, such as a name that breaks the naming rules. It still loads. */
  warnings: string[];
  /** The skill of the same name it replaces in this mode, shortened. */
  replaces?: string;
}

/** A skill as the user writes it in Settings. */
export interface SkillDraft {
  name: string;
  description: string;
  /** The instructions below the frontmatter. */
  body: string;
}

/** A skill about to be added from a folder, file or archive. */
export interface SkillImport {
  name: string;
  description: string;
  /** This mode already has a skill with this name, which adding it would replace. */
  exists: boolean;
}

/** The mode Trivium's permission gate runs Code in, shared by every Code session. */
export interface PermissionSettings {
  level: PermissionModeId;
}

export interface AppDetails {
  id: AppId;
  extensionDir: string;
  /** Project used to discover project-local extensions, skills and prompts. */
  projectDir: string;
  extensions: ExtensionInfo[];
  tools: string[];
  /** This mode's own skills folder. */
  skillDir: string;
  /** Every skill pi finds for this mode, on or off. Skills extensions add at session start aren't known here. */
  skills: SkillInfo[];
  prompts: number;
  systemPrompt?: string;
  running: number;
  loaded: number;
  /** pi packages installed for every app and the pi CLI, as their sources, such as "npm:pi-web-access". */
  packages: string[];
  /** Set in Code, whose sessions run behind the permission gate. */
  permissions?: PermissionSettings;
}

export interface ProviderInfo {
  id: string;
  name: string;
  configured: boolean;
  /** How it is configured, such as "Logged in" or "Key from ANTHROPIC_API_KEY". */
  how: string;
  /** Login methods the provider offers, with their labels. */
  logins: {type: 'api_key' | 'oauth'; label: string}[];
  canLogout: boolean;
  models: number;
  /** An endpoint the user added in models.json, edited as a custom provider rather than logged in to. */
  custom?: boolean;
  /** In pi's own catalog, so its models can be changed through models.json. */
  preset?: boolean;
}

/** One limit of a provider's plan or key, such as its 5-hour or monthly one. */
export interface QuotaLimit {
  /** What the provider calls it. */
  label: string;
  /** Percent used. Unset where there is nothing to measure against, such as a balance. */
  used?: number;
  /** Shown in place of the percent, such as "$6.20 of $20". */
  value?: string;
  /** When it starts over, in ms. */
  resets?: number;
}

/** What a provider says about its limits. The same few fields for every provider. */
export interface Quota {
  plan?: string;
  /** As many as it has, in any order. */
  limits: QuotaLimit[];
  /** Anything worth a sentence. */
  note?: string;
  /** The provider's own page about them. */
  page?: string;
}

/** A provider's limits as last checked. */
export interface ProviderQuota {
  provider: string;
  name: string;
  /** Unset until a check has worked. */
  quota?: Quota;
  /** When `quota` was read, in ms. */
  checked?: number;
  /** Why the last check failed. `quota` is then from an earlier one. */
  error?: string;
}

/** The APIs a custom provider can speak, as pi names them. */
export type CustomApi =
  | 'openai-completions'
  | 'openai-responses'
  | 'anthropic-messages'
  | 'google-generative-ai';

export interface CustomModel {
  id: string;
  name?: string;
  /** Tokens; pi assumes 128000 when unset. */
  contextWindow?: number;
  /** Most output tokens per response; pi assumes 16384 when unset. */
  maxTokens?: number;
  /** The model accepts images. */
  images: boolean;
  /** The model can think before it answers. */
  reasoning: boolean;
}

/** An endpoint in pi's models.json, such as Ollama, LM Studio, vLLM or a proxy, with the models it serves. */
export interface CustomProvider {
  id: string;
  name: string;
  baseUrl: string;
  api: CustomApi;
  /** A key, $NAME for an environment variable or !command for a command's output. Empty when the endpoint needs none. */
  apiKey: string;
  models: CustomModel[];
}

/** A key a client presents to the API proxy. Only its last characters are kept to show. */
export interface ProxyKeyInfo {
  id: string;
  name: string;
  /** The end of the key, such as "…x4Fq". */
  hint: string;
  enabled: boolean;
  createdAt: number;
  /** When a request last came with it; unset until one does. */
  lastUsedAt?: number;
}

/** Another name clients can ask for a model by, such as the one an app has built in. */
export interface ProxyAlias {
  alias: string;
  /** The model it stands for, as provider/id. */
  model: string;
}

/** How the API proxy listens. */
export interface ProxyOptions {
  port: number;
  /** Answer OpenAI Chat Completions requests. */
  openai: boolean;
  /** Answer Anthropic Messages requests. */
  anthropic: boolean;
  /** Listen to other devices on the network too, rather than this computer only. */
  lan: boolean;
  /** Answer only requests that carry one of the proxy's keys. Off, any client that reaches it may call it. */
  requireKey: boolean;
  /** Keep each request and its response, as sent and as relayed to the provider, in memory until Trivium quits. */
  record: boolean;
  /**
   * Where a request may carry its conversation id, tried in order: a path into the JSON body such as
   * `metadata.trace_id`, or `header:` and a header name. A request with none is grouped by its history.
   */
  groupBy: string[];
}

/** A header as it was sent, with a key's value masked. */
export interface ProxyHeader {
  name: string;
  value: string;
}

/** A body as it was sent, cut short past a limit. */
export interface ProxyBody {
  text: string;
  /** Its whole size in bytes, kept or not. */
  size: number;
  truncated: boolean;
}

/** Where a recorded request has got to. `closed`: the app hung up before the reply ended. */
export type ProxyExchangeState = 'pending' | 'done' | 'failed' | 'closed';

/** One recorded request to the API proxy, as the list shows it. */
export interface ProxyExchangeSummary {
  id: string;
  /** When it arrived, in milliseconds since the epoch. */
  at: number;
  /** How long it took, once it ended. */
  ms?: number;
  method: string;
  /** The path and query string the app asked for. */
  path: string;
  state: ProxyExchangeState;
  /** The status sent to the app, once it was. */
  status?: number;
  /** The status was the provider's, passed on. */
  fromProvider?: boolean;
  stream: boolean;
  /** The model the app asked for, and the provider/id it came to. */
  model?: string;
  target?: string;
  /** The name of the key it came with. */
  key?: string;
  error?: string;
  /** The bytes kept of it, which count towards the log's limit. */
  size: number;
  /** The product in its User-Agent, such as `claude-cli`. */
  agent?: string;
  /**
   * The conversation it belongs to: the value of a Group requests by field, or an id from its history such as
   * `conv_7Hk2…`. Model lists, token counts and bodies without messages have none.
   */
  conversation?: string;
  /** Its number in the conversation, from 1. */
  n?: number;
  /** It sent the same messages as the conversation's newest request. */
  retry?: boolean;
  /** It continued an earlier point of the conversation. */
  goesBack?: boolean;
  /** The first message of the conversation's first request, cut short. */
  title?: string;
  /** Why the reply ended, as the app was told: `end_turn`, `tool_use`, `stop`, `tool_calls`… */
  stop?: string;
  /** Tokens sent, counting cached ones, and tokens that came back. */
  tokens?: {input: number; output: number};
}

/** A recorded request in full: what the app sent and got, and what went to the provider and came back. */
export interface ProxyExchange extends ProxyExchangeSummary {
  /** The address it came from. */
  client: string;
  /** Milliseconds until the first byte of the reply went out. */
  firstByte?: number;
  request: {headers: ProxyHeader[]; body?: ProxyBody};
  response?: {status: number; headers: ProxyHeader[]; body: ProxyBody};
  upstream?: {
    api: string;
    baseUrl: string;
    /** The body pi sent, after any change pi made to it. */
    payload?: ProxyBody;
    status?: number;
    headers?: ProxyHeader[];
    /** The provider's events as pi parsed them, one JSON per line. Some APIs report none. */
    events: ProxyBody;
    eventCount: number;
  };
}

/** What a key is added for: to require one of every request, or to start a proxy that requires one. */
export type ProxyKeyPurpose = 'require' | 'start';

/** The API proxy: a local server through which other apps use the models set up in Trivium. */
export interface ProxyStatus extends ProxyOptions {
  /** Turned on, which also starts it with Trivium. */
  enabled: boolean;
  /** Listening now. Off while `enabled` when it couldn't start, with `error` saying why. */
  running: boolean;
  error?: string;
  keys: ProxyKeyInfo[];
  aliases: ProxyAlias[];
  /** This computer's addresses on the network, likeliest first. Empty when it has none. */
  addresses: string[];
  /** How many models it offers by provider/id. */
  models: number;
}

/** How an MCP server's tools reach the agent, as pi names it in mcp.json. */
export type McpExposure = 'codemode' | 'deferred' | 'direct' | 'hidden';

/** What the Connectors page edits of an MCP server in pi's mcp.json. */
export interface ConnectorInput {
  name: string;
  /** "stdio" runs a program; "http" reaches a URL over streamable HTTP. */
  transport: 'stdio' | 'http';
  command: string;
  args: string[];
  /** Values may be ${NAME} for an environment variable or !command for a command's output. */
  env: Record<string, string>;
  url: string;
  headers: Record<string, string>;
  /** What the server offers, in a sentence. The agent sees it. */
  description: string;
}

/** An MCP server in pi's global mcp.json, with what Trivium learned the last time it connected. */
export interface ConnectorInfo extends ConnectorInput {
  enabled: boolean;
  exposure: McpExposure;
  /** Signs in through the browser: an HTTP server without an Authorization header or a pi login. */
  oauth: boolean;
  /** The last check's outcome; unset until Trivium has connected since it started. */
  state?: 'connected' | 'needs-auth' | 'failed' | 'disabled';
  /** The tools found at the last check, each with how it reaches the agent now. */
  tools: {name: string; exposure: McpExposure}[];
  resources: boolean;
  error?: string;
}

export interface ConnectorsView {
  /** pi's global mcp.json, which the pi CLI shares. */
  path: string;
  servers: ConnectorInfo[];
  /** Entries pi skips, and why. */
  errors: string[];
  /** When the last check finished. */
  checked?: number;
}

/** A model from a built-in provider's catalog, as pi offers it now. */
export interface PresetModel extends CustomModel {
  /** models.json changes some of what Trivium shows of it. */
  edited: boolean;
}

/** The details of a catalog model Trivium can change through models.json. */
export type PresetModelField =
  'name' | 'contextWindow' | 'maxTokens' | 'images' | 'reasoning';

/** A built-in provider's models, which models.json can change and add to like a custom endpoint's. */
export interface PresetProvider {
  id: string;
  name: string;
  /** The base URL pi's catalog gives. */
  defaultBaseUrl: string;
  /** The base URL models.json puts in its place; empty when it keeps the catalog's. */
  baseUrl: string;
  /** The API its models speak, when Trivium can ask it for a model list. */
  api?: CustomApi;
  /** Catalog models, which can be changed but not removed. */
  builtIn: PresetModel[];
  /** IDs of catalog models turned off, which Trivium leaves out of its model picker. */
  hidden: string[];
  /** Models added in models.json. */
  added: CustomModel[];
}

export interface PresetProviderChanges {
  /** Empty to use the catalog's. */
  baseUrl: string;
  /**
   * Catalog models the user changed: the fields that changed, null to drop that change, and `reset` to drop
   * every change Trivium makes before applying them.
   */
  edits: {
    id: string;
    reset?: boolean;
    fields: {[K in PresetModelField]?: CustomModel[K] | null};
  }[];
  added: CustomModel[];
  /** Catalog models to leave out of the model picker, kept in Trivium's settings: pi's catalog has no such switch. */
  hidden: string[];
}

export interface AppInfo {
  version: string;
  piVersion: string;
  electron: string;
  node: string;
  agentDir: string;
  sessionsDir: string;
  triviumDir: string;
  defaultModel?: string;
  defaultThinkingLevel?: string;
}

/** pify memory's entry categories, written as `- [category] text`. */
export const MEMORY_CATEGORIES = [
  'convention',
  'failure',
  'correction',
  'tool-quirk',
  'insight',
  'preference',
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

/** A memory file: the global one, a project's, or one day's log. */
export type MemoryTarget =
  | {kind: 'global'}
  | {kind: 'project'; cwd: string}
  | {kind: 'daily'; date: string};

export interface MemoryEntry {
  /** 0-based line in the file. */
  line: number;
  /** The line as it was read, without its line ending, so a change made on a stale page is refused. */
  raw: string;
  category?: MemoryCategory;
  text: string;
  /** HH:MM, for daily log entries. */
  time?: string;
  /** Within the part of the file that goes into each new session. */
  loaded: boolean;
  /** A failure or correction pify still recalls into new sessions, from a day that no longer loads. */
  recalled?: boolean;
}

export interface MemoryFile {
  path: string;
  exists: boolean;
  /** Characters pify counts against the limit: the file, trimmed. */
  chars: number;
  limit: number;
  /** Whether this file goes into new sessions at all. Only today's and yesterday's logs do. */
  loads: boolean;
  entries: MemoryEntry[];
}

export interface MemoryDay {
  date: string;
  file: MemoryFile;
}

export interface MemoryWorkspace {
  cwd: string;
  name: string;
  path: string;
  entries: number;
  /** The answer to "Load this project's memory?"; unset until asked. */
  consent?: boolean;
  git: 'tracked' | 'untracked' | 'ignored' | 'none';
}

export interface MemoryOverview {
  global: {path: string; entries: number};
  workspaces: MemoryWorkspace[];
  days: number;
  deleted: number;
}

export interface MemoryDeletion {
  id: string;
  timestamp: number;
  /** "replaced" is a whole-file snapshot, such as pify's /memory consolidate keeps. */
  kind: 'deleted' | 'replaced';
  items: {where: string; category?: MemoryCategory; text: string}[];
}

/** An edit the store refused with a reason to show beside the field, such as a credential in the text. */
export interface MemoryResult {
  error?: string;
}

export type AuthPromptRequest =
  | {
      id: string;
      type: 'text' | 'secret' | 'manual_code';
      message: string;
      placeholder?: string;
    }
  | {
      id: string;
      type: 'select';
      message: string;
      options: {id: string; label: string; description?: string}[];
    };

export type LoginEvent =
  | {type: 'prompt'; prompt: AuthPromptRequest}
  | {type: 'info'; message: string; url?: string}
  | {type: 'device_code'; code: string; url: string}
  | {type: 'done'; ok: boolean; error?: string};

export interface SlashCommand {
  name: string;
  description?: string;
  /** Shown after the name, such as "<instructions>". */
  argumentHint?: string;
  source: 'trivium' | 'extension' | 'prompt' | 'skill' | 'agent';
  /** The command can suggest its arguments. */
  completes: boolean;
}

export interface CompletionItem {
  value: string;
  label: string;
  description?: string;
}

/** What one session's replies with one model on one day used, its subagents' replies included. */
export interface UsageBucket {
  /** Local date, as YYYY-MM-DD. */
  day: string;
  provider: string;
  model: string;
  responses: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Dollars, from pi's price list when the reply came. */
  cost: number;
  /** Milliseconds to the first token, added up over the `firstTokens` replies Trivium timed. */
  firstTokenMs: number;
  firstTokens: number;
  /**
   * Milliseconds spent writing `streamed` output tokens, over the replies pi timed: from the first token when it was
   * timed, else from when the request was sent.
   */
  streamMs: number;
  streamed: number;
}

export interface SessionUsage {
  path: string;
  title: string;
  cwd: string;
  chat: boolean;
  buckets: UsageBucket[];
}

export interface UsageReport {
  /** Sessions with at least one counted reply. */
  sessions: SessionUsage[];
  /** Providers logged in through a subscription, whose replies pi records at no cost. */
  plans: string[];
  /** Today's local date, as YYYY-MM-DD. */
  today: string;
}

export interface TriviumApi {
  setWorkMode(
    path: string,
    mode: import('./work-modes.ts').WorkModeId,
  ): Promise<void>;
  setWindowChrome(color: string): Promise<void>;
  windowMinimize(): Promise<void>;
  /** Maximizes the window, or restores it when already maximized. Resolves to the resulting state. */
  windowToggleMaximize(): Promise<boolean>;
  windowClose(): Promise<void>;
  windowIsMaximized(): Promise<boolean>;
  onWindowMaximized(listener: (maximized: boolean) => void): () => void;
  listSessions(): Promise<SessionSummary[]>;
  listModels(): Promise<ModelOption[]>;
  profiles(): Promise<AppProfileInfo[]>;
  recentProjects(): Promise<string[]>;
  pickFolder(): Promise<string | undefined>;
  /** The branch a project folder's repository has checked out ("" when detached), or null when it is in none. */
  projectBranch(cwd: string): Promise<string | null>;
  /** The branches a project folder can check out. */
  gitBranches(cwd: string): Promise<GitBranches>;
  /** Checks one out, with every uncommitted change stashed first if `stash` is set and git would overwrite some. */
  switchBranch(
    cwd: string,
    target: BranchTarget,
    stash: boolean,
  ): Promise<BranchSwitch>;
  /** Puts back the files a switch stashed on the branch now checked out. False when some of them conflict. */
  restoreStash(cwd: string, branch: string): Promise<boolean>;
  openSession(path: string): Promise<SessionView>;
  /** Says which sessions are on screen: one, or both halves of a split. */
  setVisible(paths: string[]): Promise<void>;
  /** Says which sessions have messages waiting here that go out once their run ends. */
  setQueued(paths: string[]): Promise<void>;
  /** Edits, pauses, resumes or clears a session's goal. /goal sets one. */
  updateGoal(path: string, update: GoalUpdate): Promise<void>;
  newSession(input: NewSessionInput): Promise<SessionView>;
  /** Sends a new version of a run's message, in place of it and the replies that followed. Undefined when an extension refused. */
  editMessage(
    path: string,
    run: number,
    text: string,
    /** The attachments the new version carries; left out, those the original carried. */
    ids?: string[],
  ): Promise<EditResult | undefined>;
  /** A run's message's files and images, stored again to edit with it. */
  messageAttachments(path: string, run: number): Promise<AttachmentInfo[]>;
  /** Copies the conversation before one of a session's runs into a new session, with that run's message to edit. */
  fork(
    path: string,
    run: number,
  ): Promise<{view: SessionView; draft: Draft} | undefined>;
  /** Moves session files to the Trash. Returns the paths that were deleted. */
  deleteSessions(paths: string[]): Promise<string[]>;
  /** Moves sessions to the Archived panel, or back to the sidebar. Returns the paths that moved. */
  archiveSessions(paths: string[], archived: boolean): Promise<string[]>;
  renameSession(path: string, name: string): Promise<void>;
  /**
   * Resolves once the message has an outcome, not when its run ends. Rejects when pi refused it, and the message and
   * its attachments are still the caller's, as they are when it was stopped.
   */
  send(
    path: string,
    text: string,
    mode: 'prompt' | 'steer' | 'followUp',
    attachments?: string[],
  ): Promise<SendResult>;
  /** Shows the file picker and prepares what was chosen. */
  pickAttachments(): Promise<AttachmentInfo[]>;
  attachPaths(paths: string[]): Promise<AttachmentInfo[]>;
  attachImageData(
    name: string,
    mimeType: string,
    base64: string,
  ): Promise<AttachmentInfo>;
  dropAttachments(ids: string[]): Promise<void>;
  /** The file path behind a dropped File, or "" when it has none. Synchronous; runs in the preload. */
  pathForFile(file: DroppedFile): string;
  /** The projects still waiting to be trusted or not, oldest first, as `pendingDialogs` lists the agents' questions. */
  pendingTrust(): Promise<TrustRequest[]>;
  answerTrust(id: string, choice: TrustChoice): Promise<void>;
  abort(path: string): Promise<void>;
  commands(path: string): Promise<SlashCommand[]>;
  /** Argument suggestions for `/name prefix`, or an empty list. */
  completeCommand(
    path: string,
    name: string,
    prefix: string,
  ): Promise<CompletionItem[]>;
  setModel(
    path: string,
    modelKey: string,
    thinkingLevel: string,
  ): Promise<void>;
  /** Sets one of the options another agent offers in its session, such as its mode. */
  setAgentOption(path: string, option: string, value: string): Promise<void>;
  /** The questions still waiting for an answer, oldest first, as a reloaded window has lost those it showed. */
  pendingDialogs(): Promise<DialogRequest[]>;
  answerDialog(id: string, answer: DialogAnswer): Promise<void>;
  /** Accepts changes; all files when `files` is omitted. */
  keepChanges(path: string, files?: string[]): Promise<FileChange[]>;
  /**
   * Restores files to their state before the agent touched them. With `files` omitted, all of them but the ones that
   * may hold the user's own edits (`uncertain`), which are reverted only when named.
   */
  revertChanges(path: string, files?: string[]): Promise<FileChange[]>;
  /** The branch and changed files of the repository a Code session works in, or null when it is in none. */
  gitStatus(path: string): Promise<GitStatus | null>;
  /** One changed file's diff, as the session's latest git status lists it. */
  gitDiff(path: string, file: Pick<GitFile, 'rel' | 'area'>): Promise<GitDiff>;
  /** The newest `limit` commits of the repository a Code session works in, on every branch. */
  gitHistory(path: string, limit: number): Promise<GitHistory>;
  /** A commit's message and the files it changed. */
  gitCommit(path: string, id: string): Promise<GitCommitDetail>;
  /** What a commit changed in one file. */
  gitCommitDiff(
    path: string,
    id: string,
    file: Pick<GitCommitFile, 'rel' | 'from'>,
  ): Promise<GitDiff>;
  /** The branches, remote branches and tags of the repository a Code session works in, to compare. */
  gitCompareRefs(path: string): Promise<GitCompareRefs>;
  /** The files that differ between two of those refs. */
  gitCompare(
    path: string,
    base: GitRef,
    compare: GitRef,
    mode: CompareMode,
  ): Promise<GitCompare>;
  /** How one of those files differs, between the two commits the compare gave. */
  gitCompareDiff(
    path: string,
    from: string,
    to: string,
    file: Pick<GitCommitFile, 'rel' | 'from'>,
  ): Promise<GitDiff>;
  /** Stages, commits, pushes and the rest, in the repository a Code session works in; resolves with its git status after. */
  gitAction(path: string, action: GitAction): Promise<GitStatus | null>;
  /** A commit message for what is staged, or for every change when nothing is, written by the session's model. */
  gitDraftMessage(path: string): Promise<string>;
  /**
   * The message being written, rewritten for the agent by the helper model. `path` is the session it goes to, whose
   * last exchange gives it context; a first message names the model it will start with instead. `id` names the
   * request for cancelRewrite; a cancelled one resolves with undefined.
   */
  rewritePrompt(
    text: string,
    to: {path: string} | {model: string | undefined},
    id: string,
  ): Promise<string | undefined>;
  /** Stops the rewrite with this id, and the model request it made. */
  cancelRewrite(id: string): Promise<void>;
  /** A file's text as a commit had it. */
  gitFileAt(path: string, id: string, rel: string): Promise<ProjectFile>;
  /** The files of a Code session's project folder; with `ignored`, also what git ignores. */
  projectFiles(path: string, ignored: boolean): Promise<ProjectTree>;
  /** The text of a file in a Code session's project folder, by its path relative to it. */
  projectFile(path: string, rel: string): Promise<ProjectFile>;
  openInEditor(file: string, line?: number): Promise<void>;
  /** The services every session's commands left running, by session path. */
  services(): Promise<Record<string, ServiceInfo[]>>;
  /** Ends a service and everything it started; fails if some of it is still running after. */
  stopService(id: string): Promise<void>;
  /**
   * A Code session's terminal, started in `cwd` when it has none, or when its shell has exited and `restart` is set.
   * Its latest output comes with it, to draw before what `onTerminal` sends next.
   */
  terminalOpen(
    session: string,
    cwd: string,
    cols: number,
    rows: number,
    restart?: boolean,
  ): Promise<TerminalSnapshot>;
  /** Types into a session's terminal. */
  terminalWrite(session: string, data: string): Promise<void>;
  terminalResize(session: string, cols: number, rows: number): Promise<void>;
  /** Ends a session's terminal and whatever runs in it. */
  terminalKill(session: string): Promise<void>;
  /** Terminals' output and exits, on a channel of their own so typing stays quick. */
  onTerminal(listener: (event: TerminalEvent) => void): () => void;
  /** Every page open in a Browser tab. */
  browserTabs(): Promise<BrowserTab[]>;
  /** Opens a page in a new Browser tab of a session; about:blank when no address is given. */
  browserOpen(session: string, url?: string): Promise<BrowserTab>;
  /** Hands main the page a Browser tab's webview shows, once it is ready, so it can load and drive it. */
  browserAttach(id: string, webContentsId: number): Promise<void>;
  /** Loads an address typed in a Browser tab. */
  browserGo(id: string, url: string): Promise<void>;
  browserCommand(
    id: string,
    command: 'back' | 'forward' | 'reload' | 'stop' | 'devtools' | 'external',
  ): Promise<void>;
  browserClose(id: string): Promise<void>;
  /** Signs out of every site and forgets what the Browser tabs stored. */
  browserClearData(): Promise<void>;
  /** The app tasks a Code session's .vscode/tasks.json offers to launch. */
  launchTasks(path: string): Promise<LaunchTaskList>;
  /** Checks a task and runs it. Resolves as soon as it has started; progress comes as launch events. */
  launchTask(path: string, label: string): Promise<void>;
  launchState(): Promise<LaunchState>;
  /** Stops a Compose project with `down`, keeping its named volumes. */
  stopInfra(project: string): Promise<void>;
  /** Checks a project against Docker again. */
  checkInfra(project: string): Promise<void>;
  /** Clears an app's exit or failure from the panel. */
  dismissLaunch(path: string, label: string): Promise<void>;
  /** Opens a web address in the system browser. */
  openExternal(url: string): Promise<void>;
  /** Opens a file with its default app. */
  openFile(file: string): Promise<void>;
  /** Current text of a file this session changed. */
  readChangedFile(path: string, file: string): Promise<string>;
  /** Opens a file in the Preview panel: one in the session's project, or one it changed. Relative paths are from the project. */
  openReader(path: string, file: string): Promise<ReaderFile>;
  /** Shows the file picker and opens what was chosen in the Preview panel; undefined when cancelled. */
  pickReaderFile(path: string): Promise<ReaderFile | undefined>;
  reloadReader(id: string): Promise<ReaderFile>;
  /** Lets a page run its scripts, or stops it. The file comes back under a new id. */
  setReaderScripts(id: string, on: boolean): Promise<ReaderFile>;
  closeReader(id: string): Promise<void>;
  /** Draws a PlantUML diagram as SVG text with the PlantUML installed on this computer. */
  renderPlantUml(code: string): Promise<string>;
  /** A transcript image at full size, as a data URL. */
  imageData(path: string, id: string): Promise<string>;
  /** Asks where to save a transcript image and writes it; false when cancelled. */
  saveImage(path: string, id: string, name: string): Promise<boolean>;
  /**
   * Asks where to save a drawn diagram and writes it: `data` is the SVG's text, or the PNG's bytes in base64.
   * The saved file's path, or undefined when cancelled.
   */
  saveDiagram(
    name: string,
    format: 'svg' | 'png',
    data: string,
  ): Promise<string | undefined>;
  getSettings(): Promise<TriviumSettings>;
  /** Other agents have calls of their own, which also start and check them. */
  updateSettings(
    patch: Partial<Omit<TriviumSettings, 'agents'>>,
  ): Promise<TriviumSettings>;
  getTheme(): Promise<ThemeState>;
  /** Puts a theme in use, over whatever the theme file holds. */
  saveTheme(theme: Theme): Promise<ThemeState>;
  /** Saves a preset, in place of one with the same name. */
  saveThemePreset(name: string, theme: Theme): Promise<ThemeState>;
  /** Moves a saved preset's file to the trash. */
  deleteThemePreset(name: string): Promise<ThemeState>;
  /** The sign-in variables with these names, read again from the environment. */
  credentialVariables(names: string[]): Promise<CredentialVariable[]>;
  /** Saves these values to the user's environment variables, then reads them again. */
  setCredentialValues(
    values: Record<string, string>,
  ): Promise<CredentialVariable[]>;
  appDetails(app: AppId): Promise<AppDetails>;
  addExtension(app: AppId): Promise<AppDetails | undefined>;
  /** Installs a pi package from npm, git or a URL for every app, then describes this app again. */
  installPackage(app: AppId, source: string): Promise<AppDetails>;
  /** Sets Code's permission mode from Settings, then describes this app again. */
  setPermissionLevel(app: AppId, level: PermissionModeId): Promise<AppDetails>;
  /** Sets Code's permission mode from the composer. Every Code session, running ones too, follows it from its next tool call. */
  setSessionPermissions(level: PermissionModeId): Promise<PermissionSettings>;
  reloadApp(app: AppId): Promise<string[]>;
  /** Writes a new skill into this mode's folder, then describes this app again. */
  createSkill(app: AppId, draft: SkillDraft): Promise<AppDetails>;
  /** The text of one of this mode's skills. */
  readSkill(app: AppId, path: string): Promise<string>;
  /** Replaces the text of one of this mode's skills, then describes this app again. */
  saveSkill(app: AppId, path: string, text: string): Promise<AppDetails>;
  /** Asks for a skill to add: a .md file, or a .zip or .skill archive; a folder too on macOS. */
  pickSkill(): Promise<string | undefined>;
  /** What adding the skill at this path would add. */
  inspectSkill(app: AppId, path: string): Promise<SkillImport>;
  /** Copies a skill from a folder, file or archive into this mode's folder, then describes this app again. */
  importSkill(app: AppId, path: string, replace: boolean): Promise<AppDetails>;
  /** Copies a skill this mode can't edit, such as one a package ships, into its folder to edit there. */
  customizeSkill(app: AppId, path: string): Promise<AppDetails>;
  /** Shows one of this mode's skills in the system's file manager. */
  revealSkill(app: AppId, path: string): Promise<void>;
  /** Shows a file selected in its folder, in File Explorer or Finder. */
  revealFile(file: string): Promise<void>;
  /** Moves a skill in this mode's folder to the system Trash, then describes this app again. */
  deleteSkill(app: AppId, path: string): Promise<AppDetails>;
  /** Saves a session's conversation as Markdown, or its file as is, where the user picks. Resolves with the path. */
  exportSession(path: string): Promise<string | undefined>;
  copyText(text: string): Promise<void>;
  /** Reads a subagent's session file, which must belong to the given parent session. */
  subagentSession(parent: string, file: string): Promise<SubagentSession>;
  /** Opens a subagent's session in a window of its own, or brings that window forward. */
  openSubagentWindow(input: SubagentWindowInput): Promise<void>;
  /** Stops one working subagent; the rest of its run goes on. */
  stopSubagent(parent: string, file: string): Promise<void>;
  /** Brings the main window forward on a session, from a subagent's window. */
  showSession(path: string): Promise<void>;
  providers(): Promise<ProviderInfo[]>;
  login(providerId: string, type: 'api_key' | 'oauth'): Promise<void>;
  answerLogin(id: string, value: string | undefined): Promise<void>;
  logout(providerId: string): Promise<void>;
  customProviders(): Promise<CustomProvider[]>;
  /** Asks an endpoint which models it serves, with their limits and abilities where it says. */
  fetchModels(
    endpoint: Pick<CustomProvider, 'baseUrl' | 'api' | 'apiKey'>,
  ): Promise<CustomModel[]>;
  /** Writes a custom provider to models.json, replacing `previousId` when it was renamed. Resolves with them all. */
  saveCustomProvider(
    provider: CustomProvider,
    previousId?: string,
  ): Promise<CustomProvider[]>;
  removeCustomProvider(id: string): Promise<CustomProvider[]>;
  presetProvider(id: string): Promise<PresetProvider>;
  /** Asks a built-in provider which models it serves, with the credentials pi has for it. */
  fetchPresetModels(id: string, baseUrl: string): Promise<CustomModel[]>;
  savePresetProvider(id: string, changes: PresetProviderChanges): Promise<void>;
  setDefaultModel(modelKey: string, thinkingLevel: string): Promise<void>;
  /** The agents other than pi that the user added. */
  agents(): Promise<AgentInfo[]>;
  /** The agents in the ACP Registry that this computer can run. */
  registryAgents(): Promise<RegistryAgent[]>;
  /** Downloads an agent from the registry, or its newer version, and checks it. Its progress comes as agents events. */
  installAgent(id: string): Promise<void>;
  /** Adds an agent by its command, or changes the one with this id, then checks it. */
  saveAgent(input: AgentInput, id?: string): Promise<void>;
  /** Starts an agent to see that it runs, whether it is signed in and what it offers. */
  checkAgent(id: string): Promise<void>;
  removeAgent(id: string): Promise<void>;
  /** Has an agent sign in, usually in the browser, and waits until it is done. */
  signInAgent(id: string, method: string): Promise<void>;
  /** Runs an agent's sign-in in the terminal named by its id, and checks the agent once that ends. */
  agentTerminal(
    id: string,
    method: string,
    cols: number,
    rows: number,
  ): Promise<TerminalSnapshot>;
  /** MCP servers in pi's global mcp.json, with the last check's results. Connects to nothing. */
  connectors(): Promise<ConnectorsView>;
  /** Connects to every enabled server, as `pi mcp list` does, and lists their tools. */
  checkConnectors(): Promise<ConnectorsView>;
  /** Adds a server, or replaces `previousName`; settings the page doesn't edit are kept. */
  saveConnector(
    input: ConnectorInput,
    previousName?: string,
  ): Promise<ConnectorsView>;
  /** Adds the servers in pasted mcpServers JSON. `name` names a single entry pasted on its own. Resolves with the names added. */
  importConnectors(
    json: string,
    name?: string,
  ): Promise<{view: ConnectorsView; added: string[]}>;
  removeConnector(name: string): Promise<ConnectorsView>;
  setConnector(
    name: string,
    patch: {enabled?: boolean; exposure?: McpExposure},
  ): Promise<ConnectorsView>;
  /** Sets how one tool reaches the agent, apart from its server. */
  setToolExposure(
    name: string,
    tool: string,
    exposure: McpExposure,
  ): Promise<ConnectorsView>;
  /** Opens the server's sign-in page in the browser and waits until it is done, then checks again. */
  signInConnector(name: string): Promise<ConnectorsView>;
  signOutConnector(name: string): Promise<ConnectorsView>;
  appInfo(): Promise<AppInfo>;
  updateStatus(): Promise<UpdateStatus>;
  /** Asks GitHub for the latest release now. Resolves with what it found. */
  checkForUpdates(): Promise<UpdateStatus>;
  /** Downloads the release found, puts it in place and restarts into it. */
  installUpdate(): Promise<void>;
  /** The releases before this one, newest first. GitHub is asked once, the first time. */
  previousReleases(): Promise<ReleaseInfo[]>;
  /** Downloads one of the previous releases, puts it in place and restarts into it. */
  installRelease(version: string): Promise<void>;
  /** What changed since the version the user last saw, newest first; empty when there is nothing new. */
  whatsNew(): Promise<ReleaseNotes[]>;
  /** Marks this version's What's new as seen, so it isn't shown again. */
  dismissWhatsNew(): Promise<void>;
  openPath(path: string): Promise<void>;
  memoryOverview(): Promise<MemoryOverview>;
  memoryFile(target: MemoryTarget): Promise<MemoryFile>;
  /** Every daily log, newest first. */
  memoryDays(): Promise<MemoryDay[]>;
  memoryDeleted(): Promise<MemoryDeletion[]>;
  memoryAdd(
    target: MemoryTarget,
    category: MemoryCategory | undefined,
    text: string,
  ): Promise<MemoryResult>;
  memoryEdit(
    target: MemoryTarget,
    entry: Pick<MemoryEntry, 'line' | 'raw'>,
    category: MemoryCategory | undefined,
    text: string,
  ): Promise<MemoryResult>;
  /** Deletes an entry, keeping it in pify's recovery folder. Resolves with the recovery id. */
  memoryDelete(
    target: MemoryTarget,
    entry: Pick<MemoryEntry, 'line' | 'raw'>,
  ): Promise<string>;
  memoryMoveToTop(
    target: MemoryTarget,
    entry: Pick<MemoryEntry, 'line' | 'raw'>,
  ): Promise<void>;
  memoryRestore(id: string): Promise<void>;
  setMemoryConsent(cwd: string, allowed: boolean): Promise<void>;
  /** Keeps a project's memory file out of git on this computer only, through .git/info/exclude. */
  keepMemoryLocal(cwd: string): Promise<void>;
  /** Tokens and cost from every session on this computer. */
  usage(): Promise<UsageReport>;
  /** pi's price for a model, or undefined when its catalog has none. */
  modelPrice(provider: string, model: string): Promise<ModelPrice | undefined>;
  /**
   * The limits that count for a model, by its key, or undefined when its provider reports none. `again` asks anew,
   * however recent the last answer.
   */
  quota(model: string, again: boolean): Promise<ProviderQuota | undefined>;
  /** Every limit of every provider that reports them. `again` asks anew, however recent the last answer. */
  quotas(again: boolean): Promise<ProviderQuota[]>;
  proxyStatus(): Promise<ProxyStatus>;
  /** Turns the API proxy on or off. On stays on across restarts. */
  setProxyEnabled(on: boolean): Promise<ProxyStatus>;
  /** Changes the options given and keeps the rest. A new port or reach restarts the proxy when it runs. */
  saveProxyOptions(patch: Partial<ProxyOptions>): Promise<ProxyStatus>;
  /**
   * Adds a key, or renames `id`. A new key takes `value`, or a generated one when empty; an existing key keeps
   * its value unless `value` replaces it. `key` is the full key, which is shown this once. `purpose` takes effect
   * together with the key.
   */
  saveProxyKey(
    id: string | undefined,
    name: string,
    value: string,
    purpose?: ProxyKeyPurpose,
  ): Promise<{status: ProxyStatus; key?: string}>;
  setProxyKeyEnabled(id: string, enabled: boolean): Promise<ProxyStatus>;
  removeProxyKey(id: string): Promise<ProxyStatus>;
  saveProxyAliases(aliases: ProxyAlias[]): Promise<ProxyStatus>;
  /** The requests recorded and kept, saved ones included, newest first. */
  proxyLog(): Promise<ProxyExchangeSummary[]>;
  /** A recorded request in full, or undefined once it has been dropped. */
  proxyExchange(id: string): Promise<ProxyExchange | undefined>;
  clearProxyLog(): Promise<void>;
  /** Deletes the proxy's request log, background command logs, the usage cache and the browser's cache. */
  clearLogs(): Promise<void>;
  onEvent(listener: (event: HostEvent) => void): () => void;
}
