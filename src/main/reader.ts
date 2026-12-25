import {randomUUID} from 'node:crypto';
import {type FSWatcher, watch} from 'node:fs';
import {open, readFile, realpath, stat} from 'node:fs/promises';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import {
  CANVAS_FILE,
  type CanvasLayout,
  type ReaderFile,
  type ReaderKind,
  SLIDES_FILE,
  type SlidesEngine,
} from '../shared/protocol.ts';
import {t} from '../shared/i18n.ts';
import {parseCanvas} from './canvas.ts';
import {
  createDefaultSlidesConverter,
  readSlidesSnapshot,
  type SlidesConverter,
} from './slides.ts';

/** The scheme the Preview panel's frames load files from, one token per open file. */
export const READER_SCHEME = 'trivium-file';

/** Text past this is left out, with a note: a huge log would stall the panel. */
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
/** Enough of the start of a file to tell text from binary. */
const SNIFF_BYTES = 8192;
/** Saving a file often writes it several times in a row; the panel reloads once. */
const WATCH_MS = 150;
/** Presentations are multi-part ZIP packages; give writers slightly longer to finish flushing. */
const SLIDES_WATCH_MS = 350;
const SLIDES_PREFIX = '/_slides/';

const KINDS: [RegExp, ReaderKind][] = [
  [CANVAS_FILE, 'canvas'],
  [/\.(html?|xhtml)$/i, 'html'],
  [/\.(md|markdown|mdx)$/i, 'markdown'],
  // An SVG shows through <img>, where its scripts never run.
  [/\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i, 'image'],
  [/\.pdf$/i, 'pdf'],
  [SLIDES_FILE, 'slides'],
  [/\.(csv|tsv)$/i, 'table'],
];

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

/** How the panel shows a file: by its extension, else text unless its first bytes look binary. */
export function readerKind(name: string, head: Uint8Array): ReaderKind {
  const known = KINDS.find(([pattern]) => pattern.test(name));
  if (known) {
    return known[1];
  }
  return looksBinary(head) ? 'binary' : 'text';
}

/** A NUL byte, or bytes that are not UTF-8, mean the file is not text. */
export function looksBinary(head: Uint8Array): boolean {
  if (head.includes(0)) {
    return true;
  }
  try {
    // The sniffed bytes may end partway through a character.
    new TextDecoder('utf-8', {fatal: true}).decode(
      head.subarray(0, trimPartial(head)),
    );
    return false;
  } catch {
    return true;
  }
}

/** The length of the bytes without a multi-byte character cut off at the end. */
function trimPartial(bytes: Uint8Array): number {
  let end = bytes.length;
  for (let back = 1; back <= 3 && back <= bytes.length; back++) {
    const byte = bytes[bytes.length - back];
    if ((byte & 0xc0) === 0x80) {
      continue;
    }
    const width = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
    if (width > back) {
      end = bytes.length - back;
    }
    break;
  }
  return end;
}

export function contentType(name: string): string {
  return TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * What a previewed page may load: files beside it, never the network. Scripts run unless the user turns them
 * off for that page, and even then they cannot fetch or post anything.
 */
export function readerCsp(scripts: boolean): string {
  const self = `${READER_SCHEME}:`;
  return [
    `default-src ${self} data: blob:`,
    `script-src ${scripts ? `${self} 'unsafe-inline'` : "'none'"}`,
    `style-src ${self} data: 'unsafe-inline'`,
    `img-src ${self} data: blob:`,
    `font-src ${self} data:`,
    `media-src ${self} data: blob:`,
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

/** Chromium's PDF viewer, a built-in extension with a fixed id. */
const PDF_VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/';

/** Whether a frame is Chromium's PDF viewer, by its address. */
export function isPdfViewer(url: string): boolean {
  return url.startsWith(PDF_VIEWER);
}

/**
 * Whether a frame's navigation is the PDF viewer loading its document, which it does in a frame of its own. A
 * previewed page is never inside the viewer, so it can't go there itself.
 */
export function isPdfViewerLoad(
  url: string,
  parentUrl: string | undefined,
): boolean {
  return isPdfViewer(url) && Boolean(parentUrl && isPdfViewer(parentUrl));
}

/** Whether `target` is `root` or inside it. Both must already be resolved; Windows paths compare without case. */
export function isInside(root: string, target: string): boolean {
  const fold = (path: string) =>
    process.platform === 'win32' ? path.toLowerCase() : path;
  const rel = relative(fold(root), fold(target));
  return (
    rel === '' ||
    (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))
  );
}

/** The file a request asks for, if it is inside the root after following links. */
export async function resolveRequest(
  root: string,
  pathname: string,
): Promise<string | undefined> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  // A NUL or a backslash has no business in a URL path, and would be read differently on disk.
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return undefined;
  }
  const target = resolve(
    root,
    `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`,
  );
  if (!isInside(root, target)) {
    return undefined;
  }
  try {
    const real = await realpath(target);
    return isInside(root, real) ? real : undefined;
  } catch {
    return undefined;
  }
}

