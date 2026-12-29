import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {DiffLine, ProjectFile} from '../../shared/protocol.ts';
import {
  type CodeRun,
  highlightLines,
  markRuns,
  type Tone,
} from '../highlight.ts';
import {t} from '../i18n.tsx';
import {CloseIcon} from '../icons.tsx';
import {finder} from '../json-structure.ts';
import {commandKey} from '../platform.ts';
import {styleVars} from '../ui/style-vars.ts';
import {FindBar} from './FindBar.tsx';
import {SelectionMention} from './SelectionMention.tsx';

/** A tab's list, with the whole height of the tab. */
export function ListView({list}: {list: ReactNode}) {
  return (
    <div className="split-view">
      <div className="split-list">{list}</div>
    </div>
  );
}

/**
 * A tab's list whose rows are all as wide as the longest of them, so scrolling sideways reads what a narrow panel cuts
 * off. What isn't a row goes in `Pinned`, which would otherwise stretch or scroll away with them.
 */
export function WideListView({list}: {list: ReactNode}) {
  return (
    <ListView
      list={
        // Measured inside the list, since the list's own width counts its scrollbar.
        <div className="@container">
          <div
            className="w-max min-w-full"
            style={styleVars({'--list-width': '100cqw'})}
          >
            {list}
          </div>
        </div>
      }
    />
  );
}

/** A part of a `WideListView` that stays in view, as wide as the list shows, while the rows scroll sideways. */
export function Pinned({children}: {children: ReactNode}) {
  return <div className="sticky left-0 w-(--list-width)">{children}</div>;
}

export type PaneMode = 'changes' | 'file';

/** What the pane's find bar looks for; its lines mark each match. */
const Find = createContext<RegExp | undefined>(undefined);

/**
 * Ctrl+F (⌘F on macOS) and its find bar: it opens once the user last clicked in the Code panel, the list beside the
 * pane included, or while focus is in the pane. Enter goes to the next match, Shift+Enter to the one before, and
 * Escape closes it.
 */
