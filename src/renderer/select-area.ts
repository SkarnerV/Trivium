import type {LineMention} from '../shared/protocol.ts';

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

/** What mentioning selected lines puts in the message box: the file and its line numbers, then the text quoted. */
export function mentionText(
  rel: string,
  lines: number[],
  text: string,
): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map(run => run.length),
  );
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `@${rel}:${lineRanges(lines)}\n${fence}\n${text}\n${fence}\n`;
}

/** A message as it goes out: its mentions quoted first, each as `mentionText` puts it, then what the user wrote. */
export function withMentions(
  message: string,
  mentions: LineMention[] = [],
): string {
  return [
    ...mentions.map(each =>
      mentionText(each.rel, each.lines, each.text).trimEnd(),
    ),
    message,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Line numbers from runs `lineRanges` wrote. */
function lineNumbers(ranges: string): number[] {
  return ranges.split(', ').flatMap(run => {
    const [first, last = first] = run.split('-').map(Number);
    return Array.from({length: last - first + 1}, (_, at) => first + at);
  });
}

const MENTION =
  /^@([^\n]+):(\d+(?:-\d+)?(?:, \d+(?:-\d+)?)*)\n(`{3,})\n([\s\S]*?)\n\3(?:\n\n|$)/;

/** A sent message taken apart again, as `withMentions` put it together: its mentions, then what the user wrote. */
export function splitMentions(sent: string): {
  mentions: LineMention[];
  message: string;
} {
  const mentions: LineMention[] = [];
  let rest = sent;
  for (let found = MENTION.exec(rest); found; found = MENTION.exec(rest)) {
    const [whole, rel, ranges, , text] = found;
    mentions.push({
      id: crypto.randomUUID(),
      rel,
      lines: lineNumbers(ranges),
      text,
    });
    rest = rest.slice(whole.length);
  }
  return {mentions, message: rest};
}

/**
 * The selected part of the lines in `body` that have a line number (`data-line`) in the current version of the
 * file, and those numbers. A diff's removed lines have none, and are left out.
 */
export function selectedLines(
  range: Range,
  body: HTMLElement,
): {lines: number[]; text: string} {
  const lines: number[] = [];
  const parts: string[] = [];
  for (const row of body.querySelectorAll<HTMLElement>('[data-line]')) {
    const text = row.querySelector('.text') ?? row;
    if (!range.intersectsNode(text)) {
      continue;
    }
    const part = document.createRange();
    part.selectNodeContents(text);
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
      part.setStart(range.startContainer, range.startOffset);
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
      part.setEnd(range.endContainer, range.endOffset);
    }
    lines.push(Number(row.dataset.line));
    // An empty line holds its own break, so that it keeps its height.
    const value = part.toString();
    parts.push(value === '\n' ? '' : value);
  }
  return {lines, text: parts.join('\n')};
}
