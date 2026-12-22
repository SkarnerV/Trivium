/** A Markdown list, as the indentation of its lines nests it. */
export interface MarkdownList {
  ordered: boolean;
  /** The first item's own number, such as 4 in a list that continues an earlier one. */
  start: number;
  items: ListItem[];
}

export interface ListItem {
  lines: string[];
  nested: MarkdownList[];
}

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

/** How much deeper than its list, in columns, an item starts a list of its own. */
const DEEPER = 2;

function itemAt(line = '') {
  const [, space, marker, text] = ITEM.exec(line) ?? [];
  if (space === undefined || marker === undefined || text === undefined) {
    return undefined;
  }
  const number = Number.parseInt(marker, 10);
  return {
    indent: space.replaceAll('\t', '    ').length,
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
  let at = from;
  while (at < lines.length) {
    const line = lines[at];
    const item = itemAt(line);
    if (item) {
      while (open.length > 1 && item.indent < inner.indent) {
        open.pop();
        inner = open[open.length - 1];
      }
      const parent = inner.list.items.at(-1);
      if (parent && item.indent >= inner.indent + DEEPER) {
        const {indent, ordered, start} = item;
        inner = {list: {ordered, start, items: []}, indent};
        parent.nested.push(inner.list);
        open.push(inner);
      }
      inner.list.items.push({lines: [item.text], nested: []});
      at++;
    } else if (line.trim()) {
      // An indented line goes on with the item above it.
      if (!/^\s{2,}/.test(line)) {
        break;
      }
      inner.list.items.at(-1)?.lines.push(line.trim());
      at++;
    } else {
      // A blank line ends the list, unless a nested one follows.
      let next = at;
      while (next < lines.length && !lines[next].trim()) {
        next++;
      }
      const after = itemAt(lines[next]);
      if (!after || after.indent < first.indent + DEEPER) {
        break;
      }
      at = next;
    }
  }
  return {list, end: at};
}
