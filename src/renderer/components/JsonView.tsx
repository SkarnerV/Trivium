import {createContext, useContext, useState} from 'react';
import {t} from '../i18n.tsx';
import {Chevron} from '../icons.tsx';
import {oneLine} from '../format.ts';
import {
  eventSummary,
  hasMatch,
  itemName,
  type JsonEvent,
  type JsonValue,
  shown,
  splitMatches,
  type Structured,
} from '../json-structure.ts';
import {Tag} from './Tag.tsx';

/** Strings past this many characters show their start until opened. */
const LONG_STRING = 400;

/** What the body's search box looks for; the tree opens to it and marks it. */
const Find = createContext<RegExp | undefined>(undefined);

const MARK =
  'rounded-sm bg-warn-bg text-inherit data-current:bg-warn data-current:text-surface';

/** Text with each match of the search marked. */
export function Marked({text, find}: {text: string; find?: RegExp}) {
  if (!find) {
    return text;
  }
  return splitMatches(text, find).map(piece =>
    piece.match ? (
      <mark key={piece.at} className={MARK}>
        {piece.text}
      </mark>
    ) : (
      piece.text
    ),
  );
}

const entriesOf = (value: JsonValue[] | {[key: string]: JsonValue}) =>
  Array.isArray(value)
    ? value.map((item, index) => [String(index), item] as const)
    : Object.entries(value);

function count(value: JsonValue[] | {[key: string]: JsonValue}): string {
  const n = entriesOf(value).length;
  if (Array.isArray(value)) {
    return t(n === 1 ? '1 item' : '{n} items', {n});
  }
  return t(n === 1 ? '1 key' : '{n} keys', {n});
}

function Text({value}: {value: string}) {
  const find = useContext(Find);
  const quoted = JSON.stringify(value);
  // A match past the cut shows the whole string.
  const [all, setAll] = useState(
    () =>
      find !== undefined &&
      splitMatches(quoted, find).some(
        piece => piece.match && piece.at + piece.text.length > LONG_STRING,
      ),
  );
  const long = quoted.length > LONG_STRING && !all;
  return (
    <span className="break-all whitespace-pre-wrap text-add">
      <Marked
        text={long ? `${quoted.slice(0, LONG_STRING)}…` : quoted}
        find={find}
      />
      {long && (
        <button
          type="button"
          className="ml-2 cursor-pointer rounded-md border-0 bg-soft px-1.5 font-sans text-xs text-ink-2 hover:bg-tab"
          onClick={() => setAll(true)}
        >
          {t('Show {n} more characters', {
            n: (quoted.length - LONG_STRING).toLocaleString(),
          })}
        </button>
      )}
    </span>
  );
}

function Scalar({value}: {value: null | boolean | number | string}) {
  const find = useContext(Find);
  if (typeof value === 'string') {
    return <Text value={value} />;
  }
  return (
    <span className={typeof value === 'number' ? 'text-warn' : 'text-del'}>
      <Marked text={shown(value)} find={find} />
    </span>
  );
}

function Key({name}: {name?: string}) {
  const find = useContext(Find);
  return name === undefined ? null : (
    <>
      <span className="text-ink">
        <Marked text={shown(name)} find={find} />
      </span>
      <span className="text-ink-3">: </span>
    </>
  );
}

