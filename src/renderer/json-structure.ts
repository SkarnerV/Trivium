/** Reading a recorded body as JSON or as a stream of JSON events, for the API proxy's Requests view. */

export type JsonValue =
  null | boolean | number | string | JsonValue[] | {[key: string]: JsonValue};

/** One event of a stream: its name, if the stream gives one, and its data. */
export interface JsonEvent {
  /** Its place in the stream. */
  id: number;
  name?: string;
  value: JsonValue;
}

/** What a body can be shown as: one JSON value, a stream of JSON events, or neither. */
export type Structured =
  {kind: 'json'; value: JsonValue} | {kind: 'events'; events: JsonEvent[]};

/** What JSON.parse returns is JSON by construction; it only needs telling apart from nothing. */
const isJson = (value: unknown): value is JsonValue => value !== undefined;

export const parse = (text: string): JsonValue | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return isJson(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Reads a body as JSON, as server-sent events whose data is JSON, or as one JSON per line. A body cut short can
 * still be read as events, without the one it was cut in.
 */
export function structure(
  text: string,
  whole: boolean,
): Structured | undefined {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }
  const value = whole ? parse(trimmed) : undefined;
  if (value !== undefined && typeof value === 'object' && value !== null) {
    return {kind: 'json', value};
  }
  const lines = trimmed.split(/\r?\n/);
  if (lines.some(line => /^(data|event):/.test(line))) {
    const events: JsonEvent[] = [];
    for (const frame of trimmed.split(/\r?\n\r?\n/)) {
      const name = /^event: ?(.*)$/m.exec(frame)?.[1];
      const data = frame
        .split(/\r?\n/)
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (!data) {
        continue;
      }
      const parsed = parse(data);
      events.push({
        id: events.length,
        name,
        value: parsed === undefined ? data : parsed,
      });
    }
    return events.length ? {kind: 'events', events} : undefined;
  }
  const events = lines
    .map(line => parse(line))
    .filter(item => item !== undefined)
    .map((item, id) => ({id, value: item}));
  return events.length > 1 && events.length >= lines.length - 1
    ? {kind: 'events', events}
    : undefined;
}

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

/**
 * What an event is, in a line: its name or type, and the part of it that changes from one event to the next. For
 * OpenAI's chunks that is what each delta adds and why it stopped; for others, everything but the type.
 */
export function eventSummary(event: JsonEvent): {
  label?: string;
  preview: string;
} {
  const value = objectOf(event.value);
  const type = typeof value?.type === 'string' ? value.type : undefined;
  const label = event.name ?? type;
  if (!value) {
    return {
      label,
      preview:
        typeof event.value === 'string'
          ? event.value
          : JSON.stringify(event.value),
    };
  }
  if (Array.isArray(value.choices)) {
    const parts = value.choices.flatMap(item => {
      const choice = objectOf(item);
      const delta = objectOf(choice?.delta);
      return [
        ...(delta && Object.keys(delta).length ? [JSON.stringify(delta)] : []),
        ...(typeof choice?.finish_reason === 'string'
          ? [`finish_reason: ${choice.finish_reason}`]
          : []),
      ];
    });
    if (value.usage) {
      parts.push(`usage: ${JSON.stringify(value.usage)}`);
    }
    if (parts.length) {
      return {label, preview: parts.join(' · ')};
    }
  }
  const rest = type
    ? Object.fromEntries(
        Object.entries(value).filter(([key]) => key !== 'type'),
      )
    : value;
  return {label, preview: JSON.stringify(rest)};
}

/**
 * What an item of a list is, to tell it apart while it is folded: a message's role, a tool's name, or else its type.
 * OpenAI's Chat Completions puts a tool's name in an object named after its type.
 */
export function itemName(item: JsonValue): string | undefined {
  const value = objectOf(item);
  const inner =
    typeof value?.type === 'string' ? objectOf(value[value.type]) : undefined;
  return [value?.role, value?.name, inner?.name, value?.type].find(
    (name): name is string => typeof name === 'string' && name !== '',
  );
}

/** A pattern that finds `text` anywhere, case aside, or nothing when there is no text to find. */
export const finder = (text: string): RegExp | undefined =>
  text
    ? new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    : undefined;

/** `text` cut where `find` occurs, each piece marked as a match or not, with where it starts. */
export function splitMatches(
  text: string,
  find: RegExp,
): Array<{text: string; match: boolean; at: number}> {
  let at = 0;
  return text
    .split(new RegExp(`(${find.source})`, 'gi'))
    .map((piece, index) => {
      const part = {text: piece, match: index % 2 === 1, at};
      at += piece.length;
      return part;
    })
    .filter(part => part.text);
}

/** How a key or a value reads in the tree: strings quoted and escaped as JSON. */
export const shown = (value: null | boolean | number | string): string =>
  typeof value === 'string' ? JSON.stringify(value) : String(value);

/** Whether `find` occurs in a value as the tree shows it, its keys included. */
export function hasMatch(value: JsonValue, find: RegExp): boolean {
  if (value === null || typeof value !== 'object') {
    return find.test(shown(value));
  }
  if (Array.isArray(value)) {
    return value.some(item => hasMatch(item, find));
  }
  return Object.entries(value).some(
    ([key, item]) => find.test(shown(key)) || hasMatch(item, find),
  );
}