function useFindBar(
  pane: RefObject<HTMLElement | null>,
  body: RefObject<HTMLDivElement | null>,
  barClassName = 'mr-1 mb-1.5 ml-4 flex-none bg-soft',
) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query.trim());
  const find = useMemo(
    () => (open ? finder(searched) : undefined),
    [open, searched],
  );
  const input = useRef<HTMLInputElement>(null);
  const [total, setTotal] = useState(0);
  const [at, setAt] = useState(0);
  const jump = useRef(false);

  useEffect(() => {
    let armed = false;
    const onPointerDown = (event: PointerEvent) => {
      const panel = pane.current?.closest('aside');
      armed = Boolean(
        event.target instanceof Node && panel?.contains(event.target),
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const inPane = pane.current?.contains(document.activeElement);
      if (
        event.key.toLowerCase() !== 'f' ||
        !commandKey(event) ||
        event.altKey ||
        event.shiftKey ||
        !(armed || inPane)
      ) {
        return;
      }
      event.preventDefault();
      setOpen(true);
      // The bar may not be drawn yet; focus it once it is.
      requestAnimationFrame(() => input.current?.select());
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pane]);

  // Counted again whenever the lines change, as the switch between changes and file does.
  useEffect(() => {
    const element = body.current;
    if (!element) {
      return undefined;
    }
    const recount = () => setTotal(element.querySelectorAll('mark').length);
    recount();
    const observer = new MutationObserver(recount);
    observer.observe(element, {childList: true, subtree: true});
    return () => observer.disconnect();
  }, [body]);

  const current = total ? Math.min(at, total - 1) : -1;
  useEffect(() => {
    const marks = [...(body.current?.querySelectorAll('mark') ?? [])];
    marks.forEach((mark, index) =>
      mark.toggleAttribute('data-current', index === current),
    );
    if (jump.current && current >= 0) {
      jump.current = false;
      marks[current]?.scrollIntoView({block: 'center', inline: 'nearest'});
    }
  }, [body, current, total, find]);

  const step = (by: number) => {
    if (total) {
      jump.current = true;
      setAt((current + by + total) % total);
    }
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  return {
    open,
    find,
    bar: open && (
      <FindBar
        input={input}
        className={barClassName}
        label={t('Find')}
        query={query}
        searched={Boolean(searched)}
        at={current}
        total={total}
        onQuery={next => {
          jump.current = true;
          setAt(0);
          setQuery(next);
        }}
        onStep={step}
        onClose={close}
      />
    ),
  };
}

/**
 * A file picked from a list, beside it: its name and folder, a switch between its changes and the whole file when
 * it has both, its actions, and its lines. Escape closes it, and Ctrl+F finds text in it. With `mention`, lines
 * selected in it can be mentioned in that session's message box, by the file's path from its project.
 */
export function ContentPane({
  name,
  dir,
  title,
  meta,
  modes,
  mode,
  onMode,
  actions,
  onClose,
  mention,
  children,
}: {
  name: string;
  dir?: string;
  title?: string;
  meta?: ReactNode;
  modes?: PaneMode[];
  mode?: PaneMode;
  onMode?: (mode: PaneMode) => void;
  actions?: ReactNode;
  onClose: () => void;
  mention?: {session: string; rel: string};
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement>(null);
  const findBar = useFindBar(pane, body);
  return (
    <section
      ref={pane}
      className="content-pane"
      aria-label={title ?? name}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          onClose();
        }
      }}
    >
      <div className="cp-head" title={title}>
        <span className="cp-name mono ellipsis">{name}</span>
        <span className="cp-dir ellipsis">
          {dir}
          {meta && <span className="cp-meta">{meta}</span>}
        </span>
        {modes && modes.length > 1 && onMode && (
          <span className="cp-switch" role="group" aria-label={t('Show')}>
            {modes.map(each => (
              <button
                key={each}
                type="button"
                aria-pressed={each === mode}
                onClick={() => onMode(each)}
              >
                {each === 'changes' ? t('Changes') : t('File')}
              </button>
            ))}
          </span>
        )}
        {actions}
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Close {name}', {name})}
          title={t('Close')}
          onClick={onClose}
        >
          <CloseIcon size={12} />
        </button>
      </div>
      {findBar.bar}
      {/* Selected lines show in a soft tint of the accent that keeps the text's own color, rather than the system's. */}
      <div
        className="cp-body selection:bg-accent/20 selection:text-ink"
        ref={body}
        data-select-area
      >
        <Find.Provider value={findBar.find}>{children}</Find.Provider>
      </div>
      {mention && (
        <SelectionMention
          body={body}
          session={mention.session}
          rel={mention.rel}
        />
      )}
    </section>
  );
}

/** Lines git sees as added or changed, by their number in the file, from that file's diff. */
export function changeMarks(
  lines: DiffLine[] | undefined,
): Map<number, 'add' | 'change'> {
  const marks = new Map<number, 'add' | 'change'>();
  let removed = 0;
  for (const line of lines ?? []) {
    if (line.kind === 'del') {
      removed++;
    } else if (line.kind === 'add') {
      marks.set(line.newNo!, removed > 0 ? 'change' : 'add');
      if (removed > 0) {
        removed--;
      }
    } else {
      removed = 0;
    }
  }
  return marks;
}

const TONES: Record<Tone, string> = {
  keyword: 'text-syntax-keyword',
  string: 'text-syntax-string',
  constant: 'text-syntax-constant',
  comment: 'text-syntax-comment',
  title: 'text-syntax-title',
  tag: 'text-syntax-tag',
};

const MARK =
  'rounded-sm bg-warn-bg text-inherit data-current:bg-warn data-current:text-surface data-current:*:text-surface';

/** Runs of code, each in its tone's color, keyed by the column they start at from `at`. */
export function Runs({runs, at}: {runs: CodeRun[]; at: number}) {
  let column = at;
  return runs.map(run => {
    const start = column;
    column += run.text.length;
    return run.tone ? (
      <span key={start} className={TONES[run.tone]}>
        {run.text}
      </span>
    ) : (
      <span key={start}>{run.text}</span>
    );
  });
}

/**
 * A line of code: its highlighted runs, or its plain text without them, with each match of the pane's find bar
 * marked. An empty line is its own break, which keeps its height and copies as one.
 */