/** A value and, for an object or an array, what is in it, open to the depth asked for or to what is searched for. */
function Node({
  name,
  value,
  depth,
  open: openTo,
  comma,
}: {
  name?: string;
  value: JsonValue;
  depth: number;
  open: number;
  comma: boolean;
}) {
  const find = useContext(Find);
  const [open, setOpen] = useState(
    () => depth < openTo || (find !== undefined && hasMatch(value, find)),
  );
  const tail = comma ? <span className="text-ink-3">,</span> : null;
  if (value === null || typeof value !== 'object') {
    return (
      <div className="pl-4">
        <Key name={name} />
        <Scalar value={value} />
        {tail}
      </div>
    );
  }
  const [start, end] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  const entries = entriesOf(value);
  // Only an item of a list is below the top and has no key.
  const label =
    depth > 0 && name === undefined ? oneLine(itemName(value), 80) : undefined;
  // Tools are listed by name until everything is opened: their schemas would bury the rest.
  const inner =
    name === 'tools' && openTo !== Infinity
      ? Math.min(openTo, depth + 1)
      : openTo;
  if (!entries.length) {
    return (
      <div className="pl-4">
        <Key name={name} />
        <span className="text-ink-3">
          {start}
          {end}
        </span>
        {tail}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center border-0 bg-transparent p-0 text-left font-mono text-sm hover:bg-tray"
        onClick={() => setOpen(!open)}
      >
        <span className="flex w-4 flex-none justify-center text-ink-3">
          <Chevron open={open} size={10} />
        </span>
        <span className="min-w-0">
          <Key name={name} />
          <span className="text-ink-3">{start}</span>
          {!open && (
            <>
              {label ? (
                <span className="mx-1.5">
                  <Tag tone={label === 'assistant' ? 'accent' : 'neutral'}>
                    {label}
                  </Tag>
                </span>
              ) : (
                <span className="text-ink-3"> … </span>
              )}
              <span className="text-ink-3">{end}</span>
              <span className="ml-2 font-sans text-xs text-ink-3">
                {count(value)}
              </span>
              {tail}
            </>
          )}
        </span>
      </button>
      {open && (
        <>
          <div className="ml-2 border-l border-line pl-2">
            {entries.map(([key, item], index) => (
              <Node
                key={key}
                name={Array.isArray(value) ? undefined : key}
                value={item}
                depth={depth + 1}
                open={inner}
                comma={index < entries.length - 1}
              />
            ))}
          </div>
          <div className="pl-4 text-ink-3">
            {end}
            {tail}
          </div>
        </>
      )}
    </div>
  );
}

/** One event of a stream on a line of its own, which opens to its data. */
function EventRow({event, open: openTo}: {event: JsonEvent; open: number}) {
  const find = useContext(Find);
  const {value} = event;
  const structured = value !== null && typeof value === 'object';
  const [open, setOpen] = useState(
    () =>
      openTo > 1 || (structured && find !== undefined && hasMatch(value, find)),
  );
  const {label, preview} = eventSummary(event);
  return (
    <div className="border-b border-line last:border-b-0">
      <button
        type="button"
        aria-expanded={structured ? open : undefined}
        disabled={!structured}
        className="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-0 py-1 text-left font-mono text-sm hover:bg-tray disabled:cursor-default"
        onClick={() => setOpen(!open)}
      >
        <span className="flex w-4 flex-none justify-center text-ink-3">
          {structured && <Chevron open={open} size={10} />}
        </span>
        {label && (
          <span className="flex-none text-ink">
            <Marked text={label} find={find} />
          </span>
        )}
        <span className="min-w-0 truncate text-ink-3">
          <Marked text={oneLine(preview, 300)} find={find} />
        </span>
      </button>
      {open && structured && (
        <div className="pb-1.5 pl-4">
          {/* Opened by hand, it shows its own top level at once. */}
          <Node
            value={value}
            depth={0}
            open={Math.max(openTo, 2)}
            comma={false}
          />
        </div>
      )}
    </div>
  );
}

/**
 * JSON laid out as a tree that folds, with keys, strings, numbers and literals told apart by color. `open` is how
 * deep it starts open: 1 shows only the top, Infinity everything; short of that, tools stay folded. With `find`, what holds a match starts open too,
 * and each match is marked; give it a new key when `find` changes.
 */
export function JsonView({
  data,
  open,
  find,
}: {
  data: Structured;
  open: number;
  find?: RegExp;
}) {
  return (
    <Find value={find}>
      {data.kind === 'json' ? (
        <Node value={data.value} depth={0} open={open} comma={false} />
      ) : (
        data.events.map(event => (
          <EventRow key={event.id} event={event} open={open} />
        ))
      )}
    </Find>
  );
}