interface SlidesState {
  /** The .pptx as last read, for the panel's own viewer to draw. */
  deck?: Uint8Array;
  /** What a local engine converted it to, shown in place of the viewer. */
  pdf?: Uint8Array;
  engine?: SlidesEngine;
  updating: boolean;
  problem?: string;
  sig?: string;
  dirty: boolean;
  rev: number;
  generation: number;
  abort?: AbortController;
}

interface Entry {
  id: string;
  file: string;
  /** The folder this file's page may load from: its project, or its own folder. */
  root: string;
  /** How the panel names it: relative to the project when inside it. */
  rel: string;
  scripts: boolean;
  watcher?: FSWatcher;
  timer?: ReturnType<typeof setTimeout>;
  slides?: SlidesState;
}

export interface ReaderStoreOptions {
  slidesConverter?: SlidesConverter;
  /** The built slides-frame.js, which draws a .pptx in the panel's frame. */
  slidesViewer?: string;
}

/** The page a .pptx is drawn in. The viewer fills `#deck` with one element per slide, each with its `data-number`. */
const SLIDES_PAGE = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  /* Room for the scrollbar at all times: slides sized with and without it could make it come and go forever. */
  html { height: 100%; overflow: hidden; }
  body {
    box-sizing: border-box;
    height: 100%;
    margin: 0;
    padding: 12px 16px;
    overflow-y: auto;
    scrollbar-gutter: stable;
    background: #eef0f4;
  }
  /* No padding here: the viewer sizes slides to this element, padding included. */
  #deck { max-width: 960px; margin: 0 auto; }
  /* Returning to a slide shows all of it, so the viewer still counts it as the one on screen. */
  [data-number] { scroll-margin-top: 12px; }
  [data-number]::before {
    content: attr(data-number);
    display: block;
    padding-bottom: 6px;
    text-align: right;
    font: 11px system-ui, sans-serif;
    color: #64748b;
  }
</style>
</head>
<body>
<div id="deck"></div>
<script src="deck.js"></script>
<script src="viewer.js"></script>
</body>
</html>`;

/** The slides page runs Trivium's viewer and nothing else, and loads nothing the presentation points to. */
function slidesCsp(id: string): string {
  return [
    "default-src 'none'",
    `script-src ${READER_SCHEME}://${id}${SLIDES_PREFIX}`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'font-src data: blob:',
    'media-src data: blob:',
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

/**
 * Files open in the Preview panel. Each has a random token that its URLs carry, so a page can only ever load
 * from the folder it was opened with, and closing it stops its URLs from working.
 */
export class ReaderStore {
  private entries = new Map<string, Entry>();
  private onChange: (id: string) => void;
  private slidesConverter: SlidesConverter;
  private slidesViewer?: string;

  /** `onChange` hears of a file that changed on disk, by its id. */
  constructor(
    onChange: (id: string) => void,
    options: ReaderStoreOptions = {},
  ) {
    this.onChange = onChange;
    this.slidesConverter =
      options.slidesConverter ?? createDefaultSlidesConverter();
    this.slidesViewer = options.slidesViewer;
  }

