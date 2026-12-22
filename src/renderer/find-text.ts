/** A place in text that comes in pieces. */
interface Spot {
  piece: number;
  offset: number;
}

/**
 * Each match of `find` in text that comes in pieces, as the page holds it: code is one piece per color, so a match may
 * start in one and end in another.
 */
export function matchesAcross(
  pieces: string[],
  find: RegExp,
): Array<{from: Spot; to: Spot}> {
  const starts: number[] = [];
  let text = '';
  for (const piece of pieces) {
    starts.push(text.length);
    text += piece;
  }
  /** The last piece that starts before `at`, or at it when a match starts there. */
  const spot = (at: number, starting: boolean): Spot => {
    const piece = starts.findLastIndex(start =>
      starting ? start <= at : start < at,
    );
    return {piece, offset: at - starts[piece]};
  };
  return [...text.matchAll(new RegExp(find.source, 'gi'))].map(match => ({
    from: spot(match.index, true),
    to: spot(match.index + match[0].length, false),
  }));
}

/** Text in two of these is apart on screen, so no match runs from one into the other. */
const BLOCKS =
  'p, li, h1, h2, h3, h4, td, th, pre, blockquote, div, button, summary > span';
/** Labels and buttons around the conversation, rather than part of it. */
const CONTROLS =
  '.prompt-actions, .reply-actions, .select-none, [aria-hidden="true"]';

/** Where `find` matches in the text `root` shows. Text folded away is left out. */
export function findRanges(root: HTMLElement, find: RegExp): Range[] {
  const ranges: Range[] = [];
  const shown = new Map<Element, boolean>();
  let block: Element | null = null;
  let nodes: Text[] = [];
  const search = () => {
    const pieces = nodes.map(node => node.data);
    for (const {from, to} of matchesAcross(pieces, find)) {
      const range = document.createRange();
      range.setStart(nodes[from.piece], from.offset);
      range.setEnd(nodes[to.piece], to.offset);
      ranges.push(range);
    }
    nodes = [];
  };
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!(node instanceof Text)) {
      if (node instanceof HTMLBRElement) {
        search();
      }
      continue;
    }
    const around = node.parentElement?.closest(BLOCKS) ?? root;
    if (around !== block) {
      search();
      block = around;
    }
    let visible = shown.get(around);
    if (visible === undefined) {
      visible = around.checkVisibility() && !around.closest(CONTROLS);
      shown.set(around, visible);
    }
    if (visible) {
      nodes.push(node);
    }
  }
  search();
  return ranges;
}

/** Scrolls everything the range sits in, up to `scroller`, just enough to bring it into view, centered. */
export function reveal(range: Range, scroller: HTMLElement): void {
  let element = range.startContainer.parentElement;
  while (element) {
    const box = element.getBoundingClientRect();
    const match = range.getBoundingClientRect();
    const scrolls =
      element.scrollHeight > element.clientHeight + 1 ||
      element.scrollWidth > element.clientWidth + 1;
    if (scrolls && (match.top < box.top || match.bottom > box.bottom)) {
      element.scrollTop +=
        match.top - box.top - (element.clientHeight - match.height) / 2;
    }
    if (scrolls && (match.left < box.left || match.right > box.right)) {
      element.scrollLeft +=
        match.left - box.left - (element.clientWidth - match.width) / 2;
    }
    if (element === scroller) {
      return;
    }
    element = element.parentElement;
  }
}
