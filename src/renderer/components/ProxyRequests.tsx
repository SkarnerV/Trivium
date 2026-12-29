import {
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ProxyBody,
  ProxyExchange,
  ProxyExchangeSummary,
  ProxyHeader,
} from '../../shared/protocol.ts';
import {getLocale, t} from '../i18n.tsx';
import {Chevron, CopyIcon} from '../icons.tsx';
import {finder, structure} from '../json-structure.ts';
import {JsonView, Marked} from './JsonView.tsx';
import {Tag, type Tone, TONES} from './Tag.tsx';
import {
  type Ask,
  askOf,
  combined,
  type Reply,
  replyOf,
  type ToolCall,
} from '../model-messages.ts';
import {duration, fileSize} from '../format.ts';
import {attempt, notify, setState, trivium, useStore} from '../store.ts';
import {styleVars} from '../ui/style-vars.ts';

const QUIET =
  'inline-flex min-h-7.5 flex-none cursor-pointer items-center rounded-lg border border-transparent bg-transparent px-2.5 text-sm whitespace-nowrap text-ink-2 hover:bg-tab disabled:cursor-default disabled:opacity-45';
const SEGMENT =
  'cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-1 text-sm text-ink-2 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-edge';
const TAB =
  'cursor-pointer border-0 border-b-2 border-transparent bg-transparent px-0 pb-2 text-sm text-ink-3 aria-selected:border-accent aria-selected:text-ink';

type Pane = 'request' | 'response' | 'payload' | 'provider';
const PANES: Pane[] = ['request', 'response', 'payload', 'provider'];
const PANE_LABELS: Record<Pane, string> = {
  request: 'Request',
  response: 'Response',
  payload: 'Provider request',
  provider: 'Provider response',
};

