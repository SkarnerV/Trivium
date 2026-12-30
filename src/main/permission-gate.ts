import {homedir} from 'node:os';
import {basename, dirname, relative, resolve, sep} from 'node:path';
import type {
  ExtensionAPI,
  ExtensionContext,
  ToolCallEventResult,
} from '@earendil-works/pi-coding-agent';
import {ADD_AGENT_TOOL, AGENT_TASK_TOOL} from '../shared/acp-agents.ts';
import {joinCommand} from '../shared/connectors.ts';
import type {PermissionModeId} from '../shared/permissions.ts';
import {t} from '../shared/i18n.ts';
import {isInside} from './reader.ts';
import {browserUrl, isLocalUrl, opensBrowser} from './browser-input.ts';
import {
  embeddedCommands,
  subagentAction,
  subagentFields,
} from './subagent-commands.ts';
import {writerOf} from './writer-lock.ts';
import {triviumDir} from './apps.ts';

/**
 * Trivium's permission gate for Code, with the rules PERMISSION_MODES describes and nothing else. It reads the mode
 * on every call, so a change in the composer reaches sessions already running.
 */

export type Decision =
  | {action: 'allow'}
  | {action: 'deny'; reason: string}
  | {action: 'ask'; title: string; remember?: Remembered};

/** What "Allow for this session" approves from then on. */
export type Remembered =
  | {kind: 'command'; prefix: string}
  | {kind: 'edits'}
  | {kind: 'outside'; dir: string};

const FILE_TOOLS = new Set(['read', 'edit', 'write', 'grep', 'find', 'ls']);
const WRITE_TOOLS = new Set(['edit', 'write']);
const SHELL_TOOLS = new Set(['bash', 'powershell']);

/** .env and .env.local, or a file named like config.env, but not .env.example. */
export function isEnvFile(path: string): boolean {
  const name = basename(path);
  return (
    (/\.env$/.test(name) || /\.env\./.test(name)) &&
    !/\.env\.example$/.test(name)
  );
}

/**
 * A command naming a .env file. Only `.env` and `.env.*` count here, so code such as `process.env.HOME` in a
 * `node -e` script doesn't.
 */
