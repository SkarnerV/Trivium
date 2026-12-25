import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {LineMention} from '../../shared/protocol.ts';
import {t} from '../i18n.tsx';
import {
  isTooLong,
  lineRanges,
  type SelectedLines,
  selectedLines,
  sourceLines,
} from '../select-area.ts';
import {notify, setState, useStore} from '../store.ts';
import {applyStyleVars} from '../ui/style-vars.ts';

/** Room the button keeps from the edges of the lines' view. */
const EDGE = 8;

const BUTTON =
  'z-dropdown inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 font-sans text-sm font-medium whitespace-nowrap text-ink hover:bg-tab';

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

/** Puts a mention in the session's message box, or in a sent message being edited. */
function addMention(session: string, picked: Omit<LineMention, 'id'>): void {
  if (isTooLong(picked.text)) {
    notify(t('This selection is larger than 1 MB. Select less text.'));
    return;
  }
  const mention = {id: crypto.randomUUID(), ...picked};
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
}

interface Shown extends SelectedLines {
  /** Where the selection's last line shows, and the view it is in. */
  end: DOMRect;
  view: DOMRect;
}

/**
 * A button beside text selected in a file's lines that puts them in the session's message box, or in a sent message
 * being edited, as a mention: a chip there, sent as the file, the lines' numbers and their text. It shows once the
 * mouse is let go, while the selection's end is in view.
 */
export function SelectionMention({
  body,
  session,
  rel,
  source,
}: {
  body: RefObject<HTMLElement | null>;
  session: string;
  rel: string;
  /** The file's text, where the view is drawn from it rather than showing it as it is. */
  source?: string;
}) {
  const [shown, setShown] = useState<Shown>();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let frame = 0;
    // A button under the pointer would take the drag over, and the selection would run to the end of the file.
    let dragging = false;
    const measure = (): Shown | undefined => {
      const box = body.current;
      const selection = window.getSelection();
      if (dragging || !box || !selection?.rangeCount || selection.isCollapsed) {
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
      return {end, view, ...picked};
    };
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setShown(measure()));
    };
    const press = () => {
      dragging = true;
      place();
    };
    const release = () => {
      dragging = false;
      place();
    };
    const box = body.current;
    box?.addEventListener('pointerdown', press);
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);
    document.addEventListener('selectionchange', place);
    box?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      box?.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
      document.removeEventListener('selectionchange', place);
      box?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [body]);

  // Just under the selection's end, or over it at the bottom of the view, and as far right as the view has room for:
  // how wide the button is depends on the line numbers and the language.
  useLayoutEffect(() => {
    if (!button.current || !shown) {
      return;
    }
    const {offsetWidth: width, offsetHeight: height} = button.current;
    const {end, view} = shown;
    const x = Math.min(end.right + 4, view.right - EDGE - width);
    const under = end.bottom + 4;
    const y = under + height > view.bottom ? end.top - 4 - height : under;
    applyStyleVars(button.current, {
      '--anchor-x': `${Math.max(view.left + EDGE, x)}px`,
      '--anchor-y': `${y}px`,
    });
  }, [shown]);

  if (!shown) {
    return null;
  }
  const {lines, text} = sourceLines(shown, source);
  const label = t(
    lines.length === 1 ? 'Mention line {lines}' : 'Mention lines {lines}',
    {lines: lineRanges(lines)},
  );
  // Fixed to the window, but inside the panel, which carries the app's theme colors; a portal would sit outside them.
  return (
    <button
      ref={button}
      type="button"
      className={`fixed top-(--anchor-y) left-(--anchor-x) ${BUTTON}`}
      title={label}
      // Pressing the button must not clear the selection it mentions.
      onPointerDown={event => event.preventDefault()}
      onClick={() => {
        window.getSelection()?.removeAllRanges();
        addMention(session, {rel, lines, text});
      }}
    >
      <span aria-hidden="true">@</span>
      {label}
    </button>
  );
}

/**
 * The same button for a file shown in a frame, whose selection the main process reads. It stays in the frame's corner,
 * since the panel can't see where in the frame the text is.
 */
export function FrameMention({session, id}: {session: string; id: string}) {
  const selection = useStore(s =>
    s.readerSelection?.id === id ? s.readerSelection : undefined,
  );
  // The frame loads again once the file changes, and nothing is selected in it then.
  useEffect(() => () => setState({readerSelection: undefined}), []);
  if (!selection?.text) {
    return null;
  }
  const {rel, text, slides = []} = selection;
  const label = slides.length
    ? t(
        slides.length === 1
          ? 'Mention text on slide {slides}'
          : 'Mention text on slides {slides}',
        {slides: lineRanges(slides)},
      )
    : t('Mention selected text');
  return (
    <button
      type="button"
      className={`absolute right-5 bottom-5 ${BUTTON}`}
      title={label}
      onClick={() => {
        setState({readerSelection: undefined});
        addMention(session, {
          rel,
          lines: slides,
          ...(slides.length ? {slides: true} : {}),
          text,
        });
      }}
    >
      <span aria-hidden="true">@</span>
      {label}
    </button>
  );
}
