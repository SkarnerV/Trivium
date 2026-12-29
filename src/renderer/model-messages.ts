/**
 * What a recorded request asks a model and what the model said back, read out of OpenAI Chat Completions and
 * Anthropic Messages bodies for the API proxy's Requests view. Anything else reads as nothing, and the view shows
 * the body as it is. It also puts a stream back together as one response, OpenAI's Responses included.
 */
import {
  type JsonEvent,
  type JsonValue,
  parse,
  type Structured,
} from './json-structure.ts';

interface JsonObject {
  [key: string]: JsonValue;
}

const objectOf = (value: JsonValue | undefined): JsonObject | undefined =>
  value !== null &&
  value !== undefined &&
  typeof value === 'object' &&
  !Array.isArray(value)
    ? value
    : undefined;

const listOf = (value: JsonValue | undefined): JsonValue[] =>
  Array.isArray(value) ? value : [];

const textOf = (value: JsonValue | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined;

/** A tool the model asked to run, with its input as sent: JSON text, often. */
export interface ToolCall {
  /** Its place among the message's calls. */
  at: number;
  name: string;
  input: string;
}

/** One message: who sent it, its text, the tools it called, and whether it carries images or a tool's result. */
export interface Message {
  /** Its place in the request's messages. */
  at: number;
  role: string;
  text: string;
  calls: ToolCall[];
  images: number;
  /** Whether it is what a tool gave back. */
  result: boolean;
}

/** What the model said back: its text, its thinking, the tools it called, and why it stopped. */
export interface Reply {
  role: string;
  text: string;
  thinking: string;
  calls: ToolCall[];
  stop?: string;
}

/** What a request asks: the messages its turn adds, and how much came before. */
export interface Ask {
  /** The messages after the model's last reply, or the last message when the history ends with one. */
  latest: Message[];
  /** How many messages came before them, the system prompt aside. */
  earlier: number;
  system: boolean;
  tools: number;
}

const inputText = (value: JsonValue | undefined): string =>
  typeof value === 'string' ? value : JSON.stringify(value ?? {});

/** A message's content: a string, or OpenAI's or Anthropic's list of parts. */
function partsOf(content: JsonValue | undefined): Omit<Message, 'at' | 'role'> {
  const message: Omit<Message, 'at' | 'role'> = {
    text: '',
    calls: [],
    images: 0,
    result: false,
  };
  if (typeof content === 'string') {
    message.text = content;
    return message;
  }
  const texts: string[] = [];
  for (const item of listOf(content)) {
    const part = objectOf(item);
    switch (part?.type) {
      case 'text':
        texts.push(textOf(part.text) ?? '');
        break;
      case 'image':
      case 'image_url':
        message.images++;
        break;
      case 'tool_use':
        message.calls.push({
          at: message.calls.length,
          name: textOf(part.name) ?? '',
          input: inputText(part.input),
        });
        break;
      case 'tool_result': {
        const inner = partsOf(part.content);
        message.result = true;
        message.images += inner.images;
        texts.push(inner.text);
        break;
      }
      default:
        break;
    }
  }
  message.text = texts.filter(Boolean).join('\n\n');
  return message;
}

/** OpenAI's `tool_calls`, whole or as the pieces a stream sends. */
function openAiCalls(value: JsonValue | undefined, from = 0): ToolCall[] {
  return listOf(value).map((item, index) => {
    const call = objectOf(item);
    const fn = objectOf(call?.function);
    return {
      at: from + index,
      name: textOf(fn?.name) ?? '',
      input: textOf(fn?.arguments) ?? '',
    };
  });
}

function messageOf(item: JsonValue, at: number): Message | undefined {
  const value = objectOf(item);
  const role = textOf(value?.role);
  if (!value || !role) {
    return undefined;
  }
  const parts = partsOf(value.content);
  return {
    at,
    role,
    ...parts,
    calls: [
      ...parts.calls,
      ...openAiCalls(value.tool_calls, parts.calls.length),
    ],
    result: parts.result || role === 'tool',
  };
}

/** What a Chat Completions or Messages request asks, or nothing for another body. */
export function askOf(body: JsonValue): Ask | undefined {
  const value = objectOf(body);
  if (!value || !Array.isArray(value.messages)) {
    return undefined;
  }
  const all = value.messages
    .map((item, at) => messageOf(item, at))
    .filter((item): item is Message => item !== undefined);
  const prompts = all.filter(
    item => item.role === 'system' || item.role === 'developer',
  );
  const messages = all.filter(item => !prompts.includes(item));
  const last = messages.findLastIndex(item => item.role === 'assistant');
  const latest =
    last >= 0 && last < messages.length - 1
      ? messages.slice(last + 1)
      : messages.slice(-1);
  return {
    latest,
    earlier: messages.length - latest.length,
    system: prompts.length > 0 || value.system !== undefined,
    tools: listOf(value.tools).length,
  };
}

/** The reply of one Chat Completions or Messages response. */
function wholeReply(body: JsonValue): Reply | undefined {
  const value = objectOf(body);
  if (!value) {
    return undefined;
  }
  if (value.type === 'message' && Array.isArray(value.content)) {
    const parts = partsOf(value.content);
    const thinking = value.content
      .map(item => textOf(objectOf(item)?.thinking))
      .filter(Boolean)
      .join('\n\n');
    return {
      role: textOf(value.role) ?? 'assistant',
      text: parts.text,
      thinking,
      calls: parts.calls,
      stop: textOf(value.stop_reason),
    };
  }
  const choice = objectOf(listOf(value.choices)[0]);
  const message = objectOf(choice?.message);
  if (!message) {
    return undefined;
  }
  return {
    role: textOf(message.role) ?? 'assistant',
    text: partsOf(message.content).text,
    thinking:
      textOf(message.reasoning_content) ?? textOf(message.reasoning) ?? '',
    calls: openAiCalls(message.tool_calls),
    stop: textOf(choice?.finish_reason),
  };
}

/** A reply as its stream builds it: OpenAI's chunks or Anthropic's events, in order. */
function streamedReply(events: JsonEvent[]): Reply | undefined {
  const reply: Reply = {role: 'assistant', text: '', thinking: '', calls: []};
  /** Calls by their place in the stream: OpenAI's index, or Anthropic's content block. */
  const calls = new Map<number, Omit<ToolCall, 'at'>>();
  let read = false;
  for (const event of events) {
    const value = objectOf(event.value);
    if (!value) {
      continue;
    }
    if (Array.isArray(value.choices)) {
      read = true;
      const choice = objectOf(value.choices[0]);
      const delta = objectOf(choice?.delta);
      reply.role = textOf(delta?.role) ?? reply.role;
      reply.text += textOf(delta?.content) ?? '';
      reply.thinking +=
        textOf(delta?.reasoning_content) ?? textOf(delta?.reasoning) ?? '';
      for (const item of listOf(delta?.tool_calls)) {
        const piece = objectOf(item);
        const fn = objectOf(piece?.function);
        const at = typeof piece?.index === 'number' ? piece.index : calls.size;
        const call = calls.get(at) ?? {name: '', input: ''};
        call.name += textOf(fn?.name) ?? '';
        call.input += textOf(fn?.arguments) ?? '';
        calls.set(at, call);
      }
      reply.stop = textOf(choice?.finish_reason) ?? reply.stop;
      continue;
    }
    const at = typeof value.index === 'number' ? value.index : -1;
    switch (value.type) {
      case 'message_start':
        read = true;
        reply.role = textOf(objectOf(value.message)?.role) ?? reply.role;
        break;
      case 'content_block_start': {
        const block = objectOf(value.content_block);
        if (block?.type === 'tool_use') {
          calls.set(at, {name: textOf(block.name) ?? '', input: ''});
        }
        reply.text += textOf(block?.text) ?? '';
        break;
      }
      case 'content_block_delta': {
        const delta = objectOf(value.delta);
        reply.text += textOf(delta?.text) ?? '';
        reply.thinking += textOf(delta?.thinking) ?? '';
        const call = calls.get(at);
        if (call) {
          call.input += textOf(delta?.partial_json) ?? '';
        }
        break;
      }
      case 'message_delta':
        reply.stop = textOf(objectOf(value.delta)?.stop_reason) ?? reply.stop;
        break;
      default:
        break;
    }
  }
  if (!read) {
    return undefined;
  }
  reply.calls = [...calls.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, call], at) => ({at, ...call}));
  return reply;
}

