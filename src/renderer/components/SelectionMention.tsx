import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useState,
} from 'react';
import type {LineMention} from '../../shared/protocol.ts';
import {t} from '../i18n.tsx';
import {lineRanges, selectedLines} from '../select-area.ts';
import {setState} from '../store.ts';
import {styleVars} from '../ui/style-vars.ts';

/** Room the button keeps from the edges of the lines' view. */
const EDGE = 8;
/** About the button's width, to keep it in the view at the right edge. */
const WIDTH = 160;

const BUTTON =
  'fixed top-(--anchor-y) left-(--anchor-x) z-dropdown inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 font-sans text-sm font-medium whitespace-nowrap text-ink hover:bg-tab';

type MentionList = Dispatch<SetStateAction<LineMention[]>>;

/** The mentions of the messages being edited in each session, the one opened last at the end. */
const editors = new Map<string, MentionList[]>();

/**
 * Makes `mentions` the list lines mentioned in the session go to while it is mounted, in place of the message box:
 * a sent message being edited takes them.
 */
export function useMentionTarget(session: string, mentions: MentionList) {
  useEffect(() => {
    editors.set(session, [...(editors.get(session) ?? []), mentions]);
    return () => {
      const left = (editors.get(session) ?? []).filter(
        each => each !== mentions,
      );
      if (left.length) {
        editors.set(session, left);
      } else {
        editors.delete(session);
      }
    };
  }, [session, mentions]);
}

interface Shown {
  x: number;
  y: number;
  lines: number[];
  text: string;
}

/**
 * A button beside text selected in a file's lines that puts them in the session's message box, or in a sent message
 * being edited, as a mention: a chip there, sent as the file, the lines' numbers and their text. It shows while the
 * selection's end is in view.
 */
export function SelectionMention({
  body,
  session,
  rel,
}: {
  body: RefObject<HTMLElement | null>;
  session: string;
  rel: string;
}) {
  const [shown, setShown] = useState<Shown>();

  useEffect(() => {
    let frame = 0;
    const measure = (): Shown | undefined => {
      const box = body.current;
      const selection = window.getSelection();
      if (!box || !selection?.rangeCount || selection.isCollapsed) {
        return undefined;
      }
      const range = selection.getRangeAt(0);
      if (!box.contains(range.commonAncestorContainer)) {
        return undefined;
      }
      const picked = selectedLines(range, box);
      const rects = range.getClientRects();
      const end = rects[rects.length - 1];
      const view = box.getBoundingClientRect();
      if (
        !picked.lines.length ||
        !end ||
        end.bottom < view.top ||
        end.bottom > view.bottom - EDGE
      ) {
        return undefined;
      }
      return {
        x: Math.max(
          view.left + EDGE,
          Math.min(end.right + 4, view.right - WIDTH),
        ),
        y: end.bottom + 4,
        ...picked,
      };
    };
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setShown(measure()));
    };
    const box = body.current;
    document.addEventListener('selectionchange', place);
    box?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', place);
      box?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [body]);

  if (!shown) {
    return null;
  }
  const label = t(
    shown.lines.length === 1 ? 'Mention line {lines}' : 'Mention lines {lines}',
    {lines: lineRanges(shown.lines)},
  );
  // Fixed to the window, but inside the panel, which carries the app's theme colors; a portal would sit outside them.
  return (
    <button
      type="button"
      className={BUTTON}
      style={styleVars({
        '--anchor-x': `${shown.x}px`,
        '--anchor-y': `${shown.y}px`,
      })}
      title={label}
      // Pressing the button must not clear the selection it mentions.
      onPointerDown={event => event.preventDefault()}
      onClick={() => {
        const mention = {
          id: crypto.randomUUID(),
          rel,
          lines: shown.lines,
          text: shown.text,
        };
        window.getSelection()?.removeAllRanges();
        const editor = editors.get(session)?.at(-1);
        if (editor) {
          editor(list => [...list, mention]);
          return;
        }
        // Joins any draft still on its way to the box, so mentions made in a row all arrive.
        setState(s => {
          const waiting = s.drafts[session];
          return {
            drafts: {
              ...s.drafts,
              [session]: {
                text: waiting?.text ?? '',
                attachments: waiting?.attachments ?? [],
                mentions: [...(waiting?.mentions ?? []), mention],
                place: waiting ? waiting.place : 'after',
              },
            },
          };
        });
      }}
    >
      <span aria-hidden="true">@</span>
      {label}
    </button>
  );
}
