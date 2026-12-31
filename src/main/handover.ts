import {mkdir, writeFile} from 'node:fs/promises';
import {basename, dirname, join} from 'node:path';
import type {AgentMessage} from '@earendil-works/pi-agent-core';
import type {
  SessionEntry,
  SessionManager,
} from '@earendil-works/pi-coding-agent';
import {BUILT_IN_AGENT} from '../shared/acp-agents.ts';
import type {Handover} from '../shared/protocol.ts';
import {agentSessionsDir, triviumDir} from './apps.ts';
import {toolTarget} from './export.ts';
import {noticeOf, TASK_NOTED} from './subagents.ts';
import {branchMessages, HANDOVER, messageFiles} from './transcript.ts';

/**
 * How a conversation goes on with another agent. An agent keeps its own memory of a conversation and can't be given
 * another's, so one that takes over gets a record of what it doesn't know, in front of the user's next message. The
 * record has a limit, and the thread says so where it happened: who took over, on which model, how much of the
 * conversation it was given and what was left out. pi needs no record, as it reads the session file itself.
 */

/** The entry that says which agent a session is on, once that was changed. */
const PICKED = 'trivium.agent-picked';

/** The most of a conversation that another agent is given, in tokens, as counted by {@link tokensOf}. */
export const HANDOVER_TOKENS = 16_000;
/** The most of one message, and of what one command printed, in characters. */
const MESSAGE_CHARS = 8000;
const OUTPUT_CHARS = 2000;

/** Roughly what a text takes: four bytes make a token, which overstates it for most languages. */
const tokensOf = (text: string): number =>
  Math.ceil(Buffer.byteLength(text) / 4);

const isPicked = (
  entry: SessionEntry,
): entry is SessionEntry & {data: {agent: string | null}} =>
  entry.type === 'custom' &&
  entry.customType === PICKED &&
  typeof entry.data === 'object' &&
  entry.data !== null &&
  'agent' in entry.data;

/** Whether the session has been on more than one agent. */
export const wasSwitched = (manager: SessionManager): boolean =>
  manager.getEntries().some(isPicked);

/**
 * The agent a session is on, by its id; undefined for pi. The latest change stands, also when the conversation went back
 * to before it. A session that never changed is on the agent whose folder its file is in.
 */
export function agentOf(manager: SessionManager): string | undefined {
  const picked = manager.getEntries().findLast(isPicked);
  if (picked) {
    return picked.data.agent ?? undefined;
  }
  const folder = dirname(manager.getSessionFile() ?? '');
  return dirname(folder) === agentSessionsDir ? basename(folder) : undefined;
}

/** Puts a session on another agent, or on pi, from its next message on. */
export function pickAgent(
  manager: SessionManager,
  agent: string | undefined,
): void {
  if (agentOf(manager) !== agent) {
    manager.appendCustomEntry(PICKED, {agent: agent ?? null});
  }
}

/** The id of the last entry from before the session first changed agents. */
export function beforeSwitch(branch: SessionEntry[]): string | undefined {
  const at = branch.findIndex(isPicked);
  return (at < 0 ? branch.at(-1) : branch[at - 1])?.id;
}

/** The agent that wrote a message, by its id; undefined for pi. */
const writerOf = (
  message: AgentMessage & {role: 'assistant'},
): string | undefined => {
  // What ACP agents write is saved under this name (acp-reply.ts), which is no API that pi knows.
  const api: string = message.api;
  return api === 'acp' ? message.provider : undefined;
};

/** One message or step of a conversation, in words. */
interface Item {
  kind: 'user' | 'reply' | 'change' | 'command' | 'step';
  text: string;
  /** Part of it was left out. */
  cut: boolean;
}