const clock = (at: number) =>
  new Date(at).toLocaleTimeString(getLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const failed = (item: ProxyExchangeSummary) =>
  item.state === 'failed' || item.state === 'closed';

/** The status, or how far it got without one. */
function statusText(item: ProxyExchangeSummary): string {
  if (item.state === 'closed') {
    return t('Closed by the app');
  }
  if (item.status === undefined) {
    return item.state === 'pending' ? t('Waiting') : t('Failed');
  }
  return String(item.status);
}

const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** The request as a curl command. Masked keys stay masked. */
function curl(exchange: ProxyExchange): string {
  const host =
    exchange.request.headers.find(item => item.name.toLowerCase() === 'host')
      ?.value ?? '127.0.0.1';
  const lines = [
    `curl -X ${exchange.method} ${quote(`http://${host}${exchange.path}`)}`,
    ...exchange.request.headers
      .filter(
        item =>
          !/^(host|content-length|connection)$/i.test(item.name) &&
          item.value !== '',
      )
      .map(item => `  -H ${quote(`${item.name}: ${item.value}`)}`),
  ];
  const body = exchange.request.body?.text;
  if (body) {
    lines.push(`  --data-raw ${quote(body)}`);
  }
  return lines.join(' \\\n');
}

async function copy(text: string) {
  await attempt(() => trivium.copyText(text));
  notify(t('Copied'), 'info');
}

/** Whether headers show, and how to change that. */
interface Fold {
  open: boolean;
  onOpen: (open: boolean) => void;
}

function Headers({headers, fold}: {headers: ProxyHeader[]; fold: Fold}) {
  if (!headers.length) {
    return null;
  }
  // A header may come more than once, even with the same value.
  const seen = new Map<string, number>();
  const rows = headers.map(item => {
    const id = `${item.name}
${item.value}`;
    const count = seen.get(id) ?? 0;
    seen.set(id, count + 1);
    return {
      ...item,
      id: `${id}
${count}`,
    };
  });
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={fold.open}
        className="flex cursor-pointer items-center gap-1.5 self-start border-0 bg-transparent p-0 text-sm font-semibold text-ink"
        onClick={() => fold.onOpen(!fold.open)}
      >
        <Chevron open={fold.open} />
        {t('Headers')}
        <span className="font-normal text-ink-3">{count(headers.length)}</span>
      </button>
      {fold.open && (
        <table className="w-full border-separate border-spacing-0 font-mono text-sm">
          <tbody>
            {rows.map(item => (
              <tr key={item.id}>
                <th
                  scope="row"
                  className="w-1/4 py-0.5 pr-4 text-left align-top font-normal break-all text-ink-3"
                >
                  {item.name}
                </th>
                <td className="py-0.5 break-all text-ink">{item.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Whether a stream shows as the one response it adds up to, and how to change that. */
interface Combine {
  on: boolean;
  onChange: (on: boolean) => void;
}

/** How deep a combined response starts open: down to what its tool calls ask for. */
const RESPONSE_DEPTH = 7;

function Body({
  title,
  body,
  kind,
  combine,
}: {
  title: string;
  body: ProxyBody;
  kind?: string;
  combine: Combine;
}) {
  const [raw, setRaw] = useState(false);
  /** How deep the tree is open, and a count that starts it over at that depth. */
  const [fold, setFold] = useState<{to: number; n: number}>();
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query.trim());
  const find = useMemo(() => finder(searched), [searched]);
  /** The matches on show, counted as the tree opens and closes, and the one picked. */
  const [total, setTotal] = useState(0);
  const [at, setAt] = useState(0);
  const jump = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const watch = useCallback((element: HTMLDivElement | null) => {
    box.current = element;
    if (!element) {
      return undefined;
    }
    const recount = () => setTotal(element.querySelectorAll('mark').length);
    const observer = new MutationObserver(recount);
    observer.observe(element, {childList: true, subtree: true});
    return () => observer.disconnect();
  }, []);
  const current = total ? Math.min(at, total - 1) : -1;
  useEffect(() => {
    const marks = [...(box.current?.querySelectorAll('mark') ?? [])];
    marks.forEach((mark, index) =>
      mark.toggleAttribute('data-current', index === current),
    );
    if (jump.current && current >= 0) {
      jump.current = false;
      marks[current]?.scrollIntoView({block: 'nearest'});
    }
  }, [current, total, find, raw, combine.on]);
  const step = (by: number) => {
    if (total) {
      jump.current = true;
      setAt((current + by + total) % total);
    }
  };
  const data = useMemo(
    () => structure(body.text, !body.truncated),
    [body.text, body.truncated],
  );
  const whole = useMemo(
    () => (data?.kind === 'events' ? combined(data.events) : undefined),
    [data],
  );
  const one = combine.on ? whole : undefined;
  // A stream starts with each event on one line, or the response it adds up to open; JSON with its top two levels open.
  const events = data?.kind === 'events' ? data.events.length : undefined;
  const openTo =
    fold?.to ?? (one ? RESPONSE_DEPTH : events === undefined ? 2 : 1);
  /** Shows the tree: a stream's events or, combined, its one response, folded as each starts out. */
  const showTree = (on: boolean) => {
    setRaw(false);
    if (whole && on !== combine.on) {
      setFold(undefined);
      combine.onChange(on);
    }
  };
  const refold = (to: number) => setFold({to, n: (fold?.n ?? 0) + 1});
  const meta = [
    fileSize(body.size),
    kind,
    events !== undefined &&
      t(events === 1 ? '{n} event' : '{n} events', {n: events}),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="m-0 text-sm font-semibold text-ink">{title}</h4>
        <span className="flex-1 text-sm whitespace-nowrap text-ink-3">
          {meta}
        </span>
        {body.text && (
          <label className="flex min-h-7.5 w-56 items-center gap-1.5 rounded-lg bg-soft px-2.5 focus-within:bg-surface focus-within:ring-1 focus-within:ring-edge">
            <input
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-ink outline-none placeholder:text-ink-4"
              value={query}
              spellCheck={false}
              aria-label={t('Find in {name}', {name: title})}
              placeholder={t('Find')}
              onChange={event => {
                jump.current = true;
                setAt(0);
                setQuery(event.target.value);
              }}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  step(event.shiftKey ? -1 : 1);
                } else if (event.key === 'Escape' && query) {
                  event.preventDefault();
                  setQuery('');
                }
              }}
            />
            {searched && (
              <span className="flex-none text-xs text-ink-3" aria-live="polite">
                {total
                  ? t('{n} of {total}', {n: current + 1, total})
                  : t('No matches')}
              </span>
            )}
          </label>
        )}
        {data && !raw && (
          <>
            <button
              type="button"
              className={QUIET}
              onClick={() => refold(Infinity)}
            >
              {t('Expand all')}
            </button>
            <button type="button" className={QUIET} onClick={() => refold(1)}>
              {t('Collapse all')}
            </button>
          </>
        )}
        {data && (
          <div
            role="group"
            aria-label={t('Body view')}
            className="flex rounded-lg bg-soft p-0.5"
          >
            <button
              type="button"
              className={SEGMENT}
              aria-pressed={!raw && !one}
              onClick={() => showTree(false)}
            >
              {whole ? t('Events') : t('Pretty')}
            </button>
            {whole && (
              <button
                type="button"
                className={SEGMENT}
                aria-pressed={!raw && one !== undefined}
                title={t('The stream put together as one response')}
                onClick={() => showTree(true)}
              >
                {t('Combined')}
              </button>
            )}
            <button
              type="button"
              className={SEGMENT}
              aria-pressed={raw}
              onClick={() => setRaw(true)}
            >
              {t('Raw')}
            </button>
          </div>
        )}
        <button
          type="button"
          className={QUIET}
          aria-label={t('Copy {name}', {name: title})}
          title={t('Copy')}
          disabled={!body.text}
          onClick={() =>
            void copy(one && !raw ? JSON.stringify(one, null, 2) : body.text)
          }
        >
          <CopyIcon size={14} />
        </button>
      </div>
      {body.truncated && (
        <p className="m-0 rounded-lg bg-soft px-2.5 py-2 text-sm text-ink-2">
          {t('Only the first {size} of it is kept.', {
            size: fileSize(new TextEncoder().encode(body.text).length),
          })}
        </p>
      )}
      {body.text ? (
        <div ref={watch} className="min-w-0 font-mono text-sm/relaxed">
          {data && !raw ? (
            <JsonView
              key={`${fold?.n ?? 0}:${searched}`}
              data={one ? {kind: 'json', value: one} : data}
              open={openTo}
              find={find}
            />
          ) : (
            <pre className="m-0 font-mono break-all whitespace-pre-wrap text-ink">
              <Marked text={body.text} find={find} />
            </pre>
          )}
        </div>
      ) : (
        <p className="m-0 text-sm text-ink-3">{t('Empty')}</p>
      )}
    </section>
  );
}

/** How a request ended, or that it is still going. */
function StatusTag({item}: {item: ProxyExchangeSummary}) {
  if (item.state === 'pending') {
    return (
      <Tag tone="accent">
        <span className="size-1.5 rounded-full bg-accent" />
        {t('Live')}
      </Tag>
    );
  }
  let tone: Tone = 'ok';
  if (item.state === 'closed' || item.fromProvider) {
    tone = 'warn';
  } else if (failed(item)) {
    tone = 'bad';
  }
  return (
    <Tag tone={tone} mono={item.status !== undefined}>
      {statusText(item)}
    </Tag>
  );
}

/** Stop reasons worth a look: a reply cut short or held back, or one that asks for tools. */
const STOP_TONES = new Map<string, Tone>([
  ['length', 'warn'],
  ['max_tokens', 'warn'],
  ['model_context_window_exceeded', 'warn'],
  ['content_filter', 'warn'],
  ['refusal', 'warn'],
  ['tool_calls', 'accent'],
  ['tool_use', 'accent'],
  ['function_call', 'accent'],
]);

const StopTag = ({stop}: {stop: string}) => (
  <Tag tone={STOP_TONES.get(stop) ?? 'neutral'} mono>
    {stop}
  </Tag>
);

/** What a request's line says beyond its status: why it stopped, and whether it repeated or went back. */
function Marks({item}: {item: ProxyExchangeSummary}) {
  return (
    <>
      {item.stop && <StopTag stop={item.stop} />}
      {item.retry && <Tag tone="warn">{t('Retry')}</Tag>}
      {item.goesBack && (
        <Tag tone="warn">{t('Goes back to an earlier point')}</Tag>
      )}
    </>
  );
}

/** Text that may be long, cut at a few thousand characters with a button for the rest. */
function Prose({text, quiet = false}: {text: string; quiet?: boolean}) {
  const [whole, setWhole] = useState(false);
  const cut = !whole && text.length > PROSE_CUT;
  return (
    <div
      className={`m-0 wrap-break-word whitespace-pre-wrap ${quiet ? 'text-sm/relaxed text-ink-3' : 'text-base/relaxed text-ink'}`}
    >
      {cut ? `${text.slice(0, PROSE_CUT)}…` : text}
      {cut && (
        <button
          type="button"
          className="ml-1.5 cursor-pointer border-0 bg-transparent p-0 text-sm text-accent-text"
          onClick={() => setWhole(true)}
        >
          {t('Show all')}
        </button>
      )}
    </div>
  );
}

const PROSE_CUT = 3000;

function Calls({calls}: {calls: ToolCall[]}) {
  return calls.map(call => (
    <div key={call.at} className="flex min-w-0 items-start gap-2">
      <Tag tone="accent" mono>
        {call.name || t('Tool')}
      </Tag>
      <code className="min-w-0 font-mono text-sm/4.5 break-all text-ink-2">
        {call.input.length > PROSE_CUT
          ? `${call.input.slice(0, PROSE_CUT)}…`
          : call.input}
      </code>
    </div>
  ));
}

/** What the model said back, as far as it got. */
function ReplyView({reply, live}: {reply: Reply; live: boolean}) {
  const empty = !reply.text && !reply.thinking && !reply.calls.length;
  return (
    <section aria-label={t('Reply')} className="flex flex-col gap-2.5">
      <div className="flex items-center gap-1.5">
        <Tag tone="accent">{reply.role}</Tag>
        {reply.stop && <StopTag stop={reply.stop} />}
      </div>
      {reply.thinking && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-ink-3">{t('Thinking')}</span>
          <Prose quiet text={reply.thinking} />
        </div>
      )}
      {reply.text && <Prose text={reply.text} />}
      <Calls calls={reply.calls} />
      {empty && (
        <p className="m-0 text-sm text-ink-3">
          {live ? t('Nothing has been sent back yet.') : t('Empty')}
        </p>
      )}
    </section>
  );
}

/** The messages a request's turn adds, with how much came before. */
function AskView({ask}: {ask: Ask}) {
  const before = [
    ask.earlier > 0 &&
      t(ask.earlier === 1 ? '{n} earlier message' : '{n} earlier messages', {
        n: ask.earlier,
      }),
    ask.system && t('System prompt'),
    ask.tools > 0 &&
      t(ask.tools === 1 ? '{n} tool' : '{n} tools', {n: ask.tools}),
  ].filter(Boolean);
  return (
    <section aria-label={t('Messages')} className="flex flex-col gap-3.5">
      {before.length > 0 && (
        <p className="m-0 text-xs text-ink-3">{before.join(' · ')}</p>
      )}
      {ask.latest.map(message => (
        <div key={message.at} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Tag tone={message.role === 'assistant' ? 'accent' : 'neutral'}>
              {message.result ? t('Tool result') : message.role}
            </Tag>
            {message.images > 0 && (
              <Tag tone="neutral">
                {t(message.images === 1 ? '{n} image' : '{n} images', {
                  n: message.images,
                })}
              </Tag>
            )}
          </div>
          {message.text && <Prose text={message.text} />}
          <Calls calls={message.calls} />
        </div>
      ))}
    </section>
  );
}

/** Whether a fold is open, as chosen by hand, or not chosen yet. */
interface Choice {
  open?: boolean;
  onOpen: (open: boolean) => void;
}

/**
 * The tab's raw parts: headers and bodies as recorded. Folded under what they say, unless nothing could be read
 * out of them or the request is still going.
 */
function Raw({
  choice,
  shown,
  facts,
  children,
}: {
  choice: Choice;
  /** Open when nothing has been chosen. */
  shown: boolean;
  facts: string[];
  children: ReactNode;
}) {
  const open = choice.open ?? shown;
  return (
    <section className="flex flex-col gap-3.5 border-t border-line pt-3">
      <button
        type="button"
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1.5 self-start border-0 bg-transparent p-0 text-sm text-ink-2"
        onClick={() => choice.onOpen(!open)}
      >
        <Chevron open={open} />
        {t('Raw')}
        {facts.map(fact => (
          <Tag key={fact} tone="neutral">
            {fact}
          </Tag>
        ))}
      </button>
      {open && children}
    </section>
  );
}

const readBody = (body: ProxyBody | undefined) =>
  body?.text ? structure(body.text, !body.truncated) : undefined;

const sizeFacts = (body: ProxyBody | undefined): string[] => {
  if (!body?.size) {
    return [];
  }
  const data = readBody(body);
  return [
    fileSize(body.size),
    ...(data?.kind === 'events'
      ? [
          t(data.events.length === 1 ? '{n} event' : '{n} events', {
            n: data.events.length,
          }),
        ]
      : []),
  ];
};

const headerFacts = (headers: ProxyHeader[]) =>
  headers.length
    ? [
        t(headers.length === 1 ? '{n} header' : '{n} headers', {
          n: headers.length,
        }),
      ]
    : [];

function PaneContent({
  exchange,
  pane,
  headers,
  raw,
  combine,
}: {
  exchange: ProxyExchange;
  pane: Pane;
  headers: Fold;
  raw: Choice;
  combine: Combine;
}) {
  const {upstream, response} = exchange;
  const live = exchange.state === 'pending';
  const nothing = (text: string) => (
    <p className="m-0 text-sm text-ink-3">{text}</p>
  );
  const ask = (body: ProxyBody | undefined) => {
    const data = readBody(body);
    return data?.kind === 'json' ? askOf(data.value) : undefined;
  };
  const reply = (body: ProxyBody | undefined) => {
    const data = readBody(body);
    return data ? replyOf(data) : undefined;
  };
  switch (pane) {
    case 'request': {
      const found = ask(exchange.request.body);
      return (
        <>
          {found && <AskView ask={found} />}
          <Raw
            choice={raw}
            shown={!found}
            facts={[
              ...headerFacts(exchange.request.headers),
              ...sizeFacts(exchange.request.body),
            ]}
          >
            <Headers headers={exchange.request.headers} fold={headers} />
            {exchange.request.body && (
              <Body
                title={t('Body')}
                body={exchange.request.body}
                combine={combine}
              />
            )}
          </Raw>
        </>
      );
    }
    case 'response': {
      if (!response) {
        return nothing(
          live
            ? t('Nothing has been sent back yet.')
            : t('Nothing was sent back.'),
        );
      }
      const found = reply(response.body);
      const all = [
        {name: 'status', value: String(response.status)},
        ...response.headers,
      ];
      return (
        <>
          {found && <ReplyView reply={found} live={live} />}
          <Raw
            choice={raw}
            shown={live || !found}
            facts={[...headerFacts(all), ...sizeFacts(response.body)]}
          >
            <Headers fold={headers} headers={all} />
            <Body
              title={t('Body')}
              body={response.body}
              kind={exchange.stream ? t('as sent') : undefined}
              combine={combine}
            />
          </Raw>
        </>
      );
    }
    case 'payload': {
      if (!upstream) {
        return nothing(t('This request was answered without a provider.'));
      }
      const found = ask(upstream.payload);
      return (
        <>
          {found && <AskView ask={found} />}
          <Raw
            choice={raw}
            shown={!found}
            facts={[upstream.api, ...sizeFacts(upstream.payload)]}
          >
            <Headers
              fold={headers}
              headers={[
                {name: 'api', value: upstream.api},
                {name: 'base url', value: upstream.baseUrl},
              ]}
            />
            <p className="m-0 text-sm text-ink-3">
              {t("The provider's own key and sign-in aren't recorded.")}
            </p>
            {upstream.payload ? (
              <Body
                title={t('Payload')}
                body={upstream.payload}
                kind={t('as pi sent it')}
                combine={combine}
              />
            ) : (
              nothing(t('pi sent nothing yet.'))
            )}
          </Raw>
        </>
      );
    }
    case 'provider': {
      if (!upstream) {
        return nothing(t('This request was answered without a provider.'));
      }
      const found =
        upstream.eventCount > 0 ? reply(upstream.events) : undefined;
      const answer =
        upstream.status === undefined
          ? []
          : [
              {name: 'status', value: String(upstream.status)},
              ...(upstream.headers ?? []),
            ];
      return (
        <>
          {found && <ReplyView reply={found} live={live} />}
          <Raw
            choice={raw}
            shown={live || !found}
            facts={[...headerFacts(answer), ...sizeFacts(upstream.events)]}
          >
            {upstream.status === undefined ? (
              nothing(t('The provider has not answered yet.'))
            ) : (
              <Headers fold={headers} headers={answer} />
            )}
            {upstream.eventCount > 0 ? (
              <Body
                title={t('Events')}
                body={upstream.events}
                combine={combine}
              />
            ) : (
              nothing(t("pi reports no events of this provider's reply."))
            )}
          </Raw>
        </>
      );
    }
  }
}

function Detail({
  summary,
  pane,
  onPane,
  headers,
  raw,
  combine,
  older,
  newer,
}: {
  summary: ProxyExchangeSummary;
  pane: Pane;
  onPane: (pane: Pane) => void;
  headers: Fold;
  raw: Choice;
  combine: Combine;
  /** Picks the request before or after it in the conversation, where there is one. */
  older?: () => void;
  newer?: () => void;
}) {
  const [exchange, setExchange] = useState<ProxyExchange | null>();
  // A request still going has more to show each time it moves on.
  useEffect(() => {
    let current = true;
    void attempt(() => trivium.proxyExchange(summary.id)).then(found => {
      if (current) {
        setExchange(found ?? null);
      }
    });
    return () => {
      current = false;
    };
  }, [summary]);
  if (exchange === undefined) {
    return null;
  }
  if (exchange === null) {
    return (
      <p className="m-0 px-1 text-sm text-ink-3">
        {t('This request is no longer kept.')}
      </p>
    );
  }
  const model =
    exchange.model &&
    (exchange.target && exchange.target !== exchange.model
      ? `${exchange.model} → ${exchange.target}`
      : exchange.model);
  // The figures a request is read for: what it cost and how long it took.
  const figures = [
    exchange.tokens && [t('Tokens in'), count(exchange.tokens.input)],
    exchange.tokens && [t('Tokens out'), count(exchange.tokens.output)],
    exchange.ms !== undefined && [t('Time taken'), duration(exchange.ms)],
    exchange.firstByte !== undefined && [
      t('First byte'),
      duration(exchange.firstByte),
    ],
  ].filter((item): item is string[] => Array.isArray(item));
  // The rest, in one quiet line: what it was, when, how big, and where from.
  const facts = [
    clock(exchange.at),
    exchange.request.body &&
      t('{size} sent', {size: fileSize(exchange.request.body.size)}),
    exchange.response &&
      t('{size} back', {size: fileSize(exchange.response.body.size)}),
    exchange.key && t('Key: {name}', {name: exchange.key}),
    exchange.client && t('From {address}', {address: exchange.client}),
  ].filter(Boolean);
  return (
    <section
      aria-label={t('Request details')}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5"
    >
      <div className="flex flex-none flex-col gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <StatusTag item={exchange} />
            {exchange.fromProvider && (
              <Tag tone="warn">{t('from the provider')}</Tag>
            )}
            {model && (
              <h3 className="m-0 text-lg font-medium break-all text-ink">
                {model}
              </h3>
            )}
            <Marks item={exchange} />
            {exchange.stream && <Tag tone="neutral">{t('Streamed')}</Tag>}
          </div>
          {(older || newer) && (
            // Newer requests sit above in the list, so up is the next one.
            <span className="flex flex-none">
              <button
                type="button"
                className={QUIET}
                aria-label={t('Next request')}
                title={t('Next request')}
                disabled={!newer}
                onClick={newer}
              >
                <Chevron open down size={14} />
              </button>
              <button
                type="button"
                className={QUIET}
                aria-label={t('Previous request')}
                title={t('Previous request')}
                disabled={!older}
                onClick={older}
              >
                <Chevron open={false} down size={14} />
              </button>
            </span>
          )}
        </div>
        {figures.length > 0 && (
          <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1">
            {figures.map(([label, value]) => (
              <div key={label} className="flex flex-col">
                <dt className="text-xs text-ink-3">{label}</dt>
                <dd className="m-0 font-mono text-md text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <span className="min-w-0 flex-1 truncate">
            <span className="font-mono">
              {exchange.n !== undefined && `#${exchange.n} `}
              {exchange.method} {exchange.path}
            </span>
            {facts.map(fact => ` · ${fact}`)}
          </span>
          <button
            type="button"
            className="flex-none cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-0.5 text-xs text-ink-3 hover:bg-tab hover:text-ink disabled:cursor-default disabled:opacity-45"
            disabled={exchange.request.body?.truncated}
            onClick={() => void copy(curl(exchange))}
          >
            {t('Copy as cURL')}
          </button>
        </div>
      </div>
      {exchange.error && (
        <p
          className={`m-0 flex-none rounded-lg px-2.5 py-2 text-sm ${exchange.state === 'closed' || exchange.fromProvider ? TONES.warn : TONES.bad}`}
        >
          {exchange.error}
        </p>
      )}
      <div
        role="tablist"
        className="flex flex-none gap-4.5 border-b border-edge"
      >
        {PANES.map(id => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pane === id}
            className={TAB}
            onClick={() => onPane(id)}
          >
            {t(PANE_LABELS[id])}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        className="flex flex-col gap-3.5 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-auto"
      >
        <PaneContent
          key={pane}
          exchange={exchange}
          pane={pane}
          headers={headers}
          raw={raw}
          combine={combine}
        />
      </div>
    </section>
  );
}

const count = (n: number) => n.toLocaleString(getLocale());

/** Where requests that belong to no conversation are listed. */
const OTHER = '';

interface Conversation {
  id: string;
  /** Its requests that are kept, newest first. */
  items: ProxyExchangeSummary[];
  title?: string;
  agent?: string;
  errors: number;
  live: boolean;
}

/** The log's conversations, most recently active first, and the requests that belong to none. */
function conversationsOf(log: ProxyExchangeSummary[]): {
  conversations: Conversation[];
  other: ProxyExchangeSummary[];
} {
  const byId = new Map<string, Conversation>();
  const other: ProxyExchangeSummary[] = [];
  for (const item of log) {
    if (item.conversation === undefined) {
      other.push(item);
      continue;
    }
    let found = byId.get(item.conversation);
    if (!found) {
      found = {id: item.conversation, items: [], errors: 0, live: false};
      byId.set(item.conversation, found);
    }
    found.items.push(item);
    found.title ??= item.title;
    found.agent ??= item.agent;
    found.errors += failed(item) ? 1 : 0;
    found.live ||= item.state === 'pending';
  }
  return {conversations: [...byId.values()], other};
}

const BAR =
  'block h-full origin-bottom scale-y-(--progress) rounded-[1px] bg-ink-4 group-aria-pressed:bg-ink data-[tone=bad]:bg-del data-[tone=live]:bg-accent data-[tone=warn]:bg-warn';

function barTone(item: ProxyExchangeSummary): string | undefined {
  if (item.state === 'pending') {
    return 'live';
  }
  if (item.state === 'closed' || item.fromProvider) {
    return 'warn';
  }
  return item.state === 'failed' ? 'bad' : undefined;
}

/** One bar per request, oldest on the left, as tall as the tokens it sent. A click picks it. */
function RequestMap({
  items,
  picked,
  onPick,
}: {
  items: ProxyExchangeSummary[];
  picked?: string;
  onPick: (id: string) => void;
}) {
  const ordered = [...items].reverse();
  const most = Math.max(1, ...ordered.map(item => item.tokens?.input ?? 0));
  // Past about a hundred requests the bars touch, so each one still gets its share of the width.
  const gap = ordered.length > 100 ? 'px-0' : 'px-px';
  return (
    <div className="flex flex-col gap-1">
      <div
        role="group"
        aria-label={t('One bar per request, as tall as the tokens it sent')}
        className="flex h-9 items-end overflow-hidden"
      >
        {ordered.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === picked}
            aria-label={t('Request {n}, {status}', {
              n: item.n ?? '',
              status: statusText(item),
            })}
            title={`#${item.n ?? ''} · ${statusText(item)}${item.tokens ? ` · ${count(item.tokens.input)}` : ''}`}
            className={`group h-full max-w-3 min-w-0 flex-1 cursor-pointer border-0 bg-transparent py-0 ${gap}`}
            onClick={() => onPick(item.id)}
          >
            <span
              className={BAR}
              data-tone={barTone(item)}
              style={styleVars({
                '--progress': Math.max(0.06, (item.tokens?.input ?? 0) / most),
              })}
            />
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-ink-3">
        {t('Height: tokens sent. Red failed, amber refused or closed.')}
      </p>
    </div>
  );
}

const CELL = 'border-b border-line px-1.5 py-1 align-middle whitespace-nowrap';
const HEAD =
  'sticky top-0 border-b border-edge bg-surface px-1.5 py-1.5 font-sans font-medium whitespace-nowrap text-ink-3';
/** Beside the picked request, the list takes the column's height left over and scrolls on its own. */
const LIST = '@3xl:min-h-0 @3xl:flex-1 @3xl:overflow-auto';

/** A conversation's requests, newest first, one line each. */
function RequestRows({
  items,
  picked,
  onPick,
}: {
  items: ProxyExchangeSummary[];
  picked?: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className={LIST}>
      <table className="w-full border-separate border-spacing-0 font-mono text-sm">
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} text-left`}>
              #
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              {t('Status')}
            </th>
            <th scope="col" className={`${HEAD} w-full text-left`}>
              {t('Stop reason')}
            </th>
            <th
              scope="col"
              className={`${HEAD} text-right`}
              title={t('Tokens in')}
            >
              {t('In')}
            </th>
            <th
              scope="col"
              className={`${HEAD} text-right`}
              title={t('Time taken')}
            >
              {t('Took')}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr
              key={item.id}
              aria-selected={item.id === picked}
              className="cursor-pointer hover:bg-tray aria-selected:bg-line"
              onClick={() => onPick(item.id)}
            >
              <td className={`${CELL} text-ink-3`}>
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent p-0 font-mono text-ink-3"
                  onClick={() => onPick(item.id)}
                >
                  {item.n ?? '—'}
                </button>
              </td>
              <td className={CELL}>
                <StatusTag item={item} />
              </td>
              <td className={`${CELL} max-w-0`}>
                <span className="flex gap-1 overflow-hidden">
                  <Marks item={item} />
                </span>
              </td>
              <td className={`${CELL} text-right text-ink-2`}>
                {item.tokens ? count(item.tokens.input) : '—'}
              </td>
              <td className={`${CELL} text-right text-ink-2`}>
                {item.ms === undefined ? '…' : duration(item.ms)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && (
        <p className="m-0 px-2 py-6 text-center text-sm text-ink-3">
          {t('No requests match.')}
        </p>
      )}
    </div>
  );
}

const ROW =
  'flex w-full min-w-0 cursor-pointer flex-col gap-0.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left text-ink hover:bg-tray aria-pressed:bg-line aria-selected:bg-line';

/** Every request, newest first, two lines each: what it asked for, then where it came from. */
function AllRows({
  items,
  picked,
  onPick,
}: {
  items: ProxyExchangeSummary[];
  picked?: string;
  onPick: (id: string) => void;
}) {
  if (!items.length) {
    return (
      <p className="m-0 px-2 py-6 text-center text-sm text-ink-3">
        {t('No requests match.')}
      </p>
    );
  }
  return (
    <ol className={`m-0 flex list-none flex-col p-0 ${LIST}`}>
      {items.map(item => (
        <li key={item.id}>
          <button
            type="button"
            aria-pressed={item.id === picked}
            className={ROW}
            onClick={() => onPick(item.id)}
          >
            <span className="flex w-full items-center gap-2 font-mono text-sm">
              <span className="min-w-0 flex-1 truncate">
                <span className="text-ink-3">{item.method}</span> {item.path}
              </span>
              <StatusTag item={item} />
            </span>
            <span className="flex w-full gap-2 text-xs text-ink-3">
              <span className="min-w-0 flex-1 truncate">
                {[
                  item.agent,
                  item.model,
                  item.n !== undefined && `#${item.n}`,
                  item.stop,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="flex-none font-mono">{clock(item.at)}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The conversations, most recently active first, and the requests that belong to none, to pick one from. */
function ConversationList({
  conversations,
  other,
  shown,
  onShow,
}: {
  conversations: Conversation[];
  other: number;
  shown: string;
  onShow: (id: string) => void;
}) {
  return (
    <div
      role="listbox"
      aria-label={t('Conversations')}
      className={`flex min-w-0 flex-col gap-0.5 ${LIST}`}
    >
      {conversations.map(conversation => (
        <button
          key={conversation.id}
          type="button"
          role="option"
          aria-selected={conversation.id === shown}
          className={ROW}
          onClick={() => onShow(conversation.id)}
        >
          <span className="line-clamp-2 text-sm font-medium wrap-break-word">
            {conversation.title ?? conversation.id}
          </span>
          <span className="flex flex-wrap gap-x-1.5 text-xs text-ink-3">
            {conversation.agent && <span>{conversation.agent}</span>}
            <span>
              {t(
                conversation.items.length === 1
                  ? '{n} request'
                  : '{n} requests',
                {n: conversation.items.length},
              )}
            </span>
            <span>{clock(conversation.items[0]?.at ?? 0)}</span>
            {conversation.live && (
              <span className="text-accent-text">{t('Live')}</span>
            )}
            {conversation.errors > 0 && (
              <span className="text-del">
                {t(conversation.errors === 1 ? '{n} error' : '{n} errors', {
                  n: conversation.errors,
                })}
              </span>
            )}
          </span>
        </button>
      ))}
      {other > 0 && (
        <button
          type="button"
          role="option"
          aria-selected={shown === OTHER}
          className={`${ROW} mt-1 border-t border-line`}
          onClick={() => onShow(OTHER)}
        >
          <span className="text-sm text-ink-2">
            {t('Not part of a conversation')}
          </span>
          <span className="text-xs text-ink-3">
            {t(other === 1 ? '{n} request' : '{n} requests', {n: other})}
          </span>
        </button>
      )}
    </div>
  );
}

/** The open conversation's id for the log's routes, and its totals. */
function ConversationFacts({conversation}: {conversation: Conversation}) {
  const {items} = conversation;
  const output = items.reduce(
    (sum, item) => sum + (item.tokens?.output ?? 0),
    0,
  );
  const stats = [
    [t('Requests'), count(items.length)],
    [t('Tokens in, newest'), count(items[0]?.tokens?.input ?? 0)],
    [t('Tokens out'), count(output)],
    [t('Errors'), count(conversation.errors)],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-2 px-2.5">
      <p className="m-0 flex min-w-0 items-center gap-1 font-mono text-xs text-ink-3">
        <span className="min-w-0 truncate">{conversation.id}</span>
        <button
          type="button"
          className={QUIET}
          aria-label={t('Copy conversation id')}
          title={t('Copy conversation id')}
          onClick={() => void copy(conversation.id)}
        >
          <CopyIcon size={13} />
        </button>
      </p>
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-xs text-ink-3">{label}</dt>
            <dd className="m-0 font-mono text-sm text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type View = 'conversations' | 'all';
const VIEWS: Array<{value: View; label: string}> = [
  {value: 'conversations', label: 'By conversation'},
  {value: 'all', label: 'All requests'},
];

/**
 * The API proxy's Requests view: what apps sent through it and got back, and what went to the provider and came
 * back, for the requests recorded while Record requests is on. A column finds a request, by conversation or among
 * all of them; the picked request takes the rest of the width.
 */
export function ProxyRequests({recording}: {recording: boolean}) {
  const log = useStore(s => s.proxyLog);
  const [view, setView] = useState<View>('conversations');
  /** The conversation picked, or none yet: then the most recently active one. */
  const [chosen, setChosen] = useState<string>();
  /** Whether the column lists the conversations to pick from, in place of the open one's requests. */
  const [listing, setListing] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [pane, setPane] = useState<Pane>('request');
  /** Whether headers show, kept from request to request so the body keeps its place. Folded at first. */
  const [headersOpen, setHeadersOpen] = useState(false);
  /** Whether the raw parts show, once chosen by hand, kept from request to request. */
  const [rawOpen, setRawOpen] = useState<boolean>();
  /** Whether streams show as one response, kept from request to request. */
  const [combining, setCombining] = useState(false);
  const [filter, setFilter] = useState('');
  const [errorsOnly, setErrorsOnly] = useState(false);
  /** Where the picked request shows, to bring it into view when it sits below the list. */
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void attempt(() => trivium.proxyLog()).then(
      list => list && setState({proxyLog: list}),
    );
  }, []);
  const grouped = useMemo(() => conversationsOf(log ?? []), [log]);
  const shown =
    chosen !== undefined &&
    (chosen === OTHER
      ? grouped.other.length > 0
      : grouped.conversations.some(item => item.id === chosen))
      ? chosen
      : (grouped.conversations[0]?.id ?? OTHER);
  const conversation = grouped.conversations.find(item => item.id === shown);
  const items = useMemo(() => {
    const words = filter.trim().toLowerCase();
    const scope =
      view === 'all' ? (log ?? []) : (conversation?.items ?? grouped.other);
    return scope.filter(
      item =>
        (!errorsOnly || failed(item)) &&
        (!words ||
          [
            item.method,
            item.path,
            item.model,
            item.target,
            item.status,
            item.stop,
          ]
            .join(' ')
            .toLowerCase()
            .includes(words)),
    );
  }, [view, log, conversation, grouped, filter, errorsOnly]);
  if (!log) {
    return null;
  }

  if (!log.length) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <p className="m-0 text-md font-medium text-ink">
          {recording ? t('No requests yet') : t('No requests recorded')}
        </p>
        <p className="m-0 max-w-md text-base/normal text-ink-3">
          {recording
            ? t('Requests show here as apps send them.')
            : t(
                'Turn on Record requests in Setup to see what apps send through the proxy, what went to the provider, and what came back.',
              )}
        </p>
      </div>
    );
  }

  // Until one is picked, the newest request shows.
  const at = Math.max(
    0,
    items.findIndex(item => item.id === picked),
  );
  const selected = items.at(at);
  const pick = (id: string) => setPicked(id);
  /** Picks a request from the list or the map, and scrolls to it when it shows below the window's edge. */
  const show = (id: string) => {
    pick(id);
    requestAnimationFrame(() => {
      const box = holder.current;
      if (box && box.getBoundingClientRect().top > window.innerHeight - 160) {
        box.scrollIntoView({block: 'start', behavior: 'smooth'});
      }
    });
  };
  const detail = selected ? (
    <Detail
      key={selected.id}
      summary={selected}
      pane={pane}
      onPane={setPane}
      headers={{open: headersOpen, onOpen: setHeadersOpen}}
      raw={{open: rawOpen, onOpen: setRawOpen}}
      combine={{on: combining, onChange: setCombining}}
      older={at + 1 < items.length ? () => pick(items[at + 1].id) : undefined}
      newer={at > 0 ? () => pick(items[at - 1].id) : undefined}
    />
  ) : (
    <p className="m-0 py-6 text-sm text-ink-3">{t('No requests match.')}</p>
  );
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label={t('Group')}
        className="flex rounded-lg bg-soft p-0.5"
      >
        {VIEWS.map(option => (
          <button
            key={option.value}
            type="button"
            className={SEGMENT}
            aria-pressed={view === option.value}
            onClick={() => setView(option.value)}
          >
            {t(option.label)}
          </button>
        ))}
      </div>
      <span className="flex-1" />
      <button
        type="button"
        className={QUIET}
        onClick={() => {
          setPicked(undefined);
          setChosen(undefined);
          setListing(false);
          void attempt(() => trivium.clearProxyLog());
        }}
      >
        {t('Clear')}
      </button>
    </div>
  );
  const filters = (
    <div className="flex items-center gap-2">
      <input
        className="min-h-7.5 min-w-0 flex-1 rounded-lg border-0 bg-soft px-2.5 text-sm text-ink outline-none placeholder:text-ink-4 focus:bg-surface focus:ring-1 focus:ring-edge"
        value={filter}
        spellCheck={false}
        aria-label={t('Filter requests')}
        placeholder={t('Filter by path, model, status or stop reason')}
        onChange={event => setFilter(event.target.value)}
      />
      <div
        role="group"
        aria-label={t('Show')}
        className="flex rounded-lg bg-soft p-0.5"
      >
        <button
          type="button"
          className={SEGMENT}
          aria-pressed={!errorsOnly}
          onClick={() => setErrorsOnly(false)}
        >
          {t('All')}
        </button>
        <button
          type="button"
          className={SEGMENT}
          aria-pressed={errorsOnly}
          onClick={() => setErrorsOnly(true)}
        >
          {t('Errors')}
        </button>
      </div>
    </div>
  );

  const models = [
    ...new Set(conversation?.items.map(item => item.model).filter(Boolean)),
  ];
  const position = grouped.conversations.findIndex(item => item.id === shown);
  const picker = (
    <button
      type="button"
      aria-expanded={listing}
      className="flex w-full min-w-0 cursor-pointer items-start gap-2 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-ink hover:bg-tray aria-expanded:bg-soft"
      onClick={() => setListing(!listing)}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-md font-semibold wrap-break-word">
          {conversation
            ? (conversation.title ?? conversation.id)
            : t('Not part of a conversation')}
        </span>
        <span className="truncate text-xs text-ink-3">
          {conversation
            ? [conversation.agent, ...models].filter(Boolean).join(' · ')
            : t('Requests without messages to group, such as ones turned away')}
        </span>
      </span>
      <span className="flex flex-none items-center gap-1 pt-0.5 text-xs whitespace-nowrap text-ink-3">
        {position >= 0 &&
          t('{n} of {total}', {
            n: position + 1,
            total: grouped.conversations.length,
          })}
        <Chevron open={listing} down />
      </span>
    </button>
  );
  let column;
  if (view === 'all') {
    column = (
      <>
        {filters}
        <AllRows items={items} picked={selected?.id} onPick={show} />
      </>
    );
  } else if (listing) {
    column = (
      <>
        {picker}
        <ConversationList
          conversations={grouped.conversations}
          other={grouped.other.length}
          shown={shown}
          onShow={id => {
            setChosen(id);
            setPicked(undefined);
            setListing(false);
          }}
        />
      </>
    );
  } else {
    column = (
      <>
        {picker}
        {conversation && (
          <>
            <ConversationFacts conversation={conversation} />
            <RequestMap
              items={conversation.items}
              picked={selected?.id}
              onPick={show}
            />
          </>
        )}
        {filters}
        <RequestRows items={items} picked={selected?.id} onPick={show} />
      </>
    );
  }
  // The view fills the page's height. Side by side, the list and the open tab each scroll on their own; stacked,
  // the two scroll together.
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {toolbar}
      <div className="@container min-h-0 flex-1">
        <div className="flex h-full flex-col gap-6 overflow-auto @3xl:flex-row @3xl:overflow-hidden">
          <div className="flex w-full min-w-0 flex-none flex-col gap-3 @3xl:w-90">
            {column}
          </div>
          <div
            ref={holder}
            className="flex min-h-0 min-w-0 flex-col @3xl:flex-1"
          >
            {detail}
          </div>
        </div>
      </div>
    </div>
  );
}