/** What a body says the model replied: one response, or a stream of either kind, as far as it got. */
export function replyOf(data: Structured): Reply | undefined {
  return data.kind === 'json'
    ? wholeReply(data.value)
    : streamedReply(data.events);
}

/** The text a stream sends a piece at a time. Anything else comes whole, and some providers repeat it. */
const PIECES = new Set([
  'arguments',
  'content',
  'input',
  'name',
  'partial_json',
  'reasoning',
  'reasoning_content',
  'refusal',
  'summary',
  'text',
  'thinking',
]);

/** What a stream has sent so far with its next piece added. Items of a list belong together by their `index`. */
function joined(
  held: JsonValue | undefined,
  piece: JsonValue,
  key = '',
): JsonValue {
  if (held === undefined || held === null) {
    return piece;
  }
  if (piece === null) {
    return held;
  }
  if (typeof held === 'string' && typeof piece === 'string') {
    return PIECES.has(key) ? held + piece : piece || held;
  }
  if (Array.isArray(held) && Array.isArray(piece)) {
    const items = [...held];
    for (const item of piece) {
      const index = objectOf(item)?.index;
      const at =
        index === undefined
          ? -1
          : items.findIndex(other => objectOf(other)?.index === index);
      if (at < 0) {
        items.push(item);
      } else {
        items[at] = joined(items[at], item);
      }
    }
    return items;
  }
  const before = objectOf(held);
  const added = objectOf(piece);
  return before && added ? joinedObject(before, added) : piece;
}

