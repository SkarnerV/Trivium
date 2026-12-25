import {type Fence, parseFence} from './fences.ts';

/** A Markdown list, as the indentation of its lines nests it. */
export interface MarkdownList {
  ordered: boolean;
  /** The first item's own number, such as 4 in a list that continues an earlier one. */
  start: number;
  items: ListItem[];
}

/** What an item holds, in order. */
export type ListItem = ItemPart[];

/** `line` is the number, from 1, of the line a part's text or its opening fence is on. */
export type ItemPart =
  | {kind: 'text'; lines: string[]; line: number}
  | {kind: 'list'; list: MarkdownList}
  | {kind: 'code'; fence: Fence; line: number};

const ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;

/** How much deeper than its list, in columns, a line is part of the item above it. */
const DEEPER = 2;

/** How far in a line starts, in columns. */
const indentOf = (line = '') =>
  (/^\s*/.exec(line)?.[0] ?? '').replaceAll('\t', '    ').length;

function itemAt(line = '') {
  const [, marker, text] = ITEM.exec(line) ?? [];
  if (marker === undefined || text === undefined) {
    return undefined;
  }
  const number = Number.parseInt(marker, 10);
  return {
    indent: indentOf(line),
    ordered: !Number.isNaN(number),
    start: Number.isNaN(number) ? 1 : number,
    text,
  };
}

/** The list that starts at line `from` and the line after it, or undefined when none starts there. */
export function parseList(
  lines: string[],
  from: number,
): {list: MarkdownList; end: number} | undefined {
  const first = itemAt(lines[from]);
  if (!first) {
    return undefined;
  }
  const list: MarkdownList = {
    ordered: first.ordered,
    start: first.start,
    items: [],
  };
  /** The lists an item can still join, outermost first. */
  const open = [{list, indent: first.indent}];
  let inner = open[0];
  /** Leaves the lists that something indented by `indent` isn't in. */
  const leave = (indent: number) => {
    while (open.length > 1 && indent < inner.indent) {
      open.pop();
      inner = open[open.length - 1];
    }
  };
  let at = from;
  while (at < lines.length) {
    const line = lines[at];
    const item = itemAt(line);
    if (item) {
      const {indent, ordered, start, text} = item;
      leave(indent);
      const parent = inner.list.items.at(-1);
      if (parent && indent >= inner.indent + DEEPER) {
        inner = {list: {ordered, start, items: []}, indent};
        parent.push({kind: 'list', list: inner.list});
        open.push(inner);
      }
      // An item can open a code block right after its marker.
      const code = parseFence(lines, at, text.padStart(line.length));
      inner.list.items.push([
        code
          ? {kind: 'code', fence: code.fence, line: at + 1}
          : {kind: 'text', lines: [text], line: at + 1},
      ]);
      at = code?.end ?? at + 1;
      continue;
    }
    if (!line.trim()) {
      // A blank line ends the list, unless something further in follows.
      let next = at;
      while (next < lines.length && !lines[next].trim()) {
        next++;
      }
      if (indentOf(lines[next]) < first.indent + DEEPER) {
        break;
      }
      at = next;
      continue;
    }
    const indent = indentOf(line);
    const code = parseFence(lines, at);
    const last = inner.list.items.at(-1)?.at(-1);
    if (
      !code &&
      last?.kind === 'text' &&
      indent >= DEEPER &&
      lines[at - 1].trim()
    ) {
      // An indented line goes on with the text above it.
      last.lines.push(line.trim());
      at++;
      continue;
    }
    if (indent < first.indent + DEEPER) {
      break;
    }
    // Anything else starts a part of the item it is indented under.
    leave(indent - DEEPER);
    inner.list.items
      .at(-1)
      ?.push(
        code
          ? {kind: 'code', fence: code.fence, line: at + 1}
          : {kind: 'text', lines: [line.trim()], line: at + 1},
      );
    at = code?.end ?? at + 1;
  }
  return {list, end: at};
}
