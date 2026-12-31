import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import type {AgentMessage} from '@earendil-works/pi-agent-core';
import {
  type AgentToolResult,
  type AgentToolUpdateCallback,
  type ExtensionAPI,
  SessionManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {type Static, Type} from 'typebox';
import {
  AGENT_TASK_STATUS_TOOL,
  AGENT_TASK_TOOL,
  type AgentInfo,
  agentModels,
  optionFor,
} from '../shared/acp-agents.ts';
import type {PermissionModeId} from '../shared/permissions.ts';
import type {Run, SubagentChild} from '../shared/protocol.ts';
import type {AcpAgents} from './acp-agents.ts';
import {type AgentCall, editedPaths, toolParts} from './acp-events.ts';
import {AcpSession, type AcpSessionHost, unlessStopped} from './acp-session.ts';
import {elapsed} from './long-commands.ts';
import {type Decision, decide, noApprovals} from './permission-gate.ts';
import {isInside} from './reader.ts';
import {isTask, TASK_ENDED, TASK_NOTED} from './subagents.ts';
import {branchMessages, RunTracker} from './transcript.ts';

/** What tasks reach in Trivium. */
export interface AgentTaskHost {
  agents: AcpSessionHost['agents'] & Pick<AcpAgents, 'list'>;
  /** The file of the session that hands out the tasks. Each task's own goes in the folder named after it. */
  sessionFile: () => string;
  /** The permission mode now, which the agent's own requests follow. */
  permission: () => PermissionModeId;
  ask: AcpSessionHost['ask'];
  failed: (error: unknown) => void;
  /** A task goes on in the background: its id, and the agent that has it. */
  left: (id: string, agent: string) => void;
  /** What a task in the background is doing has changed. */
  moved: () => void;
  /** A task in the background has ended. `told` says that the main agent knows, as it stopped the task itself. */
  ended: (child: SubagentChild, told: boolean) => void;
}

/** What a task's step keeps: the subagent as the thread shows it. */
export interface AgentTaskDetails {
  child: SubagentChild;
}

/** How many of an agent's models the tool names. */
const MODELS_NAMED = 12;
/** How many of its latest tool calls a task's step keeps. Its session has them all. */
const STEPS_KEPT = 20;

const parameters = Type.Object({
  agent: Type.String({description: "The agent's name, as listed above."}),
  task: Type.String({
    description:
      'The whole task. The agent sees nothing of this conversation, so say all that it needs. Never a key, token or password.',
  }),
  model: Type.Optional(
    Type.String({
      description:
        "One of the agent's models, by its id. Leave it out unless the user asks for one.",
    }),
  ),
  thinking: Type.Optional(
    Type.String({
      description:
        'One of its thinking levels. Leave it out unless the user asks for one.',
    }),
  ),
  background: Type.Optional(
    Type.Boolean({
      description:
        'Lets the agent work on its own: the call returns once it has started, and a message brings its answer. For when the user asks for it, or there is something else to do or to talk about meanwhile. Leave it out when you need the answer to go on.',
    }),
  ),
});
type TaskInput = Static<typeof parameters>;

/** An agent in one line for the main agent: its name and what it can be asked for. */
function described(agent: AgentInfo): string {
  const models = agentModels(agent).filter(model => model.id);
  const more = models.length - MODELS_NAMED;
  const levels = optionFor(agent.options, 'thought_level')?.choices ?? [];
  return [
    `- ${agent.name}`,
    models.length &&
      `models ${models
        .slice(0, MODELS_NAMED)
        .map(model => model.id)
        .join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    levels.length && `thinking ${levels.map(level => level.value).join(', ')}`,
  ]
    .filter(Boolean)
    .join('; ');
}

/** The tool's description, with the agents there are now; undefined when the user added none. */
export function taskDescription(agents: AgentInfo[]): string | undefined {
  if (!agents.length) {
    return undefined;
  }
  const open = agents.filter(agent => agent.tasks);
  const closed = agents.filter(agent => !agent.tasks);
  return [
    'Gives one task to another coding agent that the user added to Trivium, waits for it and returns its answer, or lets it go on in the background. The agent works in this project as a session of its own, on its own plan, and can change files.',
    `Use it when the user asks for one of these agents, or for one of their models. The \`subagent\` tool's codex-exec and claude-code are other programs, which this doesn't need.`,
    ...(open.length
      ? [`Agents that take tasks:\n${open.map(described).join('\n')}`]
      : []),
    ...(closed.length
      ? [
          `Agents the user hasn't allowed to take tasks: ${closed.map(agent => agent.name).join(', ')}. The user can, in Settings → Agent → Edit.`,
        ]
      : []),
  ].join('\n\n');
}

const plain = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The agent, model and thinking level a call asks for. Throws with what there is instead, for the main agent to pick from. */
export function resolveTask(
  agents: AgentInfo[],
  {
    agent: name,
    model,
    thinking,
  }: Pick<TaskInput, 'agent' | 'model' | 'thinking'>,
): {agent: AgentInfo; chosen?: {model: string; thinkingLevel?: string}} {
  const agent = agents.find(
    each => plain(each.name) === plain(name) || each.id === name.trim(),
  );
  if (!agent) {
    const names = agents.map(each => each.name).join(', ');
    throw new Error(
      `There is no agent called "${name}". ${names ? `The user added: ${names}.` : 'The user added none.'}`,
    );
  }
  if (!agent.tasks) {
    throw new Error(
      `${agent.name} isn't allowed to take tasks. Ask the user to turn on "Takes tasks from Trivium" for it in Settings → Agent → Edit.`,
    );
  }
  switch (agent.state) {
    case 'needs-auth':
      throw new Error(
        `${agent.name} needs the user to sign in first, in Settings → Agent.`,
      );
    case 'failed':
      throw new Error(
        `${agent.name} can't start: ${agent.error ?? 'it gave no reason'}`,
      );
    case 'installing':
      throw new Error(`${agent.name} is still being downloaded.`);
    default:
  }
  if (model === undefined && thinking === undefined) {
    return {agent};
  }
  const models = agentModels(agent);
  const usual = optionFor(agent.options, 'model');
  const wanted =
    model?.trim() ?? (usual && (agent.defaults[usual.id] ?? usual.value)) ?? '';
  const found = models.find(
    each =>
      each.id.toLowerCase() === wanted.toLowerCase() ||
      each.name.toLowerCase() === wanted.toLowerCase(),
  );
  if (!found) {
    // A level may have been put behind the model, as pi's own models take it.
    const about = plain(wanted.split(':')[0] ?? '');
    const close = models.filter(
      each =>
        plain(each.id).includes(about) || plain(each.name).includes(about),
    );
    const listed = (about && close.length ? close : models).map(
      each => each.id,
    );
    throw new Error(
      `${agent.name} has no model "${wanted}". ${about && close.length ? 'Did you mean' : 'It has'}: ${listed.join(', ')}. The thinking level goes in "thinking".`,
    );
  }
  const level =
    thinking === undefined
      ? undefined
      : found.thinkingLevels.find(
          each =>
            each.toLowerCase() === thinking.trim().toLowerCase() ||
            found.levelNames?.[each]?.toLowerCase() ===
              thinking.trim().toLowerCase(),
        );
  if (thinking !== undefined && level === undefined) {
    throw new Error(
      found.thinkingLevels.length
        ? `${found.id} has no thinking level "${thinking}". It has: ${found.thinkingLevels.join(', ')}.`
        : `${found.id} has no thinking levels to choose from.`,
    );
  }
  return {
    agent,
    chosen: {
      model: found.id,
      ...(level === undefined ? {} : {thinkingLevel: level}),
    },
  };
}

/**
 * What the permission mode says to a tool call the agent asks leave for, by the rules of the permission gate. A call
 * whose files or command can't be told is the user's to judge, unless the mode asks nothing.
 */
export function ruleFor(
  mode: PermissionModeId,
  call: AgentCall,
  cwd: string,
): Decision['action'] {
  const checks = toolParts(call, cwd, () => undefined).flatMap(
    ({name, args}): Array<[string, Record<string, unknown>]> | [undefined] => {
      switch (name) {
        case 'bash':
        case 'read':
          return [[name, args]];
        case 'edit':
        case 'write':
        case 'delete':
        case 'move': {
          const paths = editedPaths(call);
          return paths.length
            ? paths.map(path => ['write', {path}])
            : [undefined];
        }
        default:
          return [undefined];
      }
    },
  );
  const actions = checks.map(check =>
    check
      ? decide(mode, check[0], check[1], cwd, noApprovals()).action
      : mode === 'bypass'
        ? 'allow'
        : 'ask',
  );
  return actions.includes('deny')
    ? 'deny'
    : actions.includes('ask')
      ? 'ask'
      : 'allow';
}

/** The events after which a task's row reads differently. Its text shows only once it is written. */
const SHOWS = new Set([
  'agent_start',
  'message_end',
  'tool_execution_start',
  'tool_execution_update',
  'tool_execution_end',
]);

/** What a run's row says of the work in it: the tool in use, the latest calls and how many there were. */
function workOf(
  run: Run | undefined,
): Pick<SubagentChild, 'current' | 'steps' | 'tools'> {
  const steps = (run?.steps ?? []).filter(
    step => step.tool !== 'think' && step.tool !== 'note',
  );
  const now = steps.findLast(step => step.status === 'running');
  return {
    current: now && {tool: now.tool, target: now.target},
    steps: steps
      .slice(-STEPS_KEPT)
      .map(({tool, target, status}) => ({tool, target, status})),
    tools: steps.length,
  };
}

/** One task: a session of the agent it was given to, for as long as that works on it. */
class Task {
  readonly name: string;
  readonly file: string | undefined;
  /** What names it once it goes on in the background. */
  id: string | undefined;
  private readonly input: TaskInput;
  private readonly chosen: ReturnType<typeof resolveTask>['chosen'];
  private readonly session: AcpSession;
  private readonly tracker = new RunTracker([]);
  private readonly stopping = new AbortController();
  private readonly startedAt = Date.now();

  constructor(
    host: AgentTaskHost,
    input: TaskInput,
    manager: SessionManager,
    changed: () => void,
  ) {
    const {agent, chosen} = resolveTask(host.agents.list(), input);
    this.name = agent.name;
    this.file = manager.getSessionFile();
    this.input = input;
    this.chosen = chosen;
    const {signal} = this.stopping;
    this.session = new AcpSession(
      {
        agents: host.agents,
        ask: (question, answers, closed) =>
          host.ask(question, answers, AbortSignal.any([closed, signal])),
        rule: call => ruleFor(host.permission(), call, manager.getCwd()),
        beforeRun: () => Promise.resolve(),
        changed: () => {},
        counted: () => {},
        failed: host.failed,
      },
      agent.id,
      manager,
      chosen,
    );
    this.session.subscribe(event => {
      this.tracker.apply(event);
      if (SHOWS.has(event.type)) {
        changed();
      }
    });
    signal.addEventListener('abort', () => void this.session.abort(), {
      once: true,
    });
  }

  /** The model it runs on and how much that thinks, as far as the agent says. */
  get on(): string {
    const {options} = this.session.agentInfo;
    const level = optionFor(options, 'thought_level')?.value;
    const on = [
      optionFor(options, 'model')?.value,
      level && `${level} thinking`,
    ]
      .filter(Boolean)
      .join(', ');
    return `${this.name}${on ? ` (${on})` : ''}`;
  }

  /** How it is doing, for its row. */
  child(
    status: SubagentChild['status'] = 'running',
    ending: Pick<SubagentChild, 'output' | 'error'> = {},
  ): SubagentChild {
    const running = status === 'running';
    const {current, ...work} = workOf(this.tracker.current()?.run);
    const model = optionFor(this.session.agentInfo.options, 'model')?.value;
    return {
      agent: this.name,
      task: this.input.task,
      status,
      ...(running && current ? {current} : {}),
      ...work,
      durationMs: Date.now() - this.startedAt,
      ...(model ? {model} : {}),
      ...(this.file ? {sessionFile: this.file} : {}),
      ...(this.id ? {runId: this.id, detached: true} : {}),
      ...(this.id && running ? {liveSince: this.startedAt} : {}),
      ...ending,
    };
  }

  /** Starts the agent and gives it the task. Says how it ended if that came to nothing. */
  async begin(): Promise<SubagentChild | undefined> {
    const {chosen, input} = this;
    try {
      await unlessStopped(this.session.ready(), this.stopping.signal);
      const {options} = this.session.agentInfo;
      const model = optionFor(options, 'model')?.value;
      const thinking = optionFor(options, 'thought_level');
      // An agent may refuse a model it lists, or have other levels for one it never ran here. No other is used in silence.
      if (input.model !== undefined && chosen && model !== chosen.model) {
        throw new Error(
          `it stayed on ${model ?? 'its own model'} instead of ${chosen.model}, so nothing was sent to it.`,
        );
      }
      if (
        chosen?.thinkingLevel !== undefined &&
        thinking?.value !== chosen.thinkingLevel
      ) {
        throw new Error(
          `${chosen.model} has no thinking level "${chosen.thinkingLevel}"${thinking ? `, only ${thinking.choices.map(({value}) => value).join(', ')}` : ''}. Nothing was sent to it.`,
        );
      }
      await this.session.send(input.task);
      return undefined;
    } catch (error) {
      return this.failed(error);
    }
  }

  /** Waits for the agent to be done, and says how it ended. */
  async finish(): Promise<SubagentChild> {
    try {
      await this.session.waitForIdle();
      this.stopping.signal.throwIfAborted();
      const run = this.tracker.current()?.run;
      if (run?.status !== 'done') {
        throw new Error(run?.error ?? 'it ended without an answer');
      }
      return this.child('done', {output: run.answer.trim()});
    } catch (error) {
      return this.failed(error);
    }
  }

  private failed(error: unknown): SubagentChild {
    return this.stopping.signal.aborted
      ? this.child('stopped')
      : this.child('error', {
          error: error instanceof Error ? error.message : String(error),
        });
  }

  stop(): void {
    this.stopping.abort();
  }

  dispose(): void {
    this.session.dispose();
  }
}

/** What the main agent's call for a task returns once that has ended. */
function resultOf(
  child: SubagentChild,
  on: string,
): AgentToolResult<AgentTaskDetails> {
  const {agent, status, output, error} = child;
  const text =
    status === 'done'
      ? `${on} ${output ? `answered:\n\n${output}` : 'finished without a word.'}`
      : status === 'error'
        ? `${agent} failed: ${error}`
        : `The user stopped ${agent}. What it changed so far stays. Don't start it again unless they ask.`;
  return {
    content: [{type: 'text', text}],
    details: {child},
    ...(status === 'error' ? {isError: true} : {}),
  };
}

const firstLine = (text: string): string => {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
};

/**
 * How the main agent hears that a task in the background has ended, and what that sets off. `late` is for one that
 * ended before the session was opened, which can wait for the user's next message.
 */
export function taskMessage(
  child: SubagentChild,
  late = false,
): {
  message: {
    customType: string;
    content: string;
    display: boolean;
    details: AgentTaskDetails;
  };
  options: {triggerTurn?: boolean; deliverAs?: 'followUp' | 'nextTurn'};
} {
  const {agent, runId, status, output, error, durationMs, unreported} = child;
  const ended = status === 'done' || status === 'error';
  const how =
    status === 'done'
      ? 'is done'
      : status === 'error'
        ? 'failed'
        : unreported
          ? 'never reported back: it was stopped, or Trivium was closed or this conversation was forked while it worked'
          : 'was stopped by the user';
  const rest =
    status === 'done'
      ? output
        ? `Its answer:\n\n${output}`
        : 'It gave no answer.'
      : status === 'error'
        ? `The reason: ${error}`
        : "What it changed so far stays. Don't start it again unless the user asks.";
  const content = `Background task ${runId}, which ${agent} had, ${how}${ended && durationMs ? ` after ${elapsed(durationMs)}` : ''}.\nThe task: ${firstLine(child.task)}\n\n${rest}`;
  // Nothing for the main agent to do at once about a task the user stopped.
  const tells = ended && !late;
  return {
    message: {
      customType: tells ? TASK_ENDED : TASK_NOTED,
      content,
      display: tells,
      details: {child},
    },
    options: tells
      ? {triggerTurn: true, deliverAs: 'followUp'}
      : late
        ? // Kept back until there is a message, as opening a session is no reason to change its file.
          {deliverAs: 'nextTurn'}
        : {triggerTurn: false},
  };
}

/** How a task ended that nothing here saw end, as its own session has it: with its last answer, or cut short. */
function endedUnseen(launched: SubagentChild, folder: string): SubagentChild {
  const {sessionFile} = launched;
  const child: SubagentChild = {
    ...launched,
    status: 'stopped',
    current: undefined,
    liveSince: undefined,
    durationMs: undefined,
    unreported: true,
  };
  if (
    !sessionFile ||
    !isInside(folder, resolve(sessionFile)) ||
    !existsSync(sessionFile)
  ) {
    return child;
  }
  try {
    const messages = branchMessages(
      SessionManager.open(sessionFile).getBranch(),
    );
    const run = new RunTracker(messages).current()?.run;
    const last = messages.at(-1);
    const how = last?.role === 'assistant' ? last.stopReason : undefined;
    return {
      ...child,
      ...workOf(run),
      ...(how === 'stop'
        ? {status: 'done', output: run?.answer.trim(), unreported: undefined}
        : {}),
      ...(how === 'error'
        ? {status: 'error', error: run?.error, unreported: undefined}
        : {}),
    };
  } catch {
    // Trivium may have been closed in the middle of a line.
    return child;
  }
}

/** The tasks one session has given to other agents, each a session of that agent while it works. */
export class AgentTasks {
  private readonly host: AgentTaskHost;
  private readonly running = new Set<Task>();
  /** The tasks in the background that have ended, by their ids. */
  private readonly ended = new Map<string, SubagentChild>();
  /** What each task in the background ends with, by its id. */
  private readonly ends = new Map<string, Promise<SubagentChild>>();
  /** Those that the main agent stopped, whose end it has from that. */
  private readonly told = new Set<string>();
  private closed = false;

  constructor(host: AgentTaskHost) {
    this.host = host;
  }

  private byFile(file: string): Task | undefined {
    return [...this.running].find(
      task => task.file && resolve(task.file) === resolve(file),
    );
  }

  has(file: string): boolean {
    return this.byFile(file) !== undefined;
  }

  /** Stops one task. The main agent hears that the user did. */
  stop(file: string): void {
    this.byFile(file)?.stop();
  }

  /** Stops them all, as their session is closed. Nobody hears of it any more. */
  dispose(): void {
    this.closed = true;
    for (const task of this.running) {
      task.stop();
      task.dispose();
    }
  }

  /** The folder with the sessions of its tasks. */
  private get folder(): string {
    const parent = this.host.sessionFile();
    return join(dirname(parent), basename(parent, '.jsonl'));
  }

  private manager(cwd: string): SessionManager {
    return this.host.sessionFile().endsWith('.jsonl')
      ? SessionManager.create(cwd, join(this.folder, randomUUID()))
      : SessionManager.inMemory(cwd);
  }

  async run(
    input: TaskInput,
    cwd: string,
    signal: AbortSignal | undefined,
    onUpdate: AgentToolUpdateCallback<AgentTaskDetails> | undefined,
  ): Promise<AgentToolResult<AgentTaskDetails>> {
    const show = () =>
      task.id
        ? this.host.moved()
        : onUpdate?.({content: [], details: {child: task.child()}});
    const task = new Task(this.host, input, this.manager(cwd), show);
    this.running.add(task);
    const stop = () => task.stop();
    signal?.addEventListener('abort', stop, {once: true});
    if (signal?.aborted) {
      stop();
    }
    show();
    try {
      const failed = await task.begin();
      if (!failed && input.background) {
        return this.leave(task);
      }
      return resultOf(failed ?? (await task.finish()), task.on);
    } finally {
      // The run's Stop is not for a task that goes on after its call.
      signal?.removeEventListener('abort', stop);
      if (!task.id) {
        this.close(task);
      }
    }
  }

  private close(task: Task): void {
    this.running.delete(task);
    task.dispose();
  }

  /** Lets a task go on in the background, and says so to the main agent. */
  private leave(task: Task): AgentToolResult<AgentTaskDetails> {
    const id = randomUUID().slice(0, 8);
    task.id = id;
    this.host.left(id, task.name);
    this.ends.set(
      id,
      task.finish().then(child => {
        this.ended.set(id, child);
        this.close(task);
        if (!this.closed) {
          this.host.ended(child, this.told.has(id));
        }
        return child;
      }),
    );
    return {
      content: [
        {
          type: 'text',
          text: `${task.on} works on it in the background now, as task ${id}. It isn't done: don't give it again, and don't wait or look for it. Go on with something else or end your turn, and a message will bring its answer. It works in this same folder, so until then leave the files alone that it may change.`,
        },
      ],
      details: {child: task.child()},
    };
  }

  /** The tasks in the background and what each is doing; with `stop`, ends the one of that id. */
  async status(
    stop: string | undefined,
  ): Promise<AgentToolResult<AgentTaskDetails | undefined>> {
    const open = [...this.running].filter(task => task.id);
    const say = (text: string, child?: SubagentChild) => ({
      content: [{type: 'text' as const, text}],
      details: child && {child},
    });
    if (stop === undefined) {
      return say(
        open.length
          ? open
              .map(task => {
                const {current, tools, durationMs = 0} = task.child();
                const now = current
                  ? `now ${current.tool} ${current.target}`
                  : 'thinking';
                return `- ${task.id}: ${task.on}, for ${elapsed(durationMs)}, ${tools} tool calls so far, ${now}. The task: ${firstLine(task.child().task)}`;
              })
              .join('\n')
          : 'No task is in the background. A message brought how each one ended.',
      );
    }
    const id = stop.trim();
    const task = open.find(each => each.id === id);
    const end = this.ends.get(id);
    if (!task || !end) {
      throw new Error(
        `No task "${id}" is in the background.${open.length ? ` There is: ${open.map(each => each.id).join(', ')}.` : ''}`,
      );
    }
    this.told.add(id);
    task.stop();
    const child = await end;
    // It may have been done just before.
    return say(
      child.status === 'stopped'
        ? `Stopped ${task.name}. What it changed so far stays.`
        : taskMessage(child).message.content,
      child,
    );
  }

  /** Shows the tasks in the background as they are now, where their steps have how they began. */
  attach(runs: Run[]): Run[] {
    const now = (id: string) =>
      [...this.running].find(task => task.id === id)?.child() ??
      this.ended.get(id);
    for (const {subagent} of runs.flatMap(run => run.steps)) {
      if (subagent) {
        subagent.children = subagent.children.map(
          child => (child.detached && child.runId && now(child.runId)) || child,
        );
      }
    }
    return runs;
  }

  /**
   * Goes by what the conversation says of its tasks in the background, as it is opened or has gone back to an earlier
   * message. One that it no longer has is stopped: nobody would see it work, or hear of it. Gives back those that ended
   * without the main agent hearing of it, such as with Trivium.
   */
  follow(messages: AgentMessage[]): SubagentChild[] {
    const known = new Set<string>();
    const open = new Map<string, SubagentChild>();
    for (const message of messages) {
      if (
        (message.role !== 'toolResult' && message.role !== 'custom') ||
        !isTask(message.details)
      ) {
        continue;
      }
      const {child} = message.details;
      if (!child.detached || !child.runId) {
        continue;
      }
      known.add(child.runId);
      if (child.status === 'running') {
        open.set(child.runId, child);
      } else {
        open.delete(child.runId);
        this.ended.set(child.runId, child);
      }
    }
    for (const task of this.running) {
      if (task.id && !known.has(task.id)) {
        this.told.add(task.id);
        task.stop();
      }
      open.delete(task.id ?? '');
    }
    return [...open].map(([id, launched]) => {
      const child = this.ended.get(id) ?? endedUnseen(launched, this.folder);
      this.ended.set(id, child);
      return child;
    });
  }
}

const statusParameters = Type.Object({
  stop: Type.Optional(
    Type.String({
      description:
        'The id of a task to stop, when the user asks for that or its work is no longer needed.',
    }),
  ),
});

/** The tools with which pi's main agent hands tasks to other agents. They name the agents there are as each run begins. */
export function agentTaskTool(tasks: AgentTasks, agents: () => AgentInfo[]) {
  return (pi: ExtensionAPI) => {
    let shown: string | undefined;
    const register = () => {
      const description = taskDescription(agents());
      if (description === undefined || description === shown) {
        return;
      }
      shown = description;
      const tool: ToolDefinition<typeof parameters, AgentTaskDetails> = {
        name: AGENT_TASK_TOOL,
        label: 'Agent task',
        description,
        promptSnippet: `${AGENT_TASK_TOOL}: give a task to another coding agent, such as ${agents()[0]?.name ?? 'Codex'}`,
        parameters,
        execute: (_id, input, signal, onUpdate, ctx) =>
          tasks.run(input, ctx.cwd, signal, onUpdate),
      };
      pi.registerTool(tool);
      if (!agents().some(agent => agent.tasks)) {
        return;
      }
      const status: ToolDefinition<
        typeof statusParameters,
        AgentTaskDetails | undefined
      > = {
        name: AGENT_TASK_STATUS_TOOL,
        label: 'Agent task status',
        description: `Lists the tasks that agents have in the background (\`${AGENT_TASK_TOOL}\` with \`background\`) and what each is doing, or stops one. For when the user asks about them, not to wait: a message comes when one ends.`,
        promptSnippet: `${AGENT_TASK_STATUS_TOOL}: look at the tasks other agents have in the background, or stop one`,
        parameters: statusParameters,
        execute: (_id, {stop}) => tasks.status(stop),
      };
      pi.registerTool(status);
    };
    register();
    // The user may have added an agent, or allowed one, since.
    pi.on('before_agent_start', () => {
      register();
      return undefined;
    });
  };
}
