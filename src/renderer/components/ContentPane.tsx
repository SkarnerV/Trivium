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
import {Chevron, CloseIcon} from '../icons.tsx';
import {finder} from '../json-structure.ts';
import {commandKey} from '../platform.ts';
import {SelectionMention} from './SelectionMention.tsx';

/** A tab's list, with the whole height of the tab. */
export function ListView({list}: {list: ReactNode}) {
  return (
    <div className="split-view">
      <div className="split-list">{list}</div>
    </div>
  );
}

export type PaneMode = 'changes' | 'file';

/** What the pane's find bar looks for; its lines mark each match. */
const Find = createContext<RegExp | undefined>(undefined);

const FIND_BOX =
  'mr-1 mb-1.5 ml-4 flex min-h-7.5 flex-none items-center gap-1 rounded-lg bg-soft px-2.5 focus-within:bg-surface focus-within:ring-1 focus-within:ring-edge';
const FIND_INPUT =
  'min-w-0 flex-1 border-0 bg-transparent p-0 font-sans text-sm text-ink outline-none placeholder:text-ink-4';

/**
 * Ctrl+F (⌘F on macOS) and its find bar: it opens once the user last clicked in the Code panel, the list beside the
 * pane included, or while focus is in the pane. Enter goes to the next match, Shift+Enter to the one before, and
 * Escape closes it.
 */
function useFindBar(
  pane: RefObject<HTMLElement | null>,
  body: RefObject<HTMLDivElement | null>,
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
      <div className={FIND_BOX}>
        <input
          ref={input}
          className={FIND_INPUT}
          value={query}
          spellCheck={false}
          aria-label={t('Find')}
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
            } else if (event.key === 'Escape') {
              // Closes the bar, not the pane.
              event.preventDefault();
              close();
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
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Previous match')}
          title={t('Previous match')}
          disabled={!total}
          onClick={() => step(-1)}
        >
          <Chevron open down size={12} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Next match')}
          title={t('Next match')}
          disabled={!total}
          onClick={() => step(1)}
        >
          <Chevron open size={12} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Close find')}
          title={t('Close find')}
          onClick={close}
        >
          <CloseIcon size={11} />
        </button>
      </div>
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
 * marked. An empty line keeps its height.
 */
export function CodeText({runs, text}: {runs?: CodeRun[]; text: string}) {
  const find = useContext(Find);
  if (!text) {
    return ' ';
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

/**
 * A file's text with line numbers, and git's added and changed lines marked in the margin. With `language`, its
 * code is highlighted.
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
  const text = file.tooLarge || file.binary ? null : file.text;
  const code = useMemo(
    () => (text ? highlightLines(text, language) : undefined),
    [text, language],
  );
  if (file.tooLarge) {
    return <p className="diff-note">{t('This file is too large to show.')}</p>;
  }
  if (file.binary || file.text === null) {
    return <p className="diff-note">{t('Binary file.')}</p>;
  }
  if (!file.text) {
    return <p className="diff-note">{t('Empty file.')}</p>;
  }
  const rows = file.text.split(/\r?\n/);
  if (rows.at(-1) === '') {
    rows.pop();
  }
  return (
    <div className="file-lines">
      {rows.map((row, index) => (
        <div
          key={index}
          className={`file-line${marks?.has(index + 1) ? ` is-${marks.get(index + 1)}` : ''}`}
          data-line={index + 1}
        >
          <span className="no">{index + 1}</span>
          <span className="text">
            <CodeText runs={code?.[index]} text={row} />
          </span>
        </div>
      ))}
    </div>
  );
}
