import {randomUUID} from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import type {IncomingMessage, OutgoingHttpHeaders} from 'node:http';
import {join} from 'node:path';
import type {
  ProxyBody,
  ProxyExchange,
  ProxyExchangeSummary,
  ProxyHeader,
} from '../shared/protocol.ts';
import {
  Conversations,
  fieldId,
  historyChain,
  isRecord,
  typedText,
} from './proxy-groups.ts';

/** How many requests are kept. The oldest goes first. */
const MAX_ENTRIES = 200;
/** How many bytes all of them may keep together, so a few large requests don't hold on to more. */
const MAX_TOTAL = 64 * 1024 * 1024;
/** How much of one body is kept. The rest is counted, not kept. */
const MAX_BODY = 2 * 1024 * 1024;

/** Headers that carry a credential. Only their scheme and last characters are kept. */
const SECRET =
  /^(authorization|proxy-authorization|x-api-key|api-key|x-goog-api-key|cookie|set-cookie)$/i;

/** A credential's scheme, if it has one, and its last four characters. */
function mask(value: string): string {
  const [scheme, rest] = /^(\w+) (.+)$/.exec(value)?.slice(1) ?? [];
  const secret = rest ?? value;
  const end = secret.length > 12 ? secret.slice(-4) : '';
  return `${scheme && rest ? `${scheme} ` : ''}…${end}`;
}

/** How much of a conversation's first message names it. */
const TITLE_MAX = 200;

