import type {CanvasNote} from '../shared/protocol.ts';
import {t} from '../shared/i18n.ts';

/** The files the Preview panel draws as a design canvas: canvas.json, or a name ending in .canvas.json. */
export const CANVAS_FILE = /(?:^|[\\/.])canvas\.json$/i;

/** The longest side a board may have, in CSS pixels: a bigger one would cost the panel a huge frame. */
const MAX_SIDE = 8000;

/** A board as canvas.json lists it, before main finds its file. */
export interface BoardSpec {
  file: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ParsedCanvas =
  | {title?: string; boards: BoardSpec[]; notes: CanvasNote[]}
  | {problem: string};

/**
 * A canvas.json: a "boards" object keyed by each board's HTML file, with its place and size, an optional "order"
 * of those files, and optional "notes" with text at a place. Boards and notes that don't fit the format are left out.
 */
export function parseCanvas(text: string): ParsedCanvas {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {problem: t("It isn't valid JSON.")};
  }
  if (!isRecord(data) || !isRecord(data.boards)) {
    return {problem: t('It has no "boards" object.')};
  }
  const listed = data.boards;
  const order = Array.isArray(data.order)
    ? data.order.filter(file => typeof file === 'string')
    : [];
  const files = [...new Set([...order, ...Object.keys(listed)])].filter(
    file => file in listed,
  );
  const boards = files.flatMap(file => {
    const spec = boardSpec(file, listed[file]);
    return spec ? [spec] : [];
  });
  const notes = isRecord(data.notes)
    ? Object.values(data.notes).flatMap(value => {
        const note = noteSpec(value);
        return note ? [note] : [];
      })
    : [];
  return typeof data.title === 'string'
    ? {title: data.title, boards, notes}
    : {boards, notes};
}

function boardSpec(file: string, value: unknown): BoardSpec | undefined {
  if (!isRecord(value) || !isBoardFile(file)) {
    return undefined;
  }
  const {x, y, w, h, title} = value;
  if (!isCoordinate(x) || !isCoordinate(y) || !isSide(w) || !isSide(h)) {
    return undefined;
  }
  return {
    file,
    title: typeof title === 'string' && title.trim() ? title : file,
    x,
    y,
    w,
    h,
  };
}

function noteSpec(value: unknown): CanvasNote | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const {x, y, text, kind, maxW} = value;
  if (
    !isCoordinate(x) ||
    !isCoordinate(y) ||
    typeof text !== 'string' ||
    !text.trim()
  ) {
    return undefined;
  }
  // "title1" and the like are how Claude Design canvases mark their headings.
  const heading = typeof kind === 'string' && /^(?:heading|title)/.test(kind);
  return isSide(maxW) ? {x, y, text, heading, maxW} : {x, y, text, heading};
}

/** An HTML page inside the canvas's folder, named with forward slashes and never stepping out of it. */
export function isBoardFile(file: string): boolean {
  return (
    /\.html?$/i.test(file) &&
    !file.includes('\\') &&
    !file.includes('\0') &&
    !file.startsWith('/') &&
    !/^[a-z]:/i.test(file) &&
    !file.split('/').some(part => part === '..' || part === '')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value) <= 1_000_000
  );
}

function isSide(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= MAX_SIDE;
}