export function CodeText({runs, text}: {runs?: CodeRun[]; text: string}) {
  const find = useContext(Find);
  if (!text) {
    return '\n';
  }
  return markRuns(runs?.length ? runs : [{text}], find).map(piece =>
    piece.match ? (
      <mark key={piece.at} className={MARK}>
        <Runs runs={piece.runs} at={piece.at} />
      </mark>
    ) : (
      <Runs key={piece.at} runs={piece.runs} at={piece.at} />
    ),
  );
}

const ROW = 'file-line flex whitespace-pre-wrap before:w-0.75 before:flex-none';

const MARKED_ROW = {
  add: 'file-line is-add flex whitespace-pre-wrap before:w-0.75 before:flex-none',
  change:
    'file-line is-change flex whitespace-pre-wrap before:w-0.75 before:flex-none',
} as const;

/** How many lines are mounted together; the first batch shows at once and the rest follow in the background. */
const LINES_TOGETHER = 500;

/**
 * Lines of text with line numbers, syntax highlighting when `language` is given, find-bar match highlights, and
 * optional git margin marks. Long files stream in batches unless a search is open.
 */
export function CodeLines({
  text,
  marks,
  language,
}: {
  text: string;
  marks?: Map<number, 'add' | 'change'>;
  language?: string;
}) {
  const find = useContext(Find);
  const code = useMemo(
    () => (text ? highlightLines(text, language) : undefined),
    [text, language],
  );
  const rows = useMemo(() => {
    if (!text) {
      return [];
    }
    const all = text.split(/\r?\n/);
    if (all.length > 1 && all.at(-1) === '') {
      all.pop();
    }
    return all;
  }, [text]);
  const deferred = useDeferredValue(rows.length, LINES_TOGETHER);
  const shown = find ? rows.length : Math.min(deferred, rows.length);
  // Kept while the lines are the same: a long log is many rows, and the panel is drawn again with each step of a run.
  const blocks = useMemo(() => {
    const out: ReactNode[] = [];
    for (let from = 0; from < shown; from += LINES_TOGETHER) {
      out.push(
        <div key={from}>
          {rows.slice(from, from + LINES_TOGETHER).map((row, offset) => {
            const no = from + offset + 1;
            const mark = marks?.get(no);
            return (
              <div
                key={no}
                className={mark ? MARKED_ROW[mark] : ROW}
                data-line={no}
              >
                <span className="no min-w-11 flex-none">{no}</span>
                <span className="text min-w-0 flex-1 wrap-anywhere">
                  <CodeText runs={code?.[from + offset]} text={row} />
                </span>
              </div>
            );
          })}
        </div>,
      );
    }
    return out;
  }, [rows, code, marks, shown]);

  if (!text) {
    return <p className="diff-note">{t('Empty file.')}</p>;
  }
  return <div>{blocks}</div>;
}

/**
 * Scrollable code view used by standalone file tabs (Preview text and source views): shares the same syntax
 * highlighting, Ctrl+F find bar, selection styling and line mentions as `ContentPane`.
 */
export function CodeScrollPane({
  text,
  language,
  mention,
}: {
  text: string;
  language?: string;
  mention?: {session: string; rel: string};
}) {
  const pane = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const findBar = useFindBar(pane, body, 'mx-3 mt-2 mb-1.5 flex-none bg-soft');
  return (
    <div ref={pane} className="flex min-h-0 flex-1 flex-col">
      {findBar.bar}
      <div
        className="cp-body pt-2.5 tab-4 selection:bg-accent/20 selection:text-ink"
        ref={body}
        data-select-area
      >
        <Find.Provider value={findBar.find}>
          <CodeLines text={text} language={language} />
        </Find.Provider>
      </div>
      {mention && (
        <SelectionMention
          body={body}
          session={mention.session}
          rel={mention.rel}
        />
      )}
    </div>
  );
}

/**
 * A file's text with line numbers, and git's added and changed lines marked in the margin. A long line wraps beside
 * its number. With `language`, its code is highlighted.
 */
export function FileText({
  file,
  marks,
  language,
}: {
  file: ProjectFile;
  marks?: Map<number, 'add' | 'change'>;
  language?: string;
}) {
  if (file.tooLarge) {
    return <p className="diff-note">{t('This file is too large to show.')}</p>;
  }
  if (file.binary || file.text === null) {
    return <p className="diff-note">{t('Binary file.')}</p>;
  }
  return <CodeLines text={file.text} marks={marks} language={language} />;
}
