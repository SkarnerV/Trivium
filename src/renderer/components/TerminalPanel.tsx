import {useEffect, useRef, useState} from 'react';
import type {FitAddon} from '@xterm/addon-fit';
import type {WebglAddon} from '@xterm/addon-webgl';
import type {Terminal} from '@xterm/xterm';
import type {
  SessionView,
  TerminalEvent,
  TerminalSnapshot,
} from '../../shared/protocol.ts';
import {IS_MAC} from '../platform.ts';
import {CopyIcon, PenIcon, ReloadIcon} from '../icons.tsx';
import {terminalAppKey} from '../panels.ts';
import {
  getState,
  setState,
  subscribe,
  terminalHooks,
  trivium,
} from '../store.ts';
import type {ColorScheme, Palette} from '../theme.ts';
import {t} from '../i18n.tsx';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';

/**
 * A session's terminal as the window holds it: xterm drawn into an element of its own, which moves into the panel
 * each time the Terminal tab shows, so switching tabs or sessions keeps its scroll, selection and full-screen
 * programs as they were. Output keeps arriving while it is off screen.
 */
interface Held {
  term: Terminal;
  fit: FitAddon;
  /** The WebGL renderer's class, loaded with xterm; see `drawWithWebgl`. */
  Webgl: typeof WebglAddon;
  element: HTMLDivElement;
  /** The shell's id once it has started; output for another id is from one that has since been replaced. */
  id?: string;
  /** Characters drawn so far, to tell output already drawn from what is new. */
  end: number;
  shell?: string;
  exit?: number;
  /** Called when the shell's state changes, by the panel showing it. */
  notify?: () => void;
  /** Starts a program of its own, in place of a shell. */
  run?: RunProgram;
  /** Output that came before the shell's latest output was drawn, to draw after it. */
  early: Extract<TerminalEvent, {type: 'data'}>[];
  starting?: Promise<void>;
  /** Stops measuring again when fonts load, once the terminal is gone. */
  stopFonts?: () => void;
}

type RunProgram = (cols: number, rows: number) => Promise<TerminalSnapshot>;

const held = new Map<string, Held>();
let listening = false;

/** The line that says what ran has ended, and how to go on. */
function endLine({run}: Held, code: number): string {
  const text = run
    ? t('Exited with code {code}. Press Enter to try again, or Esc to close.', {
        code: String(code),
      })
    : t('Process exited with code {code}. Press Enter to start a new shell.', {
        code: String(code),
      });
  return `\r\n\x1b[2m${text}\x1b[0m\r\n`;
}

function listen(): void {
  if (listening) {
    return;
  }
  listening = true;
  trivium.onTerminal(event => {
    const entry = held.get(event.session);
    if (!entry) {
      return;
    }
    if (event.type === 'exit') {
      if (event.id !== entry.id) {
        return;
      }
      entry.exit = event.code;
      entry.term.write(endLine(entry, event.code));
      entry.notify?.();
      return;
    }
    if (!entry.id) {
      entry.early.push(event);
    } else if (event.id === entry.id) {
      draw(entry, event);
    }
  });
}

/** Draws output past what is drawn already; a message can start before that, when the latest output included part of it. */
function draw(
  entry: Held,
  event: Extract<TerminalEvent, {type: 'data'}>,
): void {
  const end = event.at + event.data.length;
  if (end <= entry.end) {
    return;
  }
  entry.term.write(event.data.slice(Math.max(0, entry.end - event.at)));
  entry.end = end;
}

/**
 * The terminal's colors, from the theme: the card's ink on its surface, the Code accent for the cursor and its
 * light fill for selections, and ANSI colors from the diff and syntax colors, so each reads on the scheme's background.
 */
function theme({scheme, palette}: {scheme: ColorScheme; palette: Palette}) {
  const {themes, global: g} = palette;
  const code = themes.code;
  const dark = scheme === 'dark';
  return {
    background: g.surface,
    foreground: g.ink,
    cursor: code.accent,
    cursorAccent: g.surface,
    selectionBackground: code.soft,
    selectionInactiveBackground: code.soft,
    black: dark ? code.border : g.ink,
    red: g.del,
    green: g.add,
    yellow: g.warn,
    blue: code.accent,
    magenta: g.syntaxKeyword,
    cyan: g.syntaxConstant,
    white: dark ? g.ink2 : code.border,
    brightBlack: g.ink4,
    brightRed: g.del,
    brightGreen: dark ? g.syntaxTag : g.add,
    brightYellow: dark ? g.syntaxTitle : g.warn,
    brightBlue: dark ? code.accentText : code.dot,
    brightMagenta: g.syntaxKeyword,
    brightCyan: dark ? g.syntaxString : g.syntaxConstant,
    brightWhite: dark ? g.ink : code.line,
  };
}

// Open terminals take the new colors when the theme changes or the app turns light or dark.
let shownPalette = getState().palette;
subscribe(() => {
  const state = getState();
  if (state.palette !== shownPalette) {
    shownPalette = state.palette;
    for (const entry of held.values()) {
      entry.term.options.theme = theme(state);
    }
  }
});