/** A piece of a text without half a character at its ends, which some agents can't read. */
const sliced = (text: string, start: number, end?: number): string =>
  text.slice(start, end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');

/** The start and the end of a long text, which say more than its middle. */
function shortened(text: string, most: number): {text: string; cut: boolean} {
  if (text.length <= most) {
    return {text, cut: false};
  }
  const head = Math.ceil(most * 0.6);
  const start = sliced(text, 0, head);
  const end = sliced(text, text.length - (most - head));
  return {
    text: `${start}\n[… ${text.length - most} characters left out …]\n${end}`,
    cut: true,
  };
}

const wordsOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .flatMap((part: {type?: unknown; text?: unknown} | null) =>
            part?.type === 'text' && typeof part.text === 'string'
              ? [part.text]
              : [],
          )
          .join('')
      : '';

/** A conversation in words, without thinking and images. `whole` leaves nothing else out either. */
export function itemsOf(messages: AgentMessage[], whole = false): Item[] {
  const results = new Map(
    messages.flatMap(message =>
      message.role === 'toolResult' ? [[message.toolCallId, message]] : [],
    ),
  );
  const most = (chars: number) => (whole ? Number.POSITIVE_INFINITY : chars);
  const items: Item[] = [];
  const add = (kind: Item['kind'], label: string, body: string) => {
    if (body.trim()) {
      const {text, cut} = shortened(body.trim(), most(MESSAGE_CHARS));
      items.push({kind, text: `${label}${text}`, cut});
    }
  };
  for (const message of messages) {
    if (message.role === 'user') {
      const {prompt, files} = messageFiles(message.content);
      const names = files.map(file => file.label).join(', ');
      add(
        'user',
        'User: ',
        [prompt.trim(), names && `[Attached: ${names}]`]
          .filter(Boolean)
          .join('\n'),
      );
      continue;
    }
    // What went on in the background says how it ended in a message of its own.
    const notice = noticeOf(message);
    if (notice) {
      const name = notice.command ?? notice.agent;
      add('command', `[background ${name} ${notice.status}]\n`, notice.text);
    } else if (message.role === 'custom' && message.customType === TASK_NOTED) {
      add('command', '', wordsOf(message.content));
    }
    if (message.role !== 'assistant') {
      continue;
    }
    for (const part of message.content) {
      if (part.type === 'text') {
        add('reply', 'Agent: ', part.text);
        continue;
      }
      if (part.type !== 'toolCall') {
        continue;
      }
      const result = results.get(part.id);
      const failed = result?.isError ? ' (failed)' : '';
      const target = toolTarget(part.arguments);
      switch (part.name) {
        case 'edit':
        case 'write':
        case 'delete':
        case 'move':
          items.push({
            kind: 'change',
            text: `[${part.name} ${target}${failed}]`,
            cut: false,
          });
          break;
        case 'bash':
        case 'powershell':
        case 'subagent':
        case 'agent_task': {
          // How a command went is said at its end.
          const said = wordsOf(result?.content).trim();
          const text = sliced(said, -most(OUTPUT_CHARS));
          const left = said.length - text.length;
          items.push({
            kind: 'command',
            text: `[${part.name} ${target}${failed}]${text ? `\n${left > 0 ? `[… ${left} characters left out …]\n` : ''}${text}` : ''}`,
            cut: left > 0,
          });
          break;
        }
        default:
          items.push({
            kind: 'step',
            text: `[${part.name}${target ? ` ${target}` : ''}${failed}]`,
            cut: false,
          });
      }
    }
  }
  return items;
}

/**
 * Which items fit into this many tokens. The user's latest message, the latest reply, the user's first message and the
 * last change and command go first, then what was said, the latest first, and then the other steps.
 */
export function selected(items: Item[], budget: number): Set<number> {
  const picked = new Set<number>();
  let left = budget;
  const pick = (index: number) => {
    const item = items[index];
    // Two line breaks stand between one item and the next.
    const cost = item ? tokensOf(`${item.text}\n\n`) : 0;
    if (item && !picked.has(index) && cost <= left) {
      picked.add(index);
      left -= cost;
    }
  };
  const last = (kind: Item['kind']) =>
    items.findLastIndex(item => item.kind === kind);
  pick(last('user'));
  pick(last('reply'));
  pick(items.findIndex(item => item.kind === 'user'));
  pick(last('change'));
  pick(last('command'));
  const latestFirst = [...items.keys()].toReversed();
  const isSaid = (index: number) =>
    items[index]?.kind === 'user' || items[index]?.kind === 'reply';
  latestFirst.filter(isSaid).forEach(pick);
  latestFirst.forEach(pick);
  return picked;
}

/** What an agent is given of a conversation, and what the thread says of that. */
export interface AgentRecord {
  handover: Handover;
  /** The record itself. `file` holds the whole conversation, for an agent that wasn't given all of it. */
  text: (file?: string) => string;
}

/** Makes the record of messages that an agent doesn't know; undefined when there is nothing it has to be told. */
export function recordFor(
  conversation: AgentMessage[],
  agent: {
    id: string;
    name: string;
    model?: string;
    level?: string;
    /** It has its own memory of what came before these messages. */
    remembers: boolean;
    /** How many tokens it can take in all, when it has said so. */
    window?: number;
  },
  nameOf: (agent: string | undefined) => string,
): AgentRecord | undefined {
  // What it wrote itself, it knows.
  const messages = agent.remembers
    ? conversation.filter(
        message =>
          message.role !== 'assistant' || writerOf(message) !== agent.id,
      )
    : conversation;
  const items = itemsOf(messages);
  if (!items.length) {
    return undefined;
  }
  const writers = messages.flatMap(message =>
    message.role === 'assistant' ? [writerOf(message)] : [],
  );
  const others = [...new Set(writers.filter(writer => writer !== agent.id))];
  const from = others.length ? others.map(nameOf).join(', ') : agent.name;
  // A quarter of a small context, so that there is room left to work in.
  const limit = Math.min(
    HANDOVER_TOKENS,
    Math.floor((agent.window ?? Number.POSITIVE_INFINITY) / 4),
  );
  const picked = selected(items, limit);
  const kept = [...picked].toSorted((a, b) => a - b);
  const cut = kept.filter(index => items[index]?.cut).length;
  const handover: Handover = {
    from,
    to: agent.name,
    model: agent.model,
    level: agent.level,
    how: agent.remembers ? 'since' : 'record',
    kept: kept.length,
    total: items.length,
    cut,
    limit,
  };
  const text = (file?: string) => {
    const parts: string[] = [];
    let next = 0;
    const gap = (until: number) => {
      if (until > next) {
        parts.push(`[… ${until - next} left out …]`);
      }
    };
    for (const index of kept) {
      gap(index);
      parts.push(items[index]?.text ?? '');
      next = index + 1;
    }
    gap(items.length);
    return [
      agent.remembers
        ? `Since your last answer in this conversation, it went on with another agent (${from}) in this same folder. Below is the record of that part.`
        : others.length
          ? `This conversation is already under way. Another agent (${from}) worked on it before you, in this same folder. Below is the record of it.`
          : 'You worked on this conversation before, in this same folder, but your own memory of it is gone. Below is the record of it.',
      'The record is there so that you can go on from it. It is not a new request: answer only the message after it. Thinking and images are not in it.',
      ...(kept.length < items.length || cut
        ? [
            `It has ${kept.length} of ${items.length} messages and steps, as the rest did not fit.${file ? ` All of them are in ${file}, to read when you need something that is missing here.` : ''}`,
          ]
        : []),
      `<record>\n${parts.join('\n\n')}\n</record>`,
      "The user's message now:",
    ].join('\n\n');
  };
  return {handover, text};
}

/** What pi takes over when the last to answer was another agent: everything, from the session file. */
export function handoverToPi(
  branch: SessionEntry[],
  model: {name?: string; level?: string},
  nameOf: (agent: string | undefined) => string,
): Handover | undefined {
  const answered = branch.findLastIndex(
    entry => entry.type === 'message' && entry.message.role === 'assistant',
  );
  const entry = branch[answered];
  const writer =
    entry?.type === 'message' && entry.message.role === 'assistant'
      ? writerOf(entry.message)
      : undefined;
  const isTold = branch
    .slice(answered)
    .some(later => later.type === 'custom' && later.customType === HANDOVER);
  if (writer === undefined || isTold) {
    return undefined;
  }
  const {length} = itemsOf(branchMessages(branch));
  return {
    from: nameOf(writer),
    to: BUILT_IN_AGENT,
    model: model.name,
    level: model.level,
    how: 'whole',
    kept: length,
    total: length,
    cut: 0,
    limit: 0,
  };
}

/** Where the whole conversation is for an agent that was given part of it. */
export const recordFile = (session: string): string =>
  join(triviumDir, 'handovers', `${session}.md`);

/** Writes the whole conversation in words, and says where. */
export async function writeRecord(
  session: string,
  messages: AgentMessage[],
): Promise<string> {
  const file = recordFile(session);
  await mkdir(dirname(file), {recursive: true});
  const text = itemsOf(messages, true)
    .map(item => item.text)
    .join('\n\n');
  await writeFile(file, `${text}\n`, {mode: 0o600});
  return file;
}