const joinedObject = (held: JsonObject, piece: JsonObject): JsonObject => ({
  ...held,
  ...Object.fromEntries(
    Object.entries(piece).map(([key, value]) => [
      key,
      joined(held[key], value, key),
    ]),
  ),
});

const numberOf = (value: JsonValue | undefined): number =>
  typeof value === 'number' ? value : 0;

const inOrder = (items: Map<number, JsonObject>): JsonObject[] =>
  [...items.entries()].sort(([a], [b]) => a - b).map(([, item]) => item);

/** OpenAI's chunks as one `chat.completion`: each choice's deltas make its message. */
function chatCompletion(chunks: JsonObject[]): JsonObject {
  let whole: JsonObject = {};
  for (const chunk of chunks) {
    whole = joinedObject(whole, {
      ...chunk,
      ...(chunk.object === undefined ? {} : {object: 'chat.completion'}),
      choices: listOf(chunk.choices).map(choice =>
        Object.fromEntries(
          Object.entries(objectOf(choice) ?? {}).map(([key, value]) => [
            key === 'delta' ? 'message' : key,
            value,
          ]),
        ),
      ),
    });
  }
  return whole;
}

/** Anthropic's events as one `message`, a tool's input read from the JSON its pieces make. */
function anthropicMessage(events: JsonObject[]): JsonObject {
  let message: JsonObject = {};
  const blocks = new Map<number, JsonObject>();
  for (const event of events) {
    const at = numberOf(event.index);
    const delta = objectOf(event.delta) ?? {};
    switch (event.type) {
      case 'message_start':
        message = objectOf(event.message) ?? {};
        break;
      case 'content_block_start':
        blocks.set(at, objectOf(event.content_block) ?? {});
        break;
      case 'content_block_delta': {
        const pieces = Object.entries(delta)
          .filter(([key]) => key !== 'type')
          .map(([key, value]): [string, JsonValue] =>
            key === 'citation' ? ['citations', [value]] : [key, value],
          );
        blocks.set(
          at,
          joinedObject(blocks.get(at) ?? {}, Object.fromEntries(pieces)),
        );
        break;
      }
      case 'message_delta':
        message = joinedObject(message, {
          ...delta,
          usage: event.usage ?? null,
        });
        break;
      case 'error':
        message = {...message, error: event.error ?? null};
        break;
      default:
        break;
    }
  }
  return {
    ...message,
    content: inOrder(blocks).map(({partial_json: input, ...block}) =>
      typeof input === 'string' && input
        ? {...block, input: parse(input) ?? input}
        : block,
    ),
  };
}

/** The Responses API's events as one `response`: the last one they carry, with its output from the items until it has one. */
function openAiResponse(events: JsonObject[]): JsonObject {
  let response: JsonObject = {};
  const output = new Map<number, JsonObject>();
  for (const event of events) {
    response = objectOf(event.response) ?? response;
    const at = numberOf(event.output_index);
    const item = output.get(at) ?? {};
    switch (event.type) {
      case 'response.output_item.added':
      case 'response.output_item.done':
        output.set(at, objectOf(event.item) ?? {});
        break;
      case 'response.output_text.delta': {
        const content = [...listOf(item.content)];
        const part = numberOf(event.content_index);
        content[part] = joined(content[part] ?? {type: 'output_text'}, {
          text: event.delta ?? '',
        });
        output.set(at, {...item, content});
        break;
      }
      case 'response.function_call_arguments.delta':
        output.set(at, joinedObject(item, {arguments: event.delta ?? ''}));
        break;
      default:
        break;
    }
  }
  return listOf(response.output).length
    ? response
    : {...response, output: inOrder(output)};
}

/**
 * A stream as the one response its API sends when it isn't streamed, as far as the stream got: OpenAI's Chat
 * Completions and Responses, and Anthropic's Messages. Nothing for any other stream.
 */
export function combined(events: JsonEvent[]): JsonObject | undefined {
  const values = events
    .map(event => objectOf(event.value))
    .filter(value => value !== undefined);
  if (values.some(value => Array.isArray(value.choices))) {
    return chatCompletion(values);
  }
  if (values.some(value => value.type === 'message_start')) {
    return anthropicMessage(values);
  }
  return values.some(value => textOf(value.type)?.startsWith('response.'))
    ? openAiResponse(values)
    : undefined;
}