/** The app's monospace font, then ones Windows and macOS always have, so the fallback is a real fixed-width font. */
const FONT = `"Geist Mono", "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace`;
const FONT_SIZE = 12.5;

/**
 * xterm measures a character once and lays every cell out by it, so a font that arrives later draws wider than the
 * cells and the last columns are cut off. Each terminal measures again whenever a font finishes loading.
 */
function remeasureOnFontLoad(entry: Held): () => void {
  const remeasure = () => {
    // Setting the same family again is ignored; another one first makes xterm measure.
    entry.term.options.fontFamily = 'monospace';
    entry.term.options.fontFamily = FONT;
    try {
      entry.fit.fit();
    } catch {
      // Not on screen.
    }
  };
  document.fonts.addEventListener('loadingdone', remeasure);
  return () => document.fonts.removeEventListener('loadingdone', remeasure);
}

async function create(session: string): Promise<Held> {
  const [{Terminal}, {FitAddon}, {WebglAddon}] = await Promise.all([
    import('@xterm/xterm'),
    import('@xterm/addon-fit'),
    import('@xterm/addon-webgl'),
    // Measured once the font is here; one that can't load leaves the fallback, which is measured as it is.
    document.fonts.load(`${FONT_SIZE}px "Geist Mono"`).catch(() => []),
  ]);
  const existing = held.get(session);
  if (existing) {
    return existing;
  }
  const term = new Terminal({
    allowProposedApi: false,
    cursorBlink: true,
    fontFamily: FONT,
    fontSize: FONT_SIZE,
    lineHeight: 1.25,
    scrollback: 5000,
    theme: theme(getState()),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const element = document.createElement('div');
  element.className = 'terminal-host';
  const entry: Held = {
    term,
    fit,
    Webgl: WebglAddon,
    element,
    end: 0,
    early: [],
  };
  held.set(session, entry);
  entry.stopFonts = remeasureOnFontLoad(entry);
  term.attachCustomKeyEventHandler(event => {
    if (event.type !== 'keydown') {
      return true;
    }
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    // Ctrl+C copies while something is selected and interrupts otherwise; Ctrl+V pastes, as in Windows Terminal.
    if (
      mod &&
      !event.altKey &&
      event.key.toLowerCase() === 'c' &&
      (IS_MAC || term.hasSelection())
    ) {
      if (term.hasSelection()) {
        void trivium.copyText(term.getSelection());
        term.clearSelection();
      }
      return false;
    }
    // The browser pastes on its own; xterm would also send Ctrl+V to the shell.
    if (mod && !event.altKey && event.key.toLowerCase() === 'v') {
      return false;
    }
    if (terminalAppKey(event, IS_MAC)) {
      return false;
    }
    // Once its program has ended, Escape closes the dialog that ran it.
    if (entry.run && entry.exit !== undefined && event.key === 'Escape') {
      return false;
    }
    // The shell has the key: the app's shortcuts on the window must not take it as well.
    event.stopPropagation();
    return true;
  });
  term.onData(data => {
    if (entry.exit !== undefined) {
      if (data === '\r') {
        void start(session, entry.element.dataset.cwd ?? '', true);
      }
      return;
    }
    void trivium.terminalWrite(session, data);
  });
  term.onResize(({cols, rows}) => {
    if (entry.id && entry.exit === undefined) {
      void trivium.terminalResize(session, cols, rows);
    }
  });
  return entry;
}

/**
 * Draws the terminal with WebGL, which puts every cell on whole device pixels. xterm's own DOM renderer rounds the
 * cell width at display scales such as 125% and cuts off the end of a full line. Without WebGL, or once its context is
 * lost, the DOM renderer draws instead.
 */
function drawWithWebgl(entry: Held): void {
  try {
    const webgl = new entry.Webgl();
    webgl.onContextLoss(() => webgl.dispose());
    entry.term.loadAddon(webgl);
  } catch {
    // No WebGL here; the DOM renderer stays.
  }
}

/** Starts the session's shell, or finds the one running, and draws its latest output. */
function start(session: string, cwd: string, restart = false): Promise<void> {
  const entry = held.get(session)!;
  if (entry.starting) {
    return entry.starting;
  }
  entry.starting = (async () => {
    try {
      if (restart) {
        entry.id = undefined;
        entry.exit = undefined;
        entry.term.reset();
      }
      const {cols, rows} = entry.term;
      const shot = entry.run
        ? await entry.run(cols, rows)
        : await trivium.terminalOpen(session, cwd, cols, rows, restart);
      entry.id = shot.id;
      entry.shell = shot.shell;
      entry.exit = shot.exit;
      entry.element.dataset.cwd = shot.cwd;
      if (entry.end === 0 || restart) {
        entry.term.write(shot.text);
        entry.end = shot.end;
      }
      for (const event of entry.early.splice(0)) {
        if (event.id === shot.id) {
          draw(entry, event);
        }
      }
      if (shot.exit !== undefined) {
        entry.term.write(endLine(entry, shot.exit));
      }
    } catch (error) {
      entry.term.write(
        `\x1b[31m${error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error)}\x1b[0m\r\n`,
      );
    } finally {
      entry.starting = undefined;
      entry.notify?.();
    }
  })();
  return entry.starting;
}

/** Ends a session's terminal and forgets it, as closing its tab does. */
export function closeTerminal(session: string): void {
  const entry = held.get(session);
  held.delete(session);
  entry?.stopFonts?.();
  entry?.term.dispose();
  entry?.element.remove();
  void trivium.terminalKill(session).catch(() => {});
}

terminalHooks.close = closeTerminal;

/** Starts a new shell in place of the session's one, ending what runs in it. */
export function restartTerminal(session: string, cwd: string): void {
  const entry = held.get(session);
  if (!entry) {
    return;
  }
  void trivium
    .terminalKill(session)
    .catch(() => {})
    .then(() => start(session, cwd, true))
    .then(() => entry.term.focus());
}

/** Moves the keyboard into the session's terminal, when it shows. */
export function focusTerminal(session: string): void {
  held.get(session)?.term.focus();
}

/** Shows the terminal of this name in the element that gets the ref, and starts what it runs when nothing does. */
function useTerminal(session: string, cwd: string, run?: RunProgram) {
  const host = useRef<HTMLDivElement>(null);
  const [, rerender] = useState(0);

  useEffect(() => {
    listen();
    let gone = false;
    let observer: ResizeObserver | undefined;
    let entry: Held | undefined;
    void create(session).then(made => {
      if (gone || !host.current) {
        return;
      }
      entry = made;
      entry.run = run;
      entry.notify = () => rerender(n => n + 1);
      host.current.appendChild(entry.element);
      // xterm measures its font when it opens, so it opens once it is in the page.
      if (!entry.term.element) {
        entry.term.open(entry.element);
        drawWithWebgl(entry);
      }
      const fit = () => {
        if (!host.current?.offsetWidth || !host.current.offsetHeight) {
          return;
        }
        try {
          entry!.fit.fit();
        } catch {
          // Not laid out yet.
        }
      };
      fit();
      observer = new ResizeObserver(fit);
      observer.observe(host.current);
      if (!entry.id && !entry.starting) {
        void start(session, cwd);
      }
      entry.term.focus();
      rerender(n => n + 1);
    });
    return () => {
      gone = true;
      observer?.disconnect();
      if (entry) {
        entry.notify = undefined;
        entry.element.remove();
      }
    };
  }, [session, cwd, run]);
  return host;
}

/** One program in a terminal, such as an agent's sign-in, which ends with it when it goes off screen. */
export function ProgramTerminal({
  name,
  run,
  onDone,
}: {
  /** What its output and its end come under. */
  name: string;
  run: RunProgram;
  /** The program ended without an error. */
  onDone: () => void;
}) {
  const host = useTerminal(name, '', run);
  useEffect(
    () =>
      trivium.onTerminal(event => {
        if (event.type === 'exit' && event.session === name && !event.code) {
          onDone();
        }
      }),
    [name, onDone],
  );
  useEffect(() => () => closeTerminal(name), [name]);
  return (
    <div className="terminal">
      <div ref={host} className="terminal-frame" />
    </div>
  );
}

/** Code's Terminal tab: a shell in the session's project folder, for commands of the user's own. */
export function TerminalBody({view}: {view: SessionView}) {
  const [menu, setMenu] = useState<{x: number; y: number; selection: string}>();
  const session = view.path;
  const cwd = view.cwd;
  const host = useTerminal(session, cwd);

  const entry = held.get(session);
  const addToMessage = (text: string) =>
    setState(s => ({
      drafts: {
        ...s.drafts,
        [session]: {
          text: '```\n' + text.replace(/\s+$/, '') + '\n```\n',
          attachments: [],
          place: 'after',
        },
      },
    }));
  const entries = (selection: string): MenuEntry[] => [
    {
      label: t('Copy'),
      icon: <CopyIcon size={14} />,
      disabled: !selection,
      onSelect: () => void trivium.copyText(selection),
    },
    {
      label: t('Add to message'),
      icon: <PenIcon size={14} />,
      disabled: !selection,
      onSelect: () => addToMessage(selection),
    },
    'separator',
    {label: t('Clear'), onSelect: () => entry?.term.clear()},
    {
      label: t('Restart terminal'),
      icon: <ReloadIcon size={14} />,
      onSelect: () => restartTerminal(session, cwd),
    },
  ];

  return (
    <div
      className="terminal"
      onContextMenu={event => {
        event.preventDefault();
        setMenu({
          x: event.clientX,
          y: event.clientY,
          selection: entry?.term.getSelection() ?? '',
        });
      }}
    >
      <div ref={host} className="terminal-frame" />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={t('Terminal')}
          entries={entries(menu.selection)}
          onClose={() => setMenu(undefined)}
        />
      )}
    </div>
  );
}
