import {isAbsolute, relative} from 'node:path';
import {stripVTControlCharacters} from 'node:util';
import type {
  ContentBlock,
  RequestPermissionRequest,
  SessionConfigOption,
  SessionConfigSelectOption,
  SessionModeState,
  ToolCall,
  ToolCallUpdate,
  ToolKind,
} from '@agentclientprotocol/sdk';
import type {
  ImageContent,
  JsonObject,
  TextContent,
} from '@earendil-works/pi-ai';
import {formatPatch, structuredPatch} from 'diff';
import {
  type AgentChoice,
  type AgentOption,
  optionFor,
  SESSION_MODES,
} from '../shared/acp-agents.ts';
import {splitCommand} from '../shared/connectors.ts';
import {t} from '../shared/i18n.ts';
import {isInside} from './reader.ts';

/** What an agent says over ACP, turned into what the thread, the message box and the question card already show. */

function choiceOf(
  choice: SessionConfigSelectOption,
  group?: string,
): AgentChoice {
  return {
    value: choice.value,
    name: choice.name,
    ...(choice.description ? {description: choice.description} : {}),
    ...(group ? {group} : {}),
  };
}

/** The options a session has, with its modes among them when the agent lists those apart. */
export function readOptions(state: {
  configOptions?: SessionConfigOption[] | null;
  modes?: SessionModeState | null;
}): AgentOption[] {
  const options = (state.configOptions ?? []).flatMap(
    (option): AgentOption[] =>
      option.type === 'select'
        ? [
            {
              id: option.id,
              name: option.name,
              ...(option.description ? {description: option.description} : {}),
              ...(option.category ? {category: option.category} : {}),
              value: option.currentValue,
              choices: option.options.flatMap(entry =>
                'group' in entry
                  ? entry.options.map(choice => choiceOf(choice, entry.name))
                  : [choiceOf(entry)],
              ),
            },
          ]
        : [],
  );
  const {modes} = state;
  if (modes?.availableModes.length && !optionFor(options, 'mode')) {
    options.push({
      id: SESSION_MODES,
      name: 'Mode',
      category: 'mode',
      value: modes.currentModeId,
      choices: modes.availableModes.map(mode =>
        choiceOf({...mode, value: mode.id}),
      ),
    });
  }
  return options;
}

/** What a block of an agent's message says as Markdown, which is what the thread draws. */
export function blockText(block: ContentBlock): string {
  switch (block.type) {
    case 'text':
      return block.text;
    case 'resource_link':
      return `[${block.title ?? block.name}](${block.uri})`;
    case 'resource':
      return 'text' in block.resource ? block.resource.text : '';
    default:
      return '';
  }
}

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A tool call with all that its agent has told of it so far. */
export interface AgentCall extends ToolCall {
  /** What its command printed. */
  printed?: string;
  exitCode?: number;
}

/** The kinds of the tools that coding agents have in common, for one that names its tool without saying the kind. */
const KINDS = new Map<string, ToolKind>([
  ['bash', 'execute'],
  ['read', 'read'],
  ['write', 'edit'],
  ['edit', 'edit'],
]);

/** Whether a title is no more than a tool's name, which says nothing of what it does here. */
const isBareName = (title: string): boolean => /^[\w-]+$/.test(title);

/** The most of what a command prints that a step keeps, from its end, as with pi's own commands. */
const MAX_PRINTED = 50 * 1024;

/**
 * Takes a tool call's update in: what it leaves out stays, and its lists replace the earlier ones. This version of ACP
 * has no field for a command that prints, so agents tell of that beside the update, each time what is new.
 */
export function mergeCall(
  call: AgentCall | undefined,
  update: ToolCall | ToolCallUpdate,
): AgentCall {
  const given = Object.fromEntries(
    Object.entries(update).filter(
      ([, value]) => value !== undefined && value !== null,
    ),
  );
  const beside = (name: string): JsonObject => {
    const value = update._meta?.[name];
    return isObject(value) ? value : {};
  };
  const {data} = {
    ...beside('terminal_output'),
    ...beside('terminal_output_delta'),
  };
  const exitCode = beside('terminal_exit').exit_code;
  return {
    title: '',
    ...call,
    ...given,
    ...(typeof data === 'string'
      ? {printed: `${call?.printed ?? ''}${data}`.slice(-MAX_PRINTED)}
      : {}),
    ...(typeof exitCode === 'number' ? {exitCode} : {}),
    toolCallId: update.toolCallId,
  };
}