/** The first user message's text, for a conversation's title. Anthropic and OpenAI shape it alike enough. */
function firstMessage(body: Record<string, unknown>): string | undefined {
  const messages: unknown[] = Array.isArray(body.messages) ? body.messages : [];
  for (const message of messages) {
    if (!isRecord(message) || message.role !== 'user') {
      continue;
    }
    const {content} = message;
    const parts: unknown[] = Array.isArray(content) ? content : [];
    const line = typedText(
      typeof content === 'string'
        ? [content]
        : parts.map(part =>
            isRecord(part) &&
            part.type === 'text' &&
            typeof part.text === 'string'
              ? part.text
              : '',
          ),
    );
    if (line) {
      return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX)}…` : line;
    }
  }
  return undefined;
}

/** The request's body as JSON, if it is a whole JSON object. */
function parsed(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Model lists and token counts are asked for apart from any conversation. */
const groupable = (method: string, path: string) =>
  method === 'POST' && !/\/count_tokens(\?|$)/.test(path);

const header = (name: string, value: string): ProxyHeader => ({
  name,
  value: SECRET.test(name) ? mask(value) : value,
});

/** Headers in the order and case the app sent them. */
export const requestHeaders = (request: IncomingMessage): ProxyHeader[] => {
  const raw = request.rawHeaders;
  const headers: ProxyHeader[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    headers.push(header(raw[i], raw[i + 1]));
  }
  return headers;
};

/** Headers given as an object, as Node and fetch hold them. */
export const headerList = (
  headers: OutgoingHttpHeaders | Record<string, string>,
): ProxyHeader[] =>
  Object.entries(headers).flatMap(([name, value]) =>
    value === undefined
      ? []
      : (Array.isArray(value) ? value : [value]).map(item =>
          header(name, String(item)),
        ),
  );

/** A body that grows as it is written, keeping up to the limit. */
class Body {
  private parts: string[] = [];
  private kept = 0;
  size = 0;

  add(text: string): number {
    const bytes = Buffer.byteLength(text);
    this.size += bytes;
    const room = MAX_BODY - this.kept;
    if (room <= 0) {
      return 0;
    }
    const part =
      bytes <= room
        ? text
        : Buffer.from(text).subarray(0, room).toString('utf8');
    this.parts.push(part);
    const added = Buffer.byteLength(part);
    this.kept += added;
    return added;
  }

  get bytes(): number {
    return this.kept;
  }

  /** A body as it was saved. */
  static from(view: ProxyBody): Body {
    const body = new Body();
    body.parts = [view.text];
    body.kept = Buffer.byteLength(view.text);
    body.size = view.size;
    return body;
  }

  view(): ProxyBody {
    return {
      text: this.parts.join(''),
      size: this.size,
      truncated: this.size > this.kept,
    };
  }
}

interface Upstream {
  api: string;
  baseUrl: string;
  payload?: Body;
  status?: number;
  headers?: ProxyHeader[];
  events: Body;
  eventCount: number;
}

/** How a request is kept on disk: one file each, named by its id. */
interface Saved {
  version: 1;
  started: number;
  chain?: string[];
  historyId?: string;
  exchange: ProxyExchange;
}

const SAVED_VERSION = 1;

/** Ids name files, so only those the log itself makes are read back. */
const SAVED_FILE = /^[\w-]+\.json$/;

function isSaved(value: unknown): value is Saved {
  if (
    !isRecord(value) ||
    value.version !== SAVED_VERSION ||
    typeof value.started !== 'number' ||
    !isRecord(value.exchange)
  ) {
    return false;
  }
  const {exchange} = value;
  return (
    typeof exchange.id === 'string' &&
    typeof exchange.at === 'number' &&
    typeof exchange.size === 'number' &&
    isRecord(exchange.request) &&
    Array.isArray(exchange.request.headers)
  );
}

/** What is known of a request so far. */
class Entry {
  readonly summary: ProxyExchangeSummary;
  readonly client: string;
  readonly headers: ProxyHeader[];
  readonly started: number;
  firstByte?: number;
  body?: Body;
  response?: {status: number; headers: ProxyHeader[]; body: Body};
  upstream?: Upstream;
  /** Its history's hashes, kept so it can be grouped again once its body is cut short or gone. */
  chain?: string[];
  /** The conversation its history put it in, so grouping it again, after a restart too, keeps the id apps were sent. */
  historyId?: string;

  constructor(
    summary: ProxyExchangeSummary,
    client: string,
    headers: ProxyHeader[],
    started: number,
  ) {
    this.summary = summary;
    this.client = client;
    this.headers = headers;
    this.started = started;
  }

  /** A request as it arrives. */
  static of(request: IncomingMessage): Entry {
    const summary: ProxyExchangeSummary = {
      id: randomUUID(),
      at: Date.now(),
      method: request.method ?? 'GET',
      path: request.url ?? '/',
      state: 'pending',
      stream: false,
      size: 0,
    };
    const agent = /^[^\s/]+/.exec(request.headers['user-agent'] ?? '')?.[0];
    if (agent) {
      summary.agent = agent;
    }
    return new Entry(
      summary,
      request.socket.remoteAddress ?? '',
      requestHeaders(request),
      Date.now(),
    );
  }

  /** A request as it was saved. */
  static restore({exchange, started, chain, historyId}: Saved): Entry {
    const {client, firstByte, request, response, upstream, ...summary} =
      exchange;
    const entry = new Entry(summary, client, request.headers, started);
    entry.firstByte = firstByte;
    entry.body = request.body && Body.from(request.body);
    entry.response = response && {
      ...response,
      body: Body.from(response.body),
    };
    entry.upstream = upstream && {
      ...upstream,
      payload: upstream.payload && Body.from(upstream.payload),
      events: Body.from(upstream.events),
    };
    entry.chain = chain;
    entry.historyId = historyId;
    return entry;
  }

  save(): Saved {
    return {
      version: SAVED_VERSION,
      started: this.started,
      chain: this.chain,
      historyId: this.historyId,
      exchange: this.full(),
    };
  }

  full(): ProxyExchange {
    const {upstream} = this;
    return {
      ...this.summary,
      client: this.client,
      firstByte: this.firstByte,
      request: {headers: this.headers, body: this.body?.view()},
      response: this.response && {
        ...this.response,
        body: this.response.body.view(),
      },
      upstream: upstream && {
        api: upstream.api,
        baseUrl: upstream.baseUrl,
        payload: upstream.payload?.view(),
        status: upstream.status,
        headers: upstream.headers,
        events: upstream.events.view(),
        eventCount: upstream.eventCount,
      },
    };
  }
}

/** How often the app hears that a request still going has more to show: often enough to watch, not per chunk. */
const GROWTH_MS = 250;

/**
 * Records one request as the proxy handles it. Every call is safe to make whatever came before, and does nothing
 * once the log has dropped the request.
 */
export class Recording {
  private readonly log: ProxyLog;
  private readonly entry: Entry;
  /** When the app was last told the request grew, and the telling still to come, so a stream fills in as it goes. */
  private toldAt = 0;
  private telling?: NodeJS.Timeout;

  constructor(log: ProxyLog, entry: Entry) {
    this.log = log;
    this.entry = entry;
  }

  get id(): string {
    return this.entry.summary.id;
  }

  /** The conversation it was put in, once its body was read. */
  get conversation(): string | undefined {
    return this.entry.summary.conversation;
  }

  /** The body the app sent. It puts the request in a conversation, whole, before any of it is cut. */
  requestBody(text: string): void {
    this.entry.body = new Body();
    this.log.group(this.entry, parsed(text));
    this.grow(this.entry.body.add(text));
  }

  /** How the reply ended and what it cost, as the app was told. */
  result(details: {stop?: string; input: number; output: number}): void {
    const {summary} = this.entry;
    if (details.stop) {
      summary.stop = details.stop;
    }
    summary.tokens = {input: details.input, output: details.output};
  }

  /** What the request was taken to be once it was read. */
  route(details: {
    model?: string;
    target?: string;
    stream?: boolean;
    key?: string;
  }): void {
    Object.assign(this.entry.summary, details);
    this.log.changed(this.entry);
  }

  /** The model it went to, before pi sends anything. */
  upstream(api: string, baseUrl: string): void {
    this.entry.upstream = {api, baseUrl, events: new Body(), eventCount: 0};
  }

  /** The body pi is about to send the provider. */
  payload(payload: unknown): void {
    const upstream = this.entry.upstream;
    if (!upstream) {
      return;
    }
    upstream.payload = new Body();
    this.grow(upstream.payload.add(JSON.stringify(payload, null, 2) ?? ''));
  }

  /** The provider's answer, before its body. */
  providerResponse(status: number, headers: Record<string, string>): void {
    const upstream = this.entry.upstream;
    if (!upstream) {
      return;
    }
    upstream.status = status;
    upstream.headers = headerList(headers);
    this.log.changed(this.entry);
  }

  /** One of the provider's events, as pi parsed it. */
  providerEvent(data: unknown): void {
    const upstream = this.entry.upstream;
    if (!upstream) {
      return;
    }
    upstream.eventCount++;
    let line: string;
    try {
      line = JSON.stringify(data) ?? String(data);
    } catch {
      line = String(data);
    }
    this.grow(upstream.events.add(`${line}\n`));
  }

  /** The status and headers sent to the app. */
  respond(status: number, headers: OutgoingHttpHeaders): void {
    const {entry} = this;
    entry.firstByte = Date.now() - entry.started;
    entry.response = {status, headers: headerList(headers), body: new Body()};
    entry.summary.status = status;
    this.log.changed(entry);
  }

  /** Part of the body sent to the app, as written. */
  write(text: string): void {
    const body = this.entry.response?.body;
    if (body) {
      this.grow(body.add(text));
    }
  }

  /** Notes that the status was the provider's. */
  fromProvider(): void {
    this.entry.summary.fromProvider = true;
  }

  /** The request ended: answered, failed with `error`, or `closed` by the app before the end. */
  end(outcome: {error?: string; closed?: boolean} = {}): void {
    const {summary} = this.entry;
    if (summary.state !== 'pending') {
      return;
    }
    clearTimeout(this.telling);
    this.telling = undefined;
    summary.ms = Date.now() - this.entry.started;
    summary.error = outcome.error;
    summary.state = outcome.closed
      ? 'closed'
      : outcome.error || (summary.status ?? 0) >= 400
        ? 'failed'
        : 'done';
    this.log.changed(this.entry);
    this.log.ended(this.entry);
  }

  /** Counts what it keeps, and tells the app it grew, at most every GROWTH_MS while it is going. */
  private grow(bytes: number): void {
    this.log.grew(this.entry, bytes);
    if (this.entry.summary.state !== 'pending' || this.telling) {
      return;
    }
    const tell = () => {
      this.telling = undefined;
      this.toldAt = Date.now();
      this.log.changed(this.entry);
    };
    const wait = this.toldAt + GROWTH_MS - Date.now();
    if (wait <= 0) {
      tell();
      return;
    }
    this.telling = setTimeout(tell, wait);
    this.telling.unref();
  }
}

/**
 * The requests the API proxy has answered while recording, newest first. It keeps up to 200 of them and 64 MB in
 * all, dropping the oldest first, and up to 2 MB of each body. Credentials in headers are masked; a provider's own
 * credentials never reach it, since pi adds them after the payload is seen. Given a folder, it saves each request
 * there once it ends, one file each, and reads them back when it starts, so the log outlasts a restart.
 */
export class ProxyLog {
  private entries: Entry[] = [];
  private total = 0;
  private readonly conversations = new Conversations();
  /** Each conversation's title, from its first request. */
  private readonly titles = new Map<string, string>();
  /** Group requests by, as saved. */
  private fields: string[] = [];

  private readonly emit: (change: ProxyExchangeSummary | 'cleared') => void;
  private readonly dir?: string;
  /** Reads and writes of the folder, one after another, so a file is never removed before it is written. */
  private disk: Promise<void>;
  /** Counts clears, so requests read back from before one are left out. */
  private generation = 0;
  /** Settles once the saved requests are read back. */
  readonly loaded: Promise<void>;

  constructor(
    emit: (change: ProxyExchangeSummary | 'cleared') => void = () => {},
    dir?: string,
  ) {
    this.emit = emit;
    this.dir = dir;
    this.loaded = dir ? this.load(dir) : Promise.resolve();
    this.disk = this.loaded;
  }

  /** Starts recording a request. */
  begin(request: IncomingMessage): Recording {
    const entry = Entry.of(request);
    this.entries.unshift(entry);
    this.trim();
    this.emit({...entry.summary});
    return new Recording(this, entry);
  }

  list(): ProxyExchangeSummary[] {
    return this.entries.map(entry => ({...entry.summary}));
  }

  get(id: string): ProxyExchange | undefined {
    return this.entries.find(entry => entry.summary.id === id)?.full();
  }

  /** The requests of a conversation that are still kept, oldest first. */
  conversation(id: string): ProxyExchangeSummary[] {
    return this.entries
      .filter(entry => entry.summary.conversation === id)
      .reverse()
      .map(entry => ({...entry.summary}));
  }

  /** Forgets every request, saved ones too. */
  clear(): Promise<void> {
    this.entries = [];
    this.total = 0;
    this.conversations.clear();
    this.titles.clear();
    this.generation++;
    this.emit('cleared');
    const {dir} = this;
    return dir
      ? this.queue(async () => {
          for (const name of await readdir(dir)) {
            await rm(join(dir, name), {force: true});
          }
        })
      : Promise.resolve();
  }

  /** Waits for what was saved to reach the disk. */
  flushed(): Promise<void> {
    return this.disk;
  }

  /** Changes Group requests by, and groups the requests still kept again, oldest first. */
  groupBy(fields: readonly string[]): void {
    if (fields.join('\n') === this.fields.join('\n')) {
      return;
    }
    this.fields = [...fields];
    this.regroup();
  }

  private regroup(): void {
    this.conversations.clear();
    this.titles.clear();
    for (const entry of [...this.entries].reverse()) {
      const {summary} = entry;
      if (!groupable(summary.method, summary.path) || !entry.body) {
        continue;
      }
      const body = entry.body.view();
      this.group(entry, body.truncated ? undefined : parsed(body.text));
      this.emit({...summary});
    }
  }

  /** @internal Puts a request in a conversation: by the first grouping field it carries, or by its history. */
  group(entry: Entry, body: Record<string, unknown> | undefined): void {
    const {summary} = entry;
    if (!groupable(summary.method, summary.path)) {
      return;
    }
    if (body) {
      entry.chain = historyChain(body);
    }
    const id = fieldId(this.fields, entry.headers, body);
    if (!id && !entry.chain) {
      return;
    }
    const placed = this.conversations.place(entry.chain, id, entry.historyId);
    if (!id) {
      entry.historyId = placed.conversation;
    }
    const title = body && firstMessage(body);
    if (title && !this.titles.has(placed.conversation)) {
      this.titles.set(placed.conversation, title);
    }
    delete summary.retry;
    delete summary.goesBack;
    Object.assign(summary, placed, {
      title: this.titles.get(placed.conversation),
    });
  }

  /** @internal Tells the app what changed of a request it may show. */
  changed(entry: Entry): void {
    if (this.entries.includes(entry)) {
      this.emit({...entry.summary});
    }
  }

  /** @internal Saves a request that ended, if it is still kept. */
  ended(entry: Entry): void {
    const {dir} = this;
    if (!dir || !this.entries.includes(entry)) {
      return;
    }
    const saved = JSON.stringify(entry.save());
    const file = join(dir, `${entry.summary.id}.json`);
    void this.queue(async () => {
      // It may have been dropped while waiting its turn.
      if (!this.entries.includes(entry)) {
        return;
      }
      await mkdir(dir, {recursive: true});
      await writeFile(`${file}.tmp`, saved, {mode: 0o600});
      await rename(`${file}.tmp`, file);
    });
  }

  /** @internal Counts what a request keeps, dropping old ones past the limit. */
  grew(entry: Entry, bytes: number): void {
    if (!bytes || !this.entries.includes(entry)) {
      return;
    }
    entry.summary.size += bytes;
    this.total += bytes;
    this.trim();
  }

  private trim(): void {
    while (
      this.entries.length > MAX_ENTRIES ||
      (this.total > MAX_TOTAL && this.entries.length > 1)
    ) {
      const dropped = this.entries.pop();
      if (dropped) {
        this.total -= dropped.summary.size;
        this.remove(dropped);
      }
    }
  }

  private remove(entry: Entry): void {
    const {dir} = this;
    if (dir) {
      void this.queue(() =>
        rm(join(dir, `${entry.summary.id}.json`), {force: true}),
      );
    }
  }

  /** Runs a step on the folder after the ones before it. A failed step costs only what it would have saved. */
  private queue(step: () => Promise<unknown>): Promise<void> {
    this.disk = this.disk.then(step).then(
      () => {},
      () => {},
    );
    return this.disk;
  }

  /** Reads back the saved requests, older than any that arrived meanwhile, and groups them all again. */
  private async load(dir: string): Promise<void> {
    const generation = this.generation;
    const names = await readdir(dir).catch(() => [] as string[]);
    const restored: Entry[] = [];
    for (const name of names) {
      const file = join(dir, name);
      if (!SAVED_FILE.test(name)) {
        // A write cut short by a quit.
        if (name.endsWith('.tmp')) {
          await rm(file, {force: true}).catch(() => {});
        }
        continue;
      }
      try {
        const value: unknown = JSON.parse(await readFile(file, 'utf8'));
        if (isSaved(value) && `${value.exchange.id}.json` === name) {
          restored.push(Entry.restore(value));
          continue;
        }
      } catch {
        // Unreadable: dropped below like one of an older shape.
      }
      await rm(file, {force: true}).catch(() => {});
    }
    if (generation !== this.generation || !restored.length) {
      return;
    }
    const known = new Set(this.entries.map(entry => entry.summary.id));
    const older = restored
      .filter(entry => !known.has(entry.summary.id))
      .sort((a, b) => b.summary.at - a.summary.at);
    this.entries.push(...older);
    for (const entry of older) {
      this.total += entry.summary.size;
    }
    this.trim();
    this.regroup();
  }
}
