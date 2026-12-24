import {existsSync} from 'node:fs';
import {
  mkdir,
  readFile,
  realpath,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import {join} from 'node:path';
import {triviumDir} from './apps.ts';
import type {DesignChoice} from '../shared/protocol.ts';
import {type BoardSpec, parseCanvas} from './canvas.ts';

/** Where the design tool keeps its drafts: a folder for each session, and in it one for each design. */
export const designsDir = join(triviumDir, 'designs');

/** The folder of one session's designs. Its id comes from the session's file, so one that isn't plain is refused. */
export function sessionDesigns(id: string): string {
  if (!/^[a-z\d](?:[\w.-]*[a-z\d])?$/i.test(id)) {
    throw new Error(`"${id}" isn't a session's id.`);
  }
  return join(designsDir, id);
}

/** Deletes a session's designs with the session. A page still open in Preview can hold its folder for a moment. */
export async function deleteDesigns(id: string): Promise<void> {
  await rm(sessionDesigns(id), {recursive: true, force: true, maxRetries: 3});
}

/** Each board is a page of its own, so more than this would be slow to draw and hard to compare. */
export const MAX_BOARDS = 12;

/** The space between boards, in canvas pixels. */
const GAP = 80;
/** Rows are further apart, which leaves room for the titles above the boards. */
const ROW_GAP = 160;
/** The side panel is taller than it is wide. Boards are arranged to show as large as they can in this shape. */
const PANEL = {w: 2, h: 3};
/** Boards compare best side by side, so fewer rows win over ones that would show them this much larger. */
const WORTH_A_ROW = 1.15;
/** Keeps a draft's path well under Windows' limit of 260 characters. */
const MAX_STEM = 48;
/** The styles the boards of a design share. */
const STYLES = 'styles.css';

export interface DesignBoard {
  title: string;
  html: string;
  width: number;
  height: number;
}

export interface Design {
  name: string;
  css?: string;
  boards: DesignBoard[];
}

export interface SavedBoard extends DesignChoice {
  path: string;
}

export interface SavedDesign {
  /** The canvas, past any links, as the Preview panel knows it. */
  file: string;
  /** Every board on the canvas, also those from earlier calls. */
  boards: SavedBoard[];
}

/**
 * Writes a design into `dir` as a canvas of HTML pages. A design saved before under the same name keeps its boards:
 * one with the same title is replaced where it is, and the others go after them.
 */
export async function saveDesign(
  dir: string,
  design: Design,
): Promise<SavedDesign> {
  const stem = fileStem(design.name);
  const sent = new Map<string, DesignBoard>();
  for (const board of design.boards) {
    const file = `${fileStem(board.title)}.html`;
    if (sent.has(file)) {
      throw new Error(
        `Two boards would be saved as ${file}. Give each board a title of its own.`,
      );
    }
    sent.set(file, board);
  }
  const folder = join(dir, stem);
  const canvas = join(folder, `${stem}.canvas.json`);
  const kept = await savedBoards(canvas);
  const files = [...new Set([...kept.keys(), ...sent.keys()])];
  if (files.length > MAX_BOARDS) {
    throw new Error(
      `A design holds up to ${MAX_BOARDS} boards, and this one would have ${files.length}. Use a new name for the rest.`,
    );
  }
  await mkdir(folder, {recursive: true});
  const styles = join(folder, STYLES);
  const restyled = design.css !== undefined;
  if (restyled || !existsSync(styles)) {
    await writeFile(styles, design.css ?? '');
  }
  const now = new Date();
  for (const file of files) {
    const board = sent.get(file);
    if (board) {
      await writeFile(join(folder, file), pageOf(board));
    } else if (restyled) {
      // A board reloads when its own file changes, so new styles have to touch it. One that is gone shows as missing.
      await utimes(join(folder, file), now, now).catch(() => {});
    }
  }
  const boards = placed(
    files.flatMap(file => {
      const board = sent.get(file);
      const spec = board
        ? {file, title: board.title.trim(), w: board.width, h: board.height}
        : kept.get(file);
      return spec ? [spec] : [];
    }),
  );
  // Last, so a canvas that is open never lists a page that isn't written yet.
  await writeFile(
    canvas,
    `${JSON.stringify(
      {
        title: design.name.trim(),
        boards: Object.fromEntries(
          boards.map(({file, ...place}) => [file, place]),
        ),
      },
      null,
      2,
    )}\n`,
  );
  return {
    file: await realpath(canvas),
    boards: boards.map(({file, title}) => ({
      file,
      title,
      path: join(folder, file),
    })),
  };
}

async function savedBoards(canvas: string): Promise<Map<string, BoardSpec>> {
  const text = await readFile(canvas, 'utf8').catch(() => undefined);
  const parsed = text === undefined ? undefined : parseCanvas(text);
  return new Map(
    parsed && !('problem' in parsed)
      ? parsed.boards.map(board => [board.file, board])
      : [],
  );
}

type Unplaced = Omit<BoardSpec, 'x' | 'y'>;

/** Lays boards out in the fewest rows that show them about as large as the panel can. */
function placed(boards: Unplaced[]): BoardSpec[] {
  // Rows as wide as the first board, the first two, and so on to a single row.
  let width = -GAP;
  const layouts = boards.map(board => {
    width += GAP + board.w;
    const laid = inRows(boards, width);
    const right = Math.max(...laid.map(({x, w}) => x + w));
    const bottom = Math.max(...laid.map(({y, h}) => y + h));
    return {laid, shrink: Math.max(right / PANEL.w, bottom / PANEL.h)};
  });
  const least = Math.min(...layouts.map(({shrink}) => shrink));
  return (
    layouts.findLast(({shrink}) => shrink <= least * WORTH_A_ROW)?.laid ?? []
  );
}

/** Boards side by side in rows up to `width` wide. A board wider than that has a row of its own. */
function inRows(boards: Unplaced[], width: number): BoardSpec[] {
  let x = 0;
  let y = 0;
  let tallest = 0;
  return boards.map(({file, title, w, h}) => {
    if (x > 0 && x + w > width) {
      x = 0;
      y += tallest + ROW_GAP;
      tallest = 0;
    }
    const board = {file, title, x, y, w, h};
    x += w + GAP;
    tallest = Math.max(tallest, h);
    return board;
  });
}

/** A name as a file can have it on every system, in any language: "Notification settings" is "notification-settings". */
function fileStem(name: string): string {
  const words = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-');
  const stem = [...words]
    .slice(0, MAX_STEM)
    .join('')
    .replace(/^-+|-+$/g, '');
  if (!stem) {
    throw new Error(
      `"${name}" has no letters or digits. Use a name in plain words.`,
    );
  }
  // Windows keeps these names for devices, whatever comes after the dot.
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/.test(stem) ? `${stem}-` : stem;
}

/** A board's page, with the shared styles ahead of its own so its own win. */
function pageOf({title, html}: DesignBoard): string {
  const link = `<link rel="stylesheet" href="${STYLES}">`;
  if (!/^\s*(?:<!doctype|<html[\s>])/i.test(html)) {
    return [
      '<!doctype html>',
      '<html>',
      '<head>',
      '<meta charset="utf-8">',
      `<title>${escapeHtml(title.trim())}</title>`,
      '<style>body { margin: 0 }</style>',
      link,
      '</head>',
      '<body>',
      html,
      '</body>',
      '</html>',
      '',
    ].join('\n');
  }
  const start =
    /<head(?:\s[^>]*)?>/i.exec(html) ??
    /<html(?:\s[^>]*)?>/i.exec(html) ??
    /<!doctype[^>]*>/i.exec(html);
  const at = start ? start.index + start[0].length : 0;
  return `${html.slice(0, at)}\n${link}\n${html.slice(at)}`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
