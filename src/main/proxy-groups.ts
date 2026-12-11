import {createHash, randomBytes} from 'node:crypto';
import type {ProxyHeader} from '../shared/protocol.ts';

/** A field a request may carry its conversation id in: a header, or a path into its JSON body. */
export type GroupField =
  {kind: 'header'; name: string} | {kind: 'body'; path: string[]};

const HEADER = /^header:\s*([!#$%&'*+.^`|~\w-]+)$/i;
const BODY = /^[\w$-]+(\.[\w$-]+)*$/;

/** How many fields Group requests by takes, and how long each may be. */
export const GROUP_FIELDS_MAX = 20;
const FIELD_MAX = 200;

/**
 * Reads the lines of Group requests by: `header:` and a header name, or a dotted path into the body such as
 * `metadata.trace_id`. Blank lines are dropped. Returns the lines as they will be saved, or the first line it
 * can't read.
 */
export function parseGroupFields(
  lines: readonly string[],
): {fields: string[]} | {invalid: string} {
  const fields: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    if (line.length > FIELD_MAX || !(HEADER.test(line) || BODY.test(line))) {
      return {invalid: line};
    }
    fields.push(line);
  }
  return {fields: fields.slice(0, GROUP_FIELDS_MAX)};
}

const fieldOf = (line: string): GroupField => {
  const header = HEADER.exec(line);
  return header
    ? {kind: 'header', name: header[1].toLowerCase()}
    : {kind: 'body', path: line.split('.')};
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whole elements an agent adds to what the person typed, such as <system-reminder>…</system-reminder>. */
const ADDED = /<([\w-]*(?:reminder|context)[\w-]*)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
/** Any start or end tag, such as <session> or </session>. */
const TAG = /<\/?[a-z][\w-]*(?:\s[^<>]*)?>/gi;

const plain = (text: string) =>
  text.replace(TAG, ' ').replace(/\s+/g, ' ').trim();

/**
 * What the person typed, from the text of a user message: elements agents add for context are left out, and the
 * tags agents wrap the rest in are taken off. A message that is nothing but added context keeps its text, untagged.
 */
export function typedText(parts: string[]): string {
  const typed = plain(parts.map(part => part.replace(ADDED, ' ')).join(' '));
  return typed || plain(parts.join(' '));
}

/** A field's value, when it is text or a number that says something. */
function idOf(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** The value of the first field the request carries, in the order the fields are given. */
export function fieldId(
  lines: readonly string[],
  headers: readonly ProxyHeader[],
  body: unknown,
): string | undefined {
  for (const field of lines.map(fieldOf)) {
    let found: string | undefined;
    if (field.kind === 'header') {
      found = idOf(
        headers.find(header => header.name.toLowerCase() === field.name)?.value,
      );
    } else {
      let value: unknown = body;
      for (const key of field.path) {
        value = isRecord(value)
          ? value[key]
          : Array.isArray(value)
            ? (value[Number(key)] as unknown)
            : undefined;
      }
      found = idOf(value);
    }
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * Keys that change from one request to the next without the conversation changing: where a client asks for
 * the cache, and the signature that comes with thinking.
 */
const IGNORED = new Set(['cache_control', 'signature']);

/** JSON with keys in order and ignored keys left out, so the same message always reads the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value)
      .filter(key => !IGNORED.has(key) && value[key] !== undefined)
      .sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const digest = (text: string) =>
  createHash('sha256').update(text).digest('base64url').slice(0, 22);

/**
 * The request's history as a chain of hashes, one per message: each covers the system prompt and every message
 * up to it. Undefined for a body that has no messages.
 */
export function historyChain(body: unknown): string[] | undefined {
  if (!isRecord(body) || !Array.isArray(body.messages)) {
    return undefined;
  }
  const messages: unknown[] = body.messages;
  if (!messages.length) {
    return undefined;
  }
  // Anthropic's system prompt sits beside the messages; OpenAI's is the first of them.
  let link = digest(canonical(body.system ?? null));
  return messages.map(message => {
    link = digest(link + canonical(message));
    return link;
  });
}

/** Where a request was placed. */
export interface Placement {
  conversation: string;
  /** Its number in the conversation, from 1. */
  n: number;
  /** It sent the same history as the conversation's newest request. */
  retry?: boolean;
  /** It continued an earlier point of the conversation, not its newest request. */
  goesBack?: boolean;
}

interface Conversation {
  count: number;
  /** The chain hash of its newest request's last message. */
  tip?: string;
}

/** How many chain hashes are kept before the oldest go. Some 12 MB at most. */
const MAX_LINKS = 200_000;

/**
 * Puts requests in conversations: by the first grouping field a request carries, and otherwise by its history.
 * A request whose messages start with every message of a conversation's newest request continues it; the same
 * messages again are a retry; a match past the first message, but short of the newest request, goes back to an
 * earlier point; anything else starts a new conversation. Only hashes are kept, so this outlives the bodies.
 */
export class Conversations {
  private conversations = new Map<string, Conversation>();
  /** Every chain hash seen, with the conversation it was seen in. */
  private links = new Map<string, string>();
  /** The newest request of each conversation, by the hash of its last message. */
  private tips = new Map<string, string>();

  /** Places a request by `id`, else by its history; one that matches nothing starts `fresh`, or a new id. */
  place(
    chain: readonly string[] | undefined,
    id?: string,
    fresh?: string,
  ): Placement {
    let conversation = id;
    let retry = false;
    let goesBack = false;
    if (!conversation && chain?.length) {
      const last = chain.length - 1;
      conversation = this.tips.get(chain[last]);
      retry = conversation !== undefined;
      for (let k = last - 1; !conversation && k >= 0; k--) {
        conversation = this.tips.get(chain[k]);
      }
      // Matching only the first message says too little: many conversations start the same way.
      for (let k = last; !conversation && k >= 1; k--) {
        conversation = this.links.get(chain[k]);
        goesBack = conversation !== undefined;
      }
    }
    conversation ??= fresh ?? `conv_${randomBytes(9).toString('base64url')}`;
    const record = this.conversations.get(conversation) ?? {count: 0};
    this.conversations.set(conversation, record);
    record.count++;
    if (chain?.length) {
      for (const link of chain) {
        this.links.delete(link);
        this.links.set(link, conversation);
      }
      while (this.links.size > MAX_LINKS) {
        const oldest = this.links.keys().next().value;
        if (oldest === undefined) {
          break;
        }
        this.links.delete(oldest);
      }
      const tip = chain[chain.length - 1];
      if (record.tip && this.tips.get(record.tip) === conversation) {
        this.tips.delete(record.tip);
      }
      record.tip = tip;
      this.tips.set(tip, conversation);
    }
    return {
      conversation,
      n: record.count,
      ...(retry && {retry}),
      ...(goesBack && {goesBack}),
    };
  }

  clear(): void {
    this.conversations.clear();
    this.links.clear();
    this.tips.clear();
  }
}
