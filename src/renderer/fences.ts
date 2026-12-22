/** A fenced code block. */
export interface Fence {
  /** Without the indentation of the fence, so that code in a list item copies as it was meant. */
  code: string;
  /** What follows the opening fence, such as "ts". */
  info: string;
  /** False while a reply still being written hasn't come to the closing fence. */
  closed: boolean;
}

/** A line that opens a block. With backquotes further on, it is text that has inline code in it. */
const OPENING = /^(\s*)(`{3,}(?=[^`]*$)|~{3,})(.*)$/;

/**
 * The code block that starts at line `from` and the line after it, or undefined when none starts there. `opening` is
 * that line, for a caller that has taken something off it, such as a list item's marker.
 */
export function parseFence(
  lines: string[],
  from: number,
  opening = lines[from],
): {fence: Fence; end: number} | undefined {
  const [, space, marker, info] = OPENING.exec(opening) ?? [];
  if (space === undefined || marker === undefined || info === undefined) {
    return undefined;
  }
  const indentation = new RegExp(`^\\s{0,${space.length}}`);
  const body: string[] = [];
  let at = from + 1;
  while (at < lines.length && !lines[at].trimStart().startsWith(marker)) {
    body.push(lines[at].replace(indentation, ''));
    at++;
  }
  const closed = at < lines.length;
  return {
    fence: {code: body.join('\n'), info, closed},
    end: closed ? at + 1 : at,
  };
}
