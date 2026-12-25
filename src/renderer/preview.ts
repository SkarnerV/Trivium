import {createContext, useContext} from 'react';
import {CANVAS_FILE, type CanvasLayout, type Run} from '../shared/protocol.ts';

/**
 * Opens a file in the Preview panel of the session on screen. Unset where nothing can be previewed, so file
 * paths in the conversation stay plain text there.
 */
export const PreviewOpener = createContext<
  ((file: string) => void) | undefined
>(undefined);

export function usePreviewOpener(): ((file: string) => void) | undefined {
  return useContext(PreviewOpener);
}

/** A Mermaid or PlantUML block, drawn. */
export interface DrawnDiagram {
  /** The diagram as a standalone SVG image URL. */
  src: string;
  /** What to call it, such as "Mermaid diagram". */
  name: string;
  /** Its source. */
  code: string;
}

/**
 * The session whose Preview panel a drawn diagram in the conversation can open in. Unset where there is no such
 * panel, such as in the panel itself.
 */
export const PreviewSession = createContext<string | undefined>(undefined);

export function usePreviewSession(): string | undefined {
  return useContext(PreviewSession);
}

/**
 * Text that reads as a path to a file, such as `src/main.ts`, `./report/index.html` or `README.md:12`: no
 * spaces, and a name with an extension. Letters may be of any language. A trailing line number is dropped.
 */
export function filePath(text: string): string | undefined {
  const match =
    /^((?:\.{1,2}[\\/]|~[\\/]|[A-Za-z]:[\\/]|\/)?(?:[\p{L}\p{M}\p{N}_@.+&-]+[\\/])*[\p{L}\p{N}_@+-][\p{L}\p{M}\p{N}_@.+-]*\.[A-Za-z][A-Za-z0-9]{0,7})(?::\d+(?::\d+)?)?$/u.exec(
      text.trim(),
    );
  if (!match || /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    return undefined;
  }
  return match[1];
}

/**
 * The file a Markdown link's target names, such as `./report.html`, `<Q3 deck.pptx>` or `src/cart.ts#L12`, without
 * its line or heading. Unset for a web address, a network share, or a name with no extension.
 */
export function linkedFile(target: string): string | undefined {
  const path = target
    .replace(/^<(.*)>$/, '$1')
    .replace(/#[^\\/.]*$/, '')
    .replace(/:\d+(?::\d+)?$/, '');
  let file = path;
  try {
    file = decodeURIComponent(path);
  } catch {
    // A bare % is part of the name.
  }
  // Two slashes start another machine's address, which must not be reached from a reply.
  if (/^(?:[a-z][a-z0-9+.-]+:|[\\/]{2})/i.test(file)) {
    return undefined;
  }
  return /[^\\/]\.[A-Za-z][A-Za-z0-9]{0,7}$/.test(file) ? file : undefined;
}

/** A table this long is still quick to show; past it, the rest stays in the file. */
const MAX_ROWS = 2000;

/**
 * Rows of a CSV or TSV file, with quoted cells that may hold separators, quotes and line breaks, and the numbers of
 * the first and last line each row takes in the file.
 */
export function parseTable(
  text: string,
  separator: ',' | '\t',
  limit = MAX_ROWS,
): {rows: string[][]; lines: Array<[number, number]>; more: boolean} {
  const rows: string[][] = [];
  const lines: Array<[number, number]> = [];
  let first = 1;
  let line = 1;
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        cell += char;
        if (char === '\n') {
          line++;
        }
      } else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      rows.push(row);
      lines.push([first, line]);
      line++;
      first = line;
      row = [];
      cell = '';
      // The header row and `limit` more.
      if (rows.length > limit) {
        return {rows, lines, more: i < text.length - 1};
      }
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    rows.push([...row, cell]);
    lines.push([first, line]);
  }
  return {rows, lines, more: false};
}

/**
 * The canvas files the agent wrote in `run` that it had not finished writing in `before`, the same run as last seen:
 * each write step that is done now and was not before.
 */
export function canvasWrites(before: Run | undefined, run: Run): string[] {
  const seen = new Set(
    before?.steps.filter(step => step.status === 'done').map(step => step.id),
  );
  return run.steps
    .filter(
      step =>
        step.tool === 'write' &&
        step.status === 'done' &&
        !seen.has(step.id) &&
        CANVAS_FILE.test(step.target),
    )
    .map(step => step.target);
}

/** A canvas's extent, in its own pixels. */
export interface CanvasBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How a canvas shows in its frame: its scale, and where its origin lands, in the frame's pixels. */
export interface CanvasView {
  scale: number;
  x: number;
  y: number;
}

/** How far a note reaches when it doesn't say, in canvas pixels. Notes draw at a fixed text size, so this guesses. */
const NOTE_REACH = {w: 480, h: 64};

/** What a canvas covers: every board, and each note as far as it may reach: a heading above its point, a note below. */
export function canvasBounds(canvas: CanvasLayout): CanvasBox {
  const boxes = [
    ...canvas.boards.map(board => ({
      left: board.x,
      top: board.y,
      right: board.x + board.w,
      bottom: board.y + board.h,
    })),
    ...canvas.notes.map(note => ({
      left: note.x,
      top: note.heading ? note.y - NOTE_REACH.h : note.y,
      right: note.x + (note.maxW ?? NOTE_REACH.w),
      bottom: note.heading ? note.y : note.y + NOTE_REACH.h,
    })),
  ];
  if (!boxes.length) {
    return {left: 0, top: 0, right: 0, bottom: 0};
  }
  return {
    left: Math.min(...boxes.map(box => box.left)),
    top: Math.min(...boxes.map(box => box.top)),
    right: Math.max(...boxes.map(box => box.right)),
    bottom: Math.max(...boxes.map(box => box.bottom)),
  };
}

/** The view that shows the whole canvas centred in a frame, with `margin` around it, and never past actual size. */
export function fitCanvas(
  box: CanvasBox,
  width: number,
  height: number,
  margin: number,
  minScale: number,
): CanvasView {
  const w = Math.max(1, box.right - box.left);
  const h = Math.max(1, box.bottom - box.top);
  const scale = Math.max(
    minScale,
    Math.min(
      1,
      Math.max(1, width - margin * 2) / w,
      Math.max(1, height - margin * 2) / h,
    ),
  );
  return {
    scale,
    x: (width - w * scale) / 2 - box.left * scale,
    y: (height - h * scale) / 2 - box.top * scale,
  };
}
