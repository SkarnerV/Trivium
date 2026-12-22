import {
  type RefObject,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from 'react';
import {findRanges, reveal} from '../find-text.ts';
import {t} from '../i18n.tsx';
import {SearchIcon} from '../icons.tsx';
import {finder} from '../json-structure.ts';
import {MODAL} from '../modal-focus.ts';
import {commandKey, keyCombo} from '../platform.ts';
import {FIND_BUTTON, FindBar} from './FindBar.tsx';

// Marked over the text, not in it, so a long conversation isn't drawn again for each letter typed. The conversations
// of a split view share these two; the `found` variants in tailwind.css color them.
const found = new Highlight();
const current = new Highlight();
current.priority = 1;
CSS.highlights.set('find', found);
CSS.highlights.set('find-current', current);

interface Matches {
  ranges: Range[];
  at: number;
}

const NONE: Matches = {ranges: [], at: 0};

const KEYS = ['⌘', 'F'];

/** Steps and replies that arrive while the bar is open are searched this often, in ms. */
const REFRESH = 200;

/** The first match at or below the top of what is on screen, or else the last one. */
function firstInView(ranges: Range[], scroller: HTMLElement): number {
  const {top} = scroller.getBoundingClientRect();
  const at = ranges.findIndex(
    range => range.getBoundingClientRect().bottom > top,
  );
  return at < 0 ? Math.max(0, ranges.length - 1) : at;
}

/** Which of `ranges` is the match that was showing, now that text may have come before it. */
function sameMatch(ranges: Range[], {ranges: old, at}: Matches): number {
  const was = old.at(at);
  const same = ranges.findIndex(
    range =>
      range.startContainer === was?.startContainer &&
      range.startOffset === was.startOffset,
  );
  return same < 0 ? Math.max(0, Math.min(at, ranges.length - 1)) : same;
}

/**
 * Finds text in the conversation that `scroller` holds: a button, and once it or Ctrl+F (⌘F on macOS) is pressed, a
 * bar. A file open in the side panel answers Ctrl+F first when the user is working there.
 */
export function ConversationFind({
  scroller,
  focused,
}: {
  scroller: RefObject<HTMLElement | null>;
  /** The conversation the keyboard acts on, the only one unless the view is split. */
  focused: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState(NONE);
  const searched = useDeferredValue(query.trim());
  const input = useRef<HTMLInputElement>(null);
  const before = useRef<Element>(null);
  const jump = useRef(false);

  const show = () => {
    if (!input.current) {
      before.current = document.activeElement;
    }
    setOpen(true);
    // The bar may not be drawn yet; focus it once it is.
    requestAnimationFrame(() => input.current?.select());
  };
  const close = () => {
    setOpen(false);
    setQuery('');
    if (before.current instanceof HTMLElement) {
      before.current.focus();
    }
  };

  useEffect(() => {
    if (!focused) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === 'f' &&
        commandKey(event) &&
        !event.altKey &&
        !event.shiftKey &&
        !event.defaultPrevented &&
        !document.querySelector(MODAL)
      ) {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focused]);

  useEffect(() => {
    const element = scroller.current;
    const find = open ? finder(searched) : undefined;
    if (!element || !find) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      timer = undefined;
      const ranges = findRanges(element, find);
      jump.current = true;
      setMatches({ranges, at: firstInView(ranges, element)});
    });
    const observer = new MutationObserver(() => {
      timer ??= setTimeout(() => {
        timer = undefined;
        const next = findRanges(element, find);
        setMatches(last => ({ranges: next, at: sameMatch(next, last)}));
      }, REFRESH);
    });
    observer.observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
      // A step opened or folded shows or hides text without changing it.
      attributes: true,
      attributeFilter: ['open'],
    });
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      setMatches(NONE);
    };
  }, [scroller, open, searched]);

  useEffect(() => {
    const showing = matches.ranges.at(matches.at);
    for (const range of matches.ranges) {
      found.add(range);
    }
    if (showing) {
      current.add(showing);
      if (jump.current && scroller.current) {
        jump.current = false;
        reveal(showing, scroller.current);
      }
    }
    return () => {
      for (const range of matches.ranges) {
        found.delete(range);
      }
      if (showing) {
        current.delete(showing);
      }
    };
  }, [matches, scroller]);

  if (!open) {
    const label = t('Find in conversation');
    return (
      <button
        type="button"
        className={FIND_BUTTON}
        aria-label={label}
        title={`${label} (${keyCombo(KEYS)})`}
        onClick={show}
      >
        <SearchIcon size={15} />
      </button>
    );
  }
  const total = matches.ranges.length;
  return (
    <FindBar
      input={input}
      className="w-72 min-w-44 bg-tray"
      label={t('Find in conversation')}
      query={query}
      searched={Boolean(searched)}
      at={matches.at}
      total={total}
      onQuery={setQuery}
      onStep={by => {
        if (total) {
          jump.current = true;
          setMatches(last => ({...last, at: (last.at + by + total) % total}));
        }
      }}
      onClose={close}
    />
  );
}