  /**
   * Opens a file the caller has already allowed, serving pages from `root`. Its scripts run: a mockup or report
   * often draws itself with them, and the sandbox and the policy above keep them from Trivium and the network.
   */
  async open(file: string, root: string, rel: string): Promise<ReaderFile> {
    return this.describe(
      this.add({id: newId(), file, root, rel, scripts: true}),
    );
  }

  async reload(id: string): Promise<ReaderFile> {
    return this.describe(this.require(id));
  }

  /** Reissues the file under a new token, so the frame loads again with the new rules. */
  async setScripts(id: string, scripts: boolean): Promise<ReaderFile> {
    const entry = this.require(id);
    this.close(id);
    return this.describe(
      this.add({
        id: newId(),
        file: entry.file,
        root: entry.root,
        rel: entry.rel,
        scripts,
      }),
    );
  }

  close(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) {
      return;
    }
    clearTimeout(entry.timer);
    entry.watcher?.close();
    entry.slides?.abort?.abort();
    this.entries.delete(id);
  }

  dispose(): void {
    for (const id of [...this.entries.keys()]) {
      this.close(id);
    }
  }

  /** Serves a trivium-file request: only files inside the token's root, never a listing. */
  async respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const entry = this.entries.get(url.host);
    if (!entry) {
      return new Response('Not found', {status: 404});
    }
    if (entry.slides && url.pathname.startsWith(SLIDES_PREFIX)) {
      return this.respondSlides(
        entry.id,
        entry.slides,
        url.pathname.slice(SLIDES_PREFIX.length),
      );
    }
    const file = await resolveRequest(entry.root, url.pathname);
    if (!file) {
      return new Response('Not found', {status: 404});
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) {
        return new Response('Not found', {status: 404});
      }
      return new Response(await readFile(file), {
        headers: {
          'Content-Type': contentType(file),
          'Content-Security-Policy': readerCsp(entry.scripts),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not found', {status: 404});
    }
  }

  /**
   * The open file whose frame is at `url`, and how the panel names the file showing there: a link in a page may have
   * led to another. `slides` is set where the panel's own viewer draws a presentation.
   */
  async fileAt(
    url: string,
  ): Promise<{id: string; rel: string; slides: boolean} | undefined> {
    const {host: id, pathname} = new URL(url);
    const entry = this.entries.get(id);
    if (!entry) {
      return undefined;
    }
    if (entry.slides) {
      return {id, rel: entry.rel, slides: !entry.slides.pdf};
    }
    const file = await resolveRequest(entry.root, pathname);
    if (!file) {
      return undefined;
    }
    const rel = isAbsolute(entry.rel)
      ? file
      : relative(entry.root, file).split(sep).join('/');
    return {id, rel, slides: false};
  }

  /** Serves the slides page and what it loads, or the PDF an engine made. */
  private async respondSlides(
    id: string,
    {deck, pdf}: SlidesState,
    name: string,
  ): Promise<Response> {
    const send = (
      body: string | Uint8Array<ArrayBuffer>,
      type: string,
      csp = slidesCsp(id),
    ) =>
      new Response(body, {
        headers: {
          'Content-Type': type,
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    if (pdf && name === 'preview.pdf') {
      return send(new Uint8Array(pdf), 'application/pdf', readerCsp(false));
    }
    if (deck && name === 'index.html') {
      return send(SLIDES_PAGE, 'text/html; charset=utf-8');
    }
    if (deck && name === 'deck.js') {
      // As a script, since the page's policy lets it fetch nothing.
      const data = Buffer.from(deck.buffer, deck.byteOffset, deck.byteLength);
      return send(`var DECK = '${data.toString('base64')}';`, TYPES['.js']);
    }
    if (deck && name === 'viewer.js' && this.slidesViewer) {
      return send(await readFile(this.slidesViewer), TYPES['.js']);
    }
    return new Response('Not found', {status: 404});
  }

  private add(entry: Entry): Entry {
    this.entries.set(entry.id, entry);
    // Watch the folder, not the file: editors and the agent often save by replacing it. A canvas hears of any
    // file there, since its boards sit beside it.
    try {
      const name = CANVAS_FILE.test(entry.file)
        ? undefined
        : basename(entry.file);
      const delayMs = SLIDES_FILE.test(entry.file) ? SLIDES_WATCH_MS : WATCH_MS;
      entry.watcher = watch(dirname(entry.file), (_event, changed) => {
        if (name && changed) {
          const changedName = changed.toString();
          const same =
            process.platform === 'win32'
              ? changedName.toLowerCase() === name.toLowerCase()
              : changedName === name;
          if (!same) {
            return;
          }
        }
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          if (!this.entries.has(entry.id)) {
            return;
          }
          if (entry.slides) {
            entry.slides.dirty = true;
          }
          this.onChange(entry.id);
        }, delayMs);
      });
      entry.watcher.on('error', () => entry.watcher?.close());
    } catch {
      // Without a watcher, the panel still reloads when asked.
    }
    return entry;
  }

  private require(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(t('That file is no longer open.'));
    }
    return entry;
  }

  private async describe(entry: Entry): Promise<ReaderFile> {
    const info = await stat(entry.file).catch(() => undefined);
    if (!info?.isFile()) {
      throw new Error(t('{file} is gone.', {file: entry.rel}));
    }
    const base: ReaderFile = {
      id: entry.id,
      path: entry.file,
      rel: entry.rel,
      name: basename(entry.file),
      kind: 'binary',
      size: info.size,
      mtime: info.mtimeMs,
      scripts: entry.scripts,
    };
    if (SLIDES_FILE.test(entry.file)) {
      base.kind = 'slides';
      return this.describeSlides(entry, base, info);
    }
    const head = await readHead(entry.file, Math.min(info.size, SNIFF_BYTES));
    const kind = readerKind(entry.file, head);
    base.kind = kind;
    if (kind === 'html' || kind === 'image' || kind === 'pdf') {
      base.url = address(entry, entry.file, info.mtimeMs);
    }
    // A page's text is its source view.
    if (kind === 'binary' || kind === 'image' || kind === 'pdf') {
      return base;
    }
    const {text, truncated} = await readText(entry.file, info.size);
    if (kind === 'canvas') {
      return {...base, text, truncated, ...(await layout(entry, text))};
    }
    return {...base, text, truncated};
  }

  private async describeSlides(
    entry: Entry,
    base: ReaderFile,
    info: {size: number; mtimeMs: number},
  ): Promise<ReaderFile> {
    const state: SlidesState = (entry.slides ??= {
      updating: false,
      dirty: true,
      rev: 0,
      generation: 0,
    });
    const sig = `${info.mtimeMs}:${info.size}`;
    if (!state.dirty && state.sig === sig) {
      return buildSlidesFile(entry, base, state);
    }

    const ext: '.pptx' | '.ppt' =
      extname(entry.file).toLowerCase() === '.ppt' ? '.ppt' : '.pptx';
    let snapshot: Uint8Array;
    try {
      snapshot = await readSlidesSnapshot(entry.file, ext === '.pptx');
    } catch {
      if (state.rev > 0) {
        return buildSlidesFile(entry, base, state);
      }
      state.dirty = false;
      state.sig = sig;
      state.updating = false;
      state.problem = t(
        'Could not read this presentation right now. Try reloading once editing finishes.',
      );
      return buildSlidesFile(entry, base, state);
    }

    state.dirty = false;
    state.sig = sig;

    const engine = await this.slidesConverter.detect();
    // With an engine, the last PDF stays up until the new one is ready.
    const hadPdf = Boolean(state.pdf);
    if (ext === '.pptx' && !hadPdf) {
      showDeck(state, snapshot);
    }
    if (engine) {
      state.problem = undefined;
      this.startSlidesConversion(entry, state, snapshot, ext, engine, hadPdf);
    } else if (ext === '.ppt') {
      state.problem = t(
        "This file uses PowerPoint's pre-2007 format (.ppt), which Trivium can't show. Open it in another app, or save it as .pptx to preview it here.",
      );
    }
    return buildSlidesFile(entry, base, state);
  }

  private startSlidesConversion(
    entry: Entry,
    state: SlidesState,
    snapshot: Uint8Array,
    ext: '.pptx' | '.ppt',
    engine: SlidesEngine,
    hadPdf: boolean,
  ): void {
    state.abort?.abort();
    const controller = new AbortController();
    state.abort = controller;
    state.generation++;
    const generation = state.generation;
    state.updating = true;
    state.engine = engine;

    void this.slidesConverter.convert(snapshot, ext, controller.signal).then(
      result => {
        if (
          controller.signal.aborted ||
          state.generation !== generation ||
          !this.entries.has(entry.id)
        ) {
          return;
        }
        state.pdf = result.pdf;
        state.deck = undefined;
        state.engine = result.engine;
        state.updating = false;
        state.problem = undefined;
        state.rev++;
        this.onChange(entry.id);
      },
      () => {
        if (
          controller.signal.aborted ||
          state.generation !== generation ||
          !this.entries.has(entry.id)
        ) {
          return;
        }
        state.updating = false;
        if (ext === '.pptx') {
          if (hadPdf) {
            showDeck(state, snapshot);
          }
        } else if (!state.pdf) {
          state.problem = t('Could not convert this .ppt file for preview.');
        }
        this.onChange(entry.id);
      },
    );
  }
}