/** A call with the kind and the file that its tool's name and input tell, where its agent says no more than those. */
function recognized<T extends ToolCall>(call: T): T {
  const kind =
    (call.kind ?? 'other') === 'other'
      ? KINDS.get(call.title.toLowerCase())
      : undefined;
  if (!kind) {
    return call;
  }
  const input = isObject(call.rawInput) ? call.rawInput : {};
  const path = input.file_path ?? input.path;
  return {
    ...call,
    kind,
    ...(typeof path === 'string' && !call.locations?.length
      ? {locations: [{path}]}
      : {}),
  };
}

/** A path as the thread shows it: from the project, or whole when outside it. */
const shownPath = (path: string, cwd: string): string =>
  isAbsolute(path) && isInside(cwd, path)
    ? relative(cwd, path).replaceAll('\\', '/') || '.'
    : path;

/**
 * The patch between two texts. An agent may send only the lines around a change, so what the file holds now tells
 * which lines they are.
 */
function patchOf(
  path: string,
  before: string,
  after: string,
  now: string | undefined,
): string {
  const part = [after, before].find(text => text && now?.includes(text));
  const above =
    part === undefined || now === undefined
      ? 0
      : now.slice(0, now.indexOf(part)).split('\n').length - 1;
  const patch = structuredPatch(path, path, before, after);
  return formatPatch({
    ...patch,
    hunks: patch.hunks.map(hunk => ({
      ...hunk,
      oldStart: hunk.oldStart + above,
      newStart: hunk.newStart + above,
    })),
  });
}

/** A command as it was meant, without the shell that the agent runs it in. */
function plainCommand(command: string): string {
  const [shell = '', flag = '', script, ...others] = splitCommand(command);
  return script !== undefined &&
    !others.length &&
    /(?:^|\/)(?:ba|z)?sh$/.test(shell) &&
    /^-\w*c$/.test(flag)
    ? script
    : command;
}

/** One step of the thread, made from an agent's tool call. */
export interface ToolPart {
  /** The tool of pi's that reads the same, or the kind of tool, which decides how the step is worded. */
  name: string;
  args: JsonObject;
  details?: {patch: string; diff: string} | {exitUnknown: true};
}