export function namesEnvFile(command: string): boolean {
  return command
    .split(/[\s"'`;|&<>()=,]+/)
    .map(token => token.split(/[\\/]/).pop() ?? '')
    .some(
      name =>
        (name === '.env' || name.startsWith('.env.')) &&
        name !== '.env.example',
    );
}

/** Commands that only read, whatever they are given. */
const READERS = new Set([
  'cat',
  'head',
  'tail',
  'less',
  'wc',
  'grep',
  'rg',
  'ls',
  'dir',
  'tree',
  'pwd',
  'cd',
  'echo',
  'printf',
  'which',
  'where',
  'type',
  'file',
  'stat',
  'du',
  'df',
  'diff',
  'cut',
  'uniq',
  'basename',
  'dirname',
  'realpath',
  'date',
  'whoami',
  'true',
]);
const GIT_READERS = new Set([
  'status',
  'log',
  'diff',
  'show',
  'rev-parse',
  'ls-files',
  'blame',
  'describe',
  'shortlog',
]);

/** The options with which a command that otherwise reads writes a file or runs a program. */
const WRITING_OPTIONS: Partial<Record<string, RegExp>> = {
  file: /^(-[a-zA-Z]*C|--compile)/,
  find: /^-(exec|ok|delete|fprint|fls)/,
  git: /^--output/,
  less: /^(-[a-zA-Z]*[oO]|--log-file|--LOG-FILE)/,
  rg: /^--(pre|hostname-bin)(=|$)/,
  sort: /^(-[a-zA-Z]*o|--o|--compress)/,
  tree: /^-[a-zA-Z]*[oR]/,
};

/**
 * Whether a command only reads: each part of a pipe or chain is a reader, and nothing writes through a redirect,
 * substitutes another command or reaches an option that changes files or runs a program.
 */
export function onlyReads(command: string): boolean {
  const plain = command
    .replace(/\d?>&\d/g, '')
    .replace(/\d?>\s*\/dev\/null/g, '');
  if (/[>`]|\$\(|<[<(]/.test(plain)) {
    return false;
  }
  return plain
    .split(/[;&|\n]/)
    .map(part => part.replace(/["']/g, '').trim().split(/\s+/))
    .every(([word = '', ...args]) => {
      if (!word) {
        return true;
      }
      if (args.some(arg => WRITING_OPTIONS[word]?.test(arg))) {
        return false;
      }
      if (word === 'git') {
        return GIT_READERS.has(args[0] ?? '');
      }
      if (word === 'uniq') {
        // A second file is where it writes.
        return args.filter(arg => !arg.startsWith('-')).length < 2;
      }
      return word === 'find' || word === 'sort' || READERS.has(word);
    });
}

/** What Approve for me asks about: removing folders, sudo and git push, wherever they sit in the command. */
export function isRisky(command: string): boolean {
  return (
    /\brm\s+(?:-\S+\s+)*-(?:[a-zA-Z]*[rR][a-zA-Z]*|-recursive)\b/.test(
      command,
    ) ||
    /\bsudo\b/.test(command) ||
    /\bgit(?:\s+-\S+(?:\s+[^\s-]\S*)?)*\s+push\b/.test(command)
  );
}

/** The words "Allow for this session" approves: `git push`, `npm test`, or a lone `rm`. */
export function commandPrefix(command: string): string {
  const [word = '', next] = command.trim().split(/\s+/);
  return next && /^[a-z][\w:-]*$/.test(next) ? `${word} ${next}` : word;
}

export function targetPath(
  input: Record<string, unknown>,
  cwd: string,
): string {
  const raw =
    typeof input.path === 'string' && input.path.trim()
      ? input.path.trim().replace(/^@/, '')
      : '.';
  const expanded =
    raw === '~'
      ? homedir()
      : raw.startsWith('~/') || raw.startsWith(`~${sep}`)
        ? homedir() + raw.slice(1)
        : raw;
  return resolve(cwd, expanded);
}

export interface Approvals {
  commands: Set<string>;
  edits: boolean;
  outside: Set<string>;
}

export const noApprovals = (): Approvals => ({
  commands: new Set(),
  edits: false,
  outside: new Set(),
});

const ENV_REASON =
  'Blocked: .env files are off limits. Ask the user for the values you need.';

const SETTINGS_REASON =
  "Blocked: Trivium's settings say which site gets each saved sign-in, so only the user changes them, in Settings.";

/** Trivium's own settings file, which says where each saved sign-in may be typed. */
export function isTriviumSettings(path: string, home = triviumDir): boolean {
  const settings = resolve(home, 'settings.json');
  return process.platform === 'win32'
    ? resolve(path).toLowerCase() === settings.toLowerCase()
    : resolve(path) === settings;
}

/** A command naming Trivium's settings file, which only one that only reads may. */
export function changesTriviumSettings(
  command: string,
  home = triviumDir,
): boolean {
  const named = command
    .toLowerCase()
    .replaceAll('\\', '/')
    // posix basename doesn't split a Windows path, so the folder name is taken from slashes on every system.
    .includes(
      `${basename(home.replaceAll('\\', '/')).toLowerCase()}/settings.json`,
    );
  return named && !onlyReads(command);
}

/** Whether a mode asks about a shell command, whoever is to run it: the shell tool, or pi-subagents for a call's gate. */
function asksAbout(
  mode: PermissionModeId,
  command: string,
  approved: Approvals,
): boolean {
  if (mode === 'bypass' || approved.commands.has(commandPrefix(command))) {
    return false;
  }
  return mode === 'auto' ? isRisky(command) : !onlyReads(command);
}

/**
 * A `subagent` call can make pi-subagents run shell commands itself (subagent-commands.ts), past every tool this gate
 * sees, so each is judged as the shell tool's would be. A script whose commands can't be read is asked about whole.
 */
function decideSubagent(
  mode: PermissionModeId,
  input: Record<string, unknown>,
  cwd: string,
  approved: Approvals,
  settled: boolean,
): Decision {
  const {commands, unknown} = embeddedCommands(input, cwd, settled);
  if (commands.some(namesEnvFile)) {
    return {action: 'deny', reason: ENV_REASON};
  }
  if (commands.some(command => changesTriviumSettings(command))) {
    return {action: 'deny', reason: SETTINGS_REASON};
  }
  if (mode === 'bypass') {
    return {action: 'allow'};
  }
  const asking = [...new Set(commands)].filter(command =>
    asksAbout(mode, command, approved),
  );
  const command = asking.join('\n');
  if (unknown !== undefined) {
    // Never remembered: the next script may be another one.
    return {
      action: 'ask',
      title: asking.length
        ? t(
            "Run subagents with commands that can't be checked first?\n\n{name}\n\nThey also run:\n{command}",
            {name: unknown, command},
          )
        : t(
            "Run subagents with commands that can't be checked first?\n\n{name}",
            {name: unknown},
          ),
    };
  }
  if (!asking.length) {
    return {action: 'allow'};
  }
  return {
    action: 'ask',
    title: t('Run this command when the subagent finishes?\n\n{command}', {
      command,
    }),
    ...(asking.length === 1
      ? {remember: {kind: 'command', prefix: commandPrefix(command)}}
      : {}),
  };
}

/**
 * The launch tool's start and restart run a shell task from tasks.json, so they are a command to every mode: asked
 * about where commands are, and "Allow for this session" covers that task. Stop and status change nothing it made.
 */
function decideLaunch(
  mode: PermissionModeId,
  input: Record<string, unknown>,
  approved: Approvals,
): Decision {
  if (input.action !== 'start' && input.action !== 'restart') {
    return {action: 'allow'};
  }
  if (mode === 'auto' || mode === 'bypass') {
    return {action: 'allow'};
  }
  const name = typeof input.task === 'string' ? input.task.trim() : '';
  const prefix = `launch ${name}`;
  if (approved.commands.has(prefix)) {
    return {action: 'allow'};
  }
  return {
    action: 'ask',
    title: t(
      input.action === 'restart' ? 'Restart {name}?' : 'Launch {name}?',
      {name},
    ),
    remember: {kind: 'command', prefix},
  };
}

/**
 * The browser tool's pages on this computer open at once. Another site, and JavaScript the agent runs in a page, are
 * asked about where commands are, and so is filling in a saved sign-in; "Allow for this session" covers that site,
 * scripts, or sign-ins.
 */
function decideBrowser(
  mode: PermissionModeId,
  input: Record<string, unknown>,
  approved: Approvals,
): Decision {
  if (mode === 'auto' || mode === 'bypass') {
    return {action: 'allow'};
  }
  if (input.action === 'evaluate') {
    const prefix = 'browser evaluate';
    if (approved.commands.has(prefix)) {
      return {action: 'allow'};
    }
    const expression =
      typeof input.expression === 'string' ? input.expression : '';
    return {
      action: 'ask',
      title: t('Run this script in the page?\n\n{expression}', {expression}),
      remember: {kind: 'command', prefix},
    };
  }
  if (
    input.action === 'type' &&
    typeof input.text === 'string' &&
    input.text.includes('{{credential:')
  ) {
    // The tool fills a sign-in only on its own site; this asks before the agent uses one at all.
    const prefix = 'browser credential';
    if (approved.commands.has(prefix)) {
      return {action: 'allow'};
    }
    return {
      action: 'ask',
      title: t('Let the agent fill in your saved sign-in for this page?'),
      remember: {kind: 'command', prefix},
    };
  }
  if (
    (input.action !== 'open' && input.action !== 'navigate') ||
    typeof input.url !== 'string'
  ) {
    return {action: 'allow'};
  }
  let url: string;
  try {
    url = browserUrl(input.url);
  } catch {
    // The tool says what's wrong with it.
    return {action: 'allow'};
  }
  if (url === 'about:blank' || isLocalUrl(url)) {
    return {action: 'allow'};
  }
  const prefix = `browser ${new URL(url).host}`;
  if (approved.commands.has(prefix)) {
    return {action: 'allow'};
  }
  return {
    action: 'ask',
    title: t('Open this page in the browser?\n\n{url}', {url}),
    remember: {kind: 'command', prefix},
  };
}

/**
 * Adding an agent changes Trivium's settings, a file outside the project, and starts a program that follows none of
 * these rules, now and in each session on it. So all that decides what runs is shown, and approving one covers no other.
 */
function decideAgent(
  mode: PermissionModeId,
  input: Record<string, unknown>,
): Decision {
  if (mode === 'bypass') {
    return {action: 'allow'};
  }
  const {name, command, env} = input;
  const words = Array.isArray(command) ? command.map(String) : [];
  const variables = Object.entries(env ?? {}).map(
    ([key, value]) => `${key}=${String(value)}`,
  );
  return {
    action: 'ask',
    title: t('Add {name} to Trivium and start it?\n\n{command}', {
      name: typeof name === 'string' ? name.trim() : '',
      command: [joinCommand(words), ...variables].join('\n'),
    }),
  };
}

/**
 * A task for another agent sends it what the task says and has it work here, where it asks for leave itself: by these
 * rules, as far as it asks. So handing one over is asked about where commands are, and allowing it covers that agent.
 */
function decideTask(
  mode: PermissionModeId,
  input: Record<string, unknown>,
  approved: Approvals,
): Decision {
  const agent = typeof input.agent === 'string' ? input.agent.trim() : '';
  const prefix = `${AGENT_TASK_TOOL} ${agent}`;
  if (mode === 'auto' || mode === 'bypass' || approved.commands.has(prefix)) {
    return {action: 'allow'};
  }
  return {
    action: 'ask',
    title: t('Give {agent} this task?\n\n{task}', {
      agent,
      task: typeof input.task === 'string' ? input.task : '',
    }),
    remember: {kind: 'command', prefix},
  };
}

const PLAN_REASON =
  "Blocked: the permission mode is Plan mode, so no file may be changed. Don't try it another way; put the change in your plan, and the user picks another mode to have it made.";

/** What a `subagent` call may do in Plan mode besides starting an agent that only reads. */
const PLAN_ACTIONS = new Set([
  'children.list',
  'get',
  'guide',
  'interrupt',
  'list',
  'models',
  'status',
  'steer',
  'stop',
  'validate',
]);

/** Whether a `subagent` call may change a file: by the agent it starts, the report it saves or the action it takes. */
function subagentChanges(input: Record<string, unknown>, cwd: string): boolean {
  const action = subagentAction(input);
  return (
    (action !== undefined && !PLAN_ACTIONS.has(action)) ||
    writerOf('subagent', input, cwd) !== undefined ||
    // pi-subagents saves the report there itself, also for an agent that only reads.
    subagentFields(input, 'output').some(
      output => typeof output === 'string' && output !== 'false',
    )
  );
}

/**
 * Plan mode: Always ask, except that an edit is refused rather than asked about, and no earlier approval of a command
 * counts, since what was approved while making changes may make some. An agent that may write is refused too: one on
 * another program's runner loads no gate of its own.
 */
function decidePlan(
  toolName: string,
  input: Record<string, unknown>,
  cwd: string,
  approved: Approvals,
  settled: boolean,
): Decision {
  const runsCommands = SHELL_TOOLS.has(toolName) || toolName === 'subagent';
  const decision = decide(
    'ask',
    toolName,
    input,
    cwd,
    runsCommands ? noApprovals() : approved,
    settled,
  );
  if (decision.action === 'deny') {
    return decision;
  }
  if (
    WRITE_TOOLS.has(toolName) ||
    toolName === ADD_AGENT_TOOL ||
    toolName === AGENT_TASK_TOOL ||
    (toolName === 'subagent' && subagentChanges(input, cwd))
  ) {
    return {action: 'deny', reason: PLAN_REASON};
  }
  return decision.action === 'ask' && runsCommands
    ? {action: 'ask', title: decision.title}
    : decision;
}

/**
 * The gate's answer for one tool call, before anyone is asked. `settled` is false when other calls of the same reply
 * are still to run, which can rewrite a script this call names.
 */
export function decide(
  mode: PermissionModeId,
  toolName: string,
  input: Record<string, unknown>,
  cwd: string,
  approved: Approvals,
  settled = true,
): Decision {
  if (mode === 'plan') {
    return decidePlan(toolName, input, cwd, approved, settled);
  }
  const allow = {action: 'allow'} as const;
  if (SHELL_TOOLS.has(toolName)) {
    const command = typeof input.command === 'string' ? input.command : '';
    if (namesEnvFile(command)) {
      return {action: 'deny', reason: ENV_REASON};
    }
    if (changesTriviumSettings(command)) {
      return {action: 'deny', reason: SETTINGS_REASON};
    }
    // A browser window of the agent's own, in every mode that asks anything: the browser tool is the way to a page.
    if (
      mode !== 'bypass' &&
      opensBrowser(command) &&
      !approved.commands.has(commandPrefix(command))
    ) {
      return {
        action: 'ask',
        title: t(
          'Open a browser outside Trivium?\n\n{command}\n\nThe agent can use the Browser tab in the side panel instead.',
          {command},
        ),
        remember: {kind: 'command', prefix: commandPrefix(command)},
      };
    }
    if (!asksAbout(mode, command, approved)) {
      return allow;
    }
    return {
      action: 'ask',
      title: t('Run this command?\n\n{command}', {command}),
      remember: {kind: 'command', prefix: commandPrefix(command)},
    };
  }
  if (toolName === 'subagent') {
    return decideSubagent(mode, input, cwd, approved, settled);
  }
  if (toolName === 'launch') {
    return decideLaunch(mode, input, approved);
  }
  if (toolName === 'browser') {
    return decideBrowser(mode, input, approved);
  }
  if (toolName === ADD_AGENT_TOOL) {
    return decideAgent(mode, input);
  }
  if (toolName === AGENT_TASK_TOOL) {
    return decideTask(mode, input, approved);
  }
  if (!FILE_TOOLS.has(toolName)) {
    return allow;
  }
  const path = targetPath(input, cwd);
  if (isEnvFile(path)) {
    return {action: 'deny', reason: ENV_REASON};
  }
  const writes = WRITE_TOOLS.has(toolName);
  if (writes && isTriviumSettings(path)) {
    return {action: 'deny', reason: SETTINGS_REASON};
  }
  if (mode === 'bypass') {
    return allow;
  }
  if (!isInside(cwd, path)) {
    if (
      (mode === 'auto' && !writes) ||
      [...approved.outside].some(dir => isInside(dir, path))
    ) {
      return allow;
    }
    const dir = writes || toolName === 'read' ? dirname(path) : path;
    return {
      action: 'ask',
      title: writes
        ? t('Change a file outside the project?\n\n{path}', {path})
        : t('Read outside the project?\n\n{path}', {path}),
      remember: {kind: 'outside', dir},
    };
  }
  if (!writes || mode === 'edits' || mode === 'auto' || approved.edits) {
    return allow;
  }
  return {
    action: 'ask',
    title: t('Edit this file?\n\n{path}', {path: relative(cwd, path)}),
    remember: {kind: 'edits'},
  };
}

function rememberLabel(remember: Remembered): string {
  if (remember.kind === 'command') {
    return t('Allow `{prefix}` for this session', {prefix: remember.prefix});
  }
  if (remember.kind === 'edits') {
    return t('Allow edits in the project for this session');
  }
  return t('Allow {dir} for this session', {dir: remember.dir});
}

/** Whether the reply that made this call made no other: pi checks every call of a reply before it runs any of them. */
function onlyCall(ctx: ExtensionContext, toolCallId: string): boolean {
  const branch = ctx.sessionManager?.getBranch() ?? [];
  for (let index = branch.length - 1; index >= 0; index--) {
    const entry = branch[index];
    if (entry.type !== 'message' || entry.message.role !== 'assistant') {
      continue;
    }
    const calls = entry.message.content.filter(
      part => part.type === 'toolCall',
    );
    if (calls.some(call => call.id === toolCallId)) {
      return calls.length === 1;
    }
  }
  return true;
}

export const PLAN_PROMPT = `The user chose Plan mode. Work out how to do what they ask, but do not do it yet: change nothing, with any tool. Edits are refused, and commands that do more than read need the user's approval.
Read what you need first. Ask when a choice is the user's to make. Then end your turn with a short, concrete plan: what changes in which files, and how to check it. To have it carried out, the user picks another permission mode; do not start before.`;

/** The extension, with the mode read from Trivium's settings each time. */
export function permissionGate(mode: () => PermissionModeId) {
  return (pi: ExtensionAPI) => {
    const approved = noApprovals();
    pi.on('before_agent_start', event =>
      mode() === 'plan'
        ? {systemPrompt: `${event.systemPrompt}\n\n${PLAN_PROMPT}`}
        : undefined,
    );
    pi.on(
      'tool_call',
      async (
        event,
        ctx: ExtensionContext,
      ): Promise<ToolCallEventResult | undefined> => {
        const settled =
          event.toolName !== 'subagent' || onlyCall(ctx, event.toolCallId);
        const decision = decide(
          mode(),
          event.toolName,
          event.input,
          ctx.cwd,
          approved,
          settled,
        );
        if (decision.action === 'allow') {
          return undefined;
        }
        if (decision.action === 'deny') {
          return {block: true, reason: decision.reason};
        }
        if (!ctx.hasUI) {
          return {
            block: true,
            reason:
              "Blocked: this needs the user's approval, and no one can answer here.",
          };
        }
        const yes = t('Allow');
        const always = decision.remember && rememberLabel(decision.remember);
        const no = t('Deny');
        const noWithNote = t('Deny and say what to do instead');
        const answer = await ctx.ui.select(decision.title, [
          yes,
          ...(always ? [always] : []),
          no,
          noWithNote,
        ]);
        if (answer === yes) {
          return undefined;
        }
        if (decision.remember && answer === always) {
          const {remember} = decision;
          if (remember.kind === 'command') {
            approved.commands.add(remember.prefix);
          } else if (remember.kind === 'edits') {
            approved.edits = true;
          } else {
            approved.outside.add(remember.dir);
          }
          return undefined;
        }
        const note =
          answer === noWithNote
            ? (await ctx.ui.input(t('What should it do instead?')))?.trim()
            : undefined;
        return {
          block: true,
          reason: note
            ? `The user denied this and said: ${note}`
            : "The user denied this. Don't try it another way; ask them what they want.",
        };
      },
    );
  };
}