/** Has the panel's own viewer draw the presentation. */
function showDeck(state: SlidesState, deck: Uint8Array): void {
  state.deck = deck;
  state.pdf = undefined;
  state.problem = undefined;
  state.rev++;
}

function buildSlidesFile(
  entry: Entry,
  base: ReaderFile,
  state: SlidesState,
): ReaderFile {
  const page = state.pdf ? 'preview.pdf' : state.deck && 'index.html';
  return {
    ...base,
    url:
      page &&
      `${READER_SCHEME}://${entry.id}${SLIDES_PREFIX}${page}?v=${state.rev}`,
    slides: {
      renderer: state.pdf ? 'pdf' : 'builtin',
      engine: state.engine,
      updating: state.updating,
      problem: state.problem,
    },
  };
}

/** Where a frame loads a file of this entry's root. The modified time keeps it from showing an old copy. */
function address(entry: Entry, file: string, mtime: number): string {
  const path = relative(entry.root, file)
    .split(sep)
    .map(encodeURIComponent)
    .join('/');
  return `${READER_SCHEME}://${entry.id}/${path}?v=${Math.round(mtime)}`;
}

/** A canvas's boards, each found beside it, or why its file can't be drawn. */
async function layout(
  entry: Entry,
  text: string,
): Promise<{canvas: CanvasLayout} | {problem: string}> {
  const parsed = parseCanvas(text);
  if ('problem' in parsed) {
    return parsed;
  }
  const folder = dirname(entry.file);
  const boards = await Promise.all(
    parsed.boards.map(async board => {
      const path = join(folder, ...board.file.split('/'));
      const info = await stat(path).catch(() => undefined);
      return {
        ...board,
        path,
        url: address(entry, path, info?.mtimeMs ?? 0),
        missing: !info?.isFile(),
      };
    }),
  );
  return {canvas: {...parsed, boards}};
}

/** Lower-case hex: a standard scheme's host is case-insensitive. */
function newId(): string {
  return randomUUID().replaceAll('-', '');
}

async function readHead(file: string, length: number): Promise<Uint8Array> {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const {bytesRead} = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** The file's text, cut at the last whole line before the limit. */
async function readText(
  file: string,
  size: number,
): Promise<{text: string; truncated: boolean}> {
  if (size <= MAX_TEXT_BYTES) {
    return {text: await readFile(file, 'utf8'), truncated: false};
  }
  const head = await readHead(file, MAX_TEXT_BYTES);
  const text = new TextDecoder().decode(head.subarray(0, trimPartial(head)));
  const cut = text.lastIndexOf('\n');
  return {text: cut > 0 ? text.slice(0, cut) : text, truncated: true};
}