/** The steps a tool call makes: one, or one for each file it edits. `read` gives what a file holds now. */
export function toolParts(
  given: AgentCall,
  cwd: string,
  read: (path: string) => string | undefined,
): ToolPart[] {
  const call = recognized(given);
  const raw = isObject(call.rawInput) ? call.rawInput : {};
  const named = call.title.trim().replace(/^`([^`]*)`$/, '$1');
  const input = isBareName(named)
    ? Object.values(raw).find(value => typeof value === 'string')
    : undefined;
  const title = input ? `${named} ${input}` : named;
  const edits = (call.content ?? []).flatMap((item): ToolPart[] => {
    if (item.type !== 'diff') {
      return [];
    }
    const path = shownPath(item.path, cwd);
    if (!item.oldText) {
      return [{name: 'write', args: {path, content: item.newText}}];
    }
    const patch = patchOf(path, item.oldText, item.newText, read(item.path));
    return [{name: 'edit', args: {path}, details: {patch, diff: patch}}];
  });
  if (edits.length && call.kind !== 'delete' && call.kind !== 'move') {
    return edits;
  }
  const path = call.locations?.[0]?.path;
  switch (call.kind) {
    case 'execute':
      return [
        {
          name: 'bash',
          args: {
            ...raw,
            command:
              typeof raw.command === 'string'
                ? plainCommand(raw.command)
                : named,
          },
          // Many agents say that a command ended, not how.
          ...(call.exitCode === undefined
            ? {details: {exitUnknown: true}}
            : {}),
        },
      ];
    case 'read':
    case 'edit':
    case 'delete':
      return [
        path === undefined
          ? {name: 'tool', args: {title, ...raw}}
          : {
              // An edit that is given all of a file writes it anew.
              name:
                call.kind === 'edit' && typeof raw.content === 'string'
                  ? 'write'
                  : call.kind,
              args: {...raw, path: shownPath(path, cwd)},
            },
      ];
    case 'move':
    case 'search':
    case 'fetch':
      return [{name: call.kind, args: {title, ...raw}}];
    default:
      return [{name: 'tool', args: {title, ...raw}}];
  }
}

/** What a command printed as a terminal shows it: without its colors, and each line as it was last written. */
const onScreen = (printed: string): string =>
  stripVTControlCharacters(printed)
    .replaceAll('\r\n', '\n')
    .replace(/[^\n]*\r/g, '')
    .trimEnd();

/**
 * What a tool call gave back, as pi's tools give it: its text and images, or else what its command printed, or its raw
 * output when it has none of these.
 */
export function toolResult(call: AgentCall): Array<TextContent | ImageContent> {
  const content = (call.content ?? []).flatMap(
    (item): Array<TextContent | ImageContent> => {
      if (item.type !== 'content') {
        return [];
      }
      if (item.content.type === 'image') {
        const {data, mimeType} = item.content;
        return [{type: 'image', data, mimeType}];
      }
      // Output is shown as it is, so the fence an agent puts around it to keep Markdown from drawing it goes.
      const text = blockText(item.content).replace(
        /^\s*(`{3,})[^\n`]*\n([\s\S]*?)\n?\1\s*$/,
        '$2',
      );
      return text ? [{type: 'text', text}] : [];
    },
  );
  const {rawOutput, exitCode} = call;
  const printed = onScreen(call.printed ?? '');
  if (!content.length && printed) {
    content.push({type: 'text', text: printed});
  }
  if (exitCode) {
    const ended = `Command exited with code ${exitCode}`;
    content.push({type: 'text', text: content.length ? `\n\n${ended}` : ended});
  }
  if (content.length || rawOutput === undefined || rawOutput === null) {
    return content;
  }
  return [
    {
      type: 'text',
      text:
        typeof rawOutput === 'string'
          ? rawOutput
          : JSON.stringify(rawOutput, null, 2),
    },
  ];
}

/** The files a tool call says it changed, unless it failed. */
export function editedPaths(given: ToolCall): string[] {
  const call = recognized(given);
  if (call.status === 'failed') {
    return [];
  }
  const named =
    call.kind === 'edit' || call.kind === 'delete' || call.kind === 'move'
      ? (call.locations ?? [])
      : [];
  return [
    ...(call.content ?? []).filter(item => item.type === 'diff'),
    ...named,
  ].map(({path}) => path);
}

/** The most of a request's own text a question shows, such as a plan to approve. */
const MAX_QUESTION = 1500;

/** What the question card asks when an agent wants permission for a tool call. */
export function permissionQuestion(
  agent: string,
  call: ToolCall,
  cwd: string,
): string {
  const parts = toolParts(call, cwd, () => undefined);
  const paths = parts.flatMap(({args}) =>
    typeof args.path === 'string' ? [args.path] : [],
  );
  const path = paths.join('\n');
  const command = parts[0]?.args.command;
  switch (parts[0]?.name) {
    case 'bash':
      return t('Let {agent} run this command?\n\n{command}', {
        agent,
        command: typeof command === 'string' ? command : '',
      });
    case 'edit':
    case 'write':
      return paths.length === 1
        ? t('Let {agent} edit this file?\n\n{path}', {agent, path})
        : t('Let {agent} edit these files?\n\n{path}', {agent, path});
    case 'delete':
      return t('Let {agent} delete this file?\n\n{path}', {agent, path});
    default: {
      const about = toolResult({...call, rawOutput: undefined})
        .flatMap(part => (part.type === 'text' ? [part.text] : []))
        .join('\n');
      const {title, rawInput} = call;
      const input =
        isBareName(title) && isObject(rawInput)
          ? JSON.stringify(rawInput, null, 2)
          : '';
      const what = [title.trim(), about.trim() || input]
        .filter(Boolean)
        .join('\n\n');
      return t('Let {agent} do this?\n\n{what}', {
        agent,
        what:
          what.length > MAX_QUESTION
            ? `${what.slice(0, MAX_QUESTION - 1)}…`
            : what,
      });
    }
  }
}

/** A permission request's answers by what the card calls each, all different, as the card tells them apart by name. */
export function permissionAnswers(
  options: RequestPermissionRequest['options'],
): Map<string, string> {
  const answers = new Map<string, string>();
  for (const {name, optionId} of options) {
    let label = name.trim() || optionId;
    for (let count = 2; answers.has(label); count++) {
      label = `${name} (${count})`;
    }
    answers.set(label, optionId);
  }
  return answers;
}
