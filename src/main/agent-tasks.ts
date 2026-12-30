import {randomUUID} from 'node:crypto';
import {basename, dirname, join, resolve} from 'node:path';
import {
  type AgentToolResult,
  type AgentToolUpdateCallback,
  type ExtensionAPI,
  SessionManager,
  type ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {type Static, Type} from 'typebox';
import {
  AGENT_TASK_TOOL,
  type AgentInfo,
  agentModels,
  optionFor,
} from '../shared/acp-agents.ts';
import type {PermissionModeId} from '../shared/permissions.ts';
import type {SubagentChild} from '../shared/protocol.ts';
import type {AcpAgents} from './acp-agents.ts';
import {type AgentCall, editedPaths, toolParts} from './acp-events.ts';
import {AcpSession, type AcpSessionHost, unlessStopped} from './acp-session.ts';
import {type Decision, decide, noApprovals} from './permission-gate.ts';
import {RunTracker} from './transcript.ts';

/** What tasks reach in Trivium. */
export interface AgentTaskHost {
  agents: AcpSessionHost['agents'] & Pick<AcpAgents, 'list'>;
  /** The file of the session that hands out the tasks. Each task's own goes in the folder named after it. */
  sessionFile: () => string;
  /** The permission mode now, which the agent's own requests follow. */
  permission: () => PermissionModeId;
  ask: AcpSessionHost['ask'];
  failed: (error: unknown) => void;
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
    'Gives one task to another coding agent that the user added to Trivium, waits for it and returns its answer. The agent works in this project as a session of its own, on its own plan, and can change files.',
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

/** The tasks one session has given to other agents, each a session of that agent while it works. */
export class AgentTasks {
  private readonly host: AgentTaskHost;
  /** What stops each task that is under way, by its session file. */
  private readonly running = new Map<string, AbortController>();

  constructor(host: AgentTaskHost) {
    this.host = host;
  }

  has(file: string): boolean {
    return this.running.has(resolve(file));
  }

  /** Stops one task. The main agent hears that the user did. */
  stop(file: string): void {
    this.running.get(resolve(file))?.abort();
  }

  /** Stops them all, as their session is closed. */
  dispose(): void {
    for (const stop of this.running.values()) {
      stop.abort();
    }
  }

  private manager(cwd: string): SessionManager {
    const parent = this.host.sessionFile();
    return parent.endsWith('.jsonl')
      ? SessionManager.create(
          cwd,
          join(dirname(parent), basename(parent, '.jsonl'), randomUUID()),
        )
      : SessionManager.inMemory(cwd);
  }

  async run(
    input: TaskInput,
    cwd: string,
    signal: AbortSignal | undefined,
    onUpdate: AgentToolUpdateCallback<AgentTaskDetails> | undefined,
  ): Promise<AgentToolResult<AgentTaskDetails>> {
    const {agent, chosen} = resolveTask(this.host.agents.list(), input);
    const {name} = agent;
    const manager = this.manager(cwd);
    const file = manager.getSessionFile();
    const stop = new AbortController();
    const ended = AbortSignal.any([stop.signal, ...(signal ? [signal] : [])]);
    const session = new AcpSession(
      {
        agents: this.host.agents,
        ask: (question, answers, closed) =>
          this.host.ask(question, answers, AbortSignal.any([closed, ended])),
        rule: call => ruleFor(this.host.permission(), call, cwd),
        beforeRun: () => Promise.resolve(),
        changed: () => {},
        counted: () => {},
        failed: this.host.failed,
      },
      agent.id,
      manager,
      chosen,
    );
    const startedAt = Date.now();
    const tracker = new RunTracker([]);
    const child = (
      status: SubagentChild['status'],
      ending: Pick<SubagentChild, 'output' | 'error'> = {},
    ): SubagentChild => {
      const steps = (tracker.current()?.run.steps ?? []).filter(
        step => step.tool !== 'think' && step.tool !== 'note',
      );
      const now = steps.findLast(step => step.status === 'running');
      const model = optionFor(session.agentInfo.options, 'model')?.value;
      return {
        agent: name,
        task: input.task,
        status,
        ...(now && status === 'running'
          ? {current: {tool: now.tool, target: now.target}}
          : {}),
        steps: steps
          .slice(-STEPS_KEPT)
          .map(({tool, target, status: how}) => ({tool, target, status: how})),
        tools: steps.length,
        durationMs: Date.now() - startedAt,
        ...(model ? {model} : {}),
        ...(file ? {sessionFile: file} : {}),
        ...ending,
      };
    };
    const show = () =>
      onUpdate?.({content: [], details: {child: child('running')}});
    session.subscribe(event => {
      tracker.apply(event);
      if (SHOWS.has(event.type)) {
        show();
      }
    });
    if (file) {
      this.running.set(resolve(file), stop);
    }
    const abort = () => void session.abort();
    ended.addEventListener('abort', abort, {once: true});
    show();
    try {
      await unlessStopped(session.ready(), ended);
      const {options} = session.agentInfo;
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
      await session.send(input.task);
      await session.waitForIdle();
      ended.throwIfAborted();
      const run = tracker.current()?.run;
      if (run?.status !== 'done') {
        throw new Error(run?.error ?? 'it ended without an answer');
      }
      const answer = run.answer.trim();
      const on = [model, thinking && `${thinking.value} thinking`]
        .filter(Boolean)
        .join(', ');
      return {
        content: [
          {
            type: 'text',
            text: `${name}${on ? ` (${on})` : ''} ${answer ? `answered:\n\n${answer}` : 'finished without a word.'}`,
          },
        ],
        details: {child: child('done', {output: answer})},
      };
    } catch (error) {
      if (ended.aborted) {
        return {
          content: [
            {
              type: 'text',
              text: `The user stopped ${name}. What it changed so far stays. Don't start it again unless they ask.`,
            },
          ],
          details: {child: child('stopped')},
        };
      }
      const reason = error instanceof Error ? error.message : String(error);
      return {
        content: [{type: 'text', text: `${name} failed: ${reason}`}],
        details: {child: child('error', {error: reason})},
        isError: true,
      };
    } finally {
      ended.removeEventListener('abort', abort);
      if (file) {
        this.running.delete(resolve(file));
      }
      session.dispose();
    }
  }
}

/** The tool with which pi's main agent hands a task to another agent. It names the agents there are as each run begins. */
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
    };
    register();
    // The user may have added an agent, or allowed one, since.
    pi.on('before_agent_start', () => {
      register();
      return undefined;
    });
  };
}
