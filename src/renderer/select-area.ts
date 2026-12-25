import {type LineMention, MAX_ATTACHED_TEXT} from '../shared/protocol.ts';

/**
 * Select all, kept to one part of the window. An element marked `data-select-area` is a part Ctrl+A (⌘A on macOS)
 * selects once the user has clicked in it: the conversation, a file or diff opened from the Code panel, a previewed text file.
 * Text boxes and the terminal keep their own Select all; anywhere else the key selects nothing, rather than the
 * whole window.
 */

/** Whether a key press is Select all: ⌘A on macOS, Ctrl+A elsewhere. */
export function isSelectAll(
  event: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  mac: boolean,
): boolean {
  return (
    event.key.toLowerCase() === 'a' &&
    (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) &&
    !event.altKey &&
    !event.shiftKey
  );
}

/** Whether an element selects its own text: a text box, a list box or an editable element, as the terminal's input is. */
function ownsSelectAll(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** Keeps Select all to the part of the window last clicked. Returns what undoes it. */
export function installSelectAll(mac: boolean): () => void {
  let area: Element | null = null;
  const onPointerDown = (event: PointerEvent) => {
    area =
      event.target instanceof Element
        ? event.target.closest('[data-select-area]')
        : null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isSelectAll(event, mac) || ownsSelectAll(event.target)) {
      return;
    }
    event.preventDefault();
    if (area?.isConnected) {
      window.getSelection()?.selectAllChildren(area);
    }
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    document.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('keydown', onKeyDown, true);
  };
}

/** Line numbers as runs, such as "12", "12-18" or "10-12, 40". */
export function lineRanges(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let at = 0; at < sorted.length;) {
    let end = at;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) {
      end++;
    }
    runs.push(end === at ? `${sorted[at]}` : `${sorted[at]}-${sorted[end]}`);
    at = end + 1;
  }
  return runs.join(', ');
}

/** Whether text is more than a mention can hold. */
export function isTooLong(text: string): boolean {
  return new TextEncoder().encode(text).length > MAX_ATTACHED_TEXT;
}

/** Where in its file a mention is, after the file's path: ":12-18", " (slides 3-4)", or " (as shown)" without lines. */
function mentionPlace(lines: number[], slides: boolean): string {
  if (!lines.length) {
    return ' (as shown)';
  }
  const ranges = lineRanges(lines);
  return slides
    ? ` (${lines.length === 1 ? 'slide' : 'slides'} ${ranges})`
    : `:${ranges}`;
}

/** What mentioning selected text sends: the file and where in it the text is, then the text quoted. */
export function mentionText(
  rel: string,
  lines: number[],
  text: string,
  slides = false,
): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map(run => run.length),
  );
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `@${rel}${mentionPlace(lines, slides)}\n${fence}\n${text}\n${fence}\n`;
}

/** A message as it goes out: its mentions quoted first, each as `mentionText` puts it, then what the user wrote. */
export function withMentions(
  message: string,
  mentions: LineMention[] = [],
): string {
  return [
    ...mentions.map(each =>
      mentionText(each.rel, each.lines, each.text, each.slides).trimEnd(),
    ),
    message,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Line numbers from runs `lineRanges` wrote. */
function lineNumbers(ranges: string): number[] {
  if (!ranges) {
    return [];
  }
  return ranges.split(', ').flatMap(run => {
    const [first, last = first] = run.split('-').map(Number);
    return Array.from({length: last - first + 1}, (_, at) => first + at);
  });
}

const RANGES = '\\d+(?:-\\d+)?(?:, \\d+(?:-\\d+)?)*';

const MENTION = new RegExp(
  `^@([^\\n]+)(?::(${RANGES})| \\(slides? (${RANGES})\\)| \\(as shown\\))\\n` +
    '(`{3,})\\n([\\s\\S]*?)\\n\\4(?:\\n\\n|$)',
);

/** A sent message taken apart again, as `withMentions` put it together: its mentions, then what the user wrote. */
export function splitMentions(sent: string): {
  mentions: LineMention[];
  message: string;
} {
  const mentions: LineMention[] = [];
  let rest = sent;
  for (let found = MENTION.exec(rest); found; found = MENTION.exec(rest)) {
    const [whole, rel, ranges, slides, , text] = found;
    mentions.push({
      id: crypto.randomUUID(),
      rel,
      lines: lineNumbers(ranges ?? slides ?? ''),
      ...(slides ? {slides: true} : {}),
      text,
    });
    rest = rest.slice(whole.length);
  }
  return {mentions, message: rest};
}

/** The part of an element's text that is in the range, or undefined when the range only touches its edge. */
function partIn(range: Range, element: Element): string | undefined {
  if (!range.intersectsNode(element)) {
    return undefined;
  }
  const part = document.createRange();
  part.selectNodeContents(element);
  if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
    part.setStart(range.startContainer, range.startOffset);
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
    part.setEnd(range.endContainer, range.endOffset);
  }
  const text = part.toString();
  if (!text && element.textContent) {
    return undefined;
  }
  // An empty line holds its own break, so that it keeps its height.
  return text === '\n' ? '' : text;
}

/** What is selected in a view of a file's lines. */
export interface SelectedLines {
  /** Their numbers in the file, in order. */
  lines: number[];
  text: string;
  /** Whether it is only part of one line. */
  partial: boolean;
}

/**
 * The selected part of the lines in `body` that have a line number (`data-line`) in the current version of the
 * file, and those numbers. A diff's removed lines have none, and are left out. A table's row can take several lines,
 * up to its `data-line-end`, and its cells come apart by tabs.
 */
export function selectedLines(range: Range, body: HTMLElement): SelectedLines {
  const lines: number[] = [];
  const parts: string[] = [];
  let whole = '';
  for (const row of body.querySelectorAll<HTMLElement>('[data-line]')) {
    const texts =
      row instanceof HTMLTableRowElement
        ? [...row.cells]
        : [row.querySelector('.text') ?? row];
    const picked = texts
      .map(text => partIn(range, text))
      .filter(part => part !== undefined);
    if (!picked.length) {
      continue;
    }
    const first = Number(row.dataset.line);
    const last = Number(row.dataset.lineEnd ?? first);
    for (let line = first; line <= last; line++) {
      lines.push(line);
    }
    parts.push(picked.join('\t'));
    whole = texts.map(text => text.textContent).join('\t');
  }
  return {
    lines,
    text: parts.join('\n'),
    // Space at a line's ends doesn't show, so a selection of all that does can leave it out.
    partial: parts.length === 1 && parts[0].trim() !== whole.trim(),
  };
}

/**
 * Selected lines as the file has them, for a view drawn from its text, the `source`: every line from the first to the
 * last, with the markup and blank lines the view leaves out. Part of one line stays the words that were selected.
 */
export function sourceLines(
  {lines, text, partial}: SelectedLines,
  source: string | undefined,
): Pick<SelectedLines, 'lines' | 'text'> {
  if (source === undefined || partial || !lines.length) {
    return {lines, text};
  }
  const first = lines[0];
  const quoted = source.split(/\r?\n/).slice(first - 1, lines.at(-1));
  return {
    lines: quoted.map((_, index) => first + index),
    text: quoted.join('\n'),
  };
}
