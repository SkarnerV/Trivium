import {
  accessSync,
  chmodSync,
  constants as fsConstants,
  existsSync,
  statSync,
} from 'node:fs';
import {createRequire} from 'node:module';
import {delimiter, dirname, join, win32} from 'node:path';
import type {IPty, IPtyForkOptions} from 'node-pty';
import type {TerminalEvent, TerminalSnapshot} from '../shared/protocol.ts';

/** How much of a terminal's output it keeps to draw again in a window that opens it later, in characters. */
export const TERMINAL_KEEP = 256 * 1024;

/** How long output gathers before it goes to the window, so a command that prints fast sends a few large messages. */
const FLUSH_MS = 8;

/** The shell a terminal runs, and how. */
export interface TerminalShell {
  file: string;
  args: string[];
  /** Its name, as the tab shows it. */
  name: string;
}

/** Looks for a program on PATH, as a shell would. */
export function onPath(
  name: string,
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean,
  path = {delimiter, join},
): string | undefined {
  const dirs = env.PATH ?? env.Path ?? '';
  for (const dir of dirs.split(path.delimiter)) {
    if (dir && exists(path.join(dir, name))) {
      return path.join(dir, name);
    }
  }
  return undefined;
}

/**
 * The shell a terminal opens: on Windows, PowerShell 7 when it is installed and Windows PowerShell otherwise; elsewhere
 * the user's login shell, as a login shell so it reads the profile that sets PATH, which an app opened from the Dock
 * or Finder doesn't have.
 */
export function terminalShell(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean = existsSync,
): TerminalShell {
  if (platform === 'win32') {
    const pwsh = onPath('pwsh.exe', env, exists, win32);
    if (pwsh) {
      return {file: pwsh, args: ['-NoLogo'], name: 'pwsh'};
    }
    const root = env.SystemRoot ?? env.windir ?? 'C:\\Windows';
    const powershell = win32.join(
      root,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    );
    return {
      file: exists(powershell) ? powershell : 'powershell.exe',
      args: ['-NoLogo'],
      name: 'powershell',
    };
  }
  const file = env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  return {file, args: ['-l'], name: file.slice(file.lastIndexOf('/') + 1)};
}

/** The environment a terminal's shell starts with: Trivium's own, told it runs in a color terminal. */
export function terminalEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    // Electron's own switches would make a node or electron the user runs behave as Trivium's helper does.
    if (
      value === undefined ||
      key === 'ELECTRON_RUN_AS_NODE' ||
      key === 'ELECTRON_NO_ATTACH_CONSOLE'
    ) {
      continue;
    }
    out[key] = value;
  }
  return {
    ...out,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'Trivium',
  };
}

/**
 * A terminal's latest output, for a window that opens it later. Positions count every character since the shell
 * started, so a window can tell which messages it already has from the text it was given.
 */
export class TerminalBuffer {
  private text = '';
  /** Characters written since the start, kept or not. */
  end = 0;
  private readonly keep: number;

  constructor(keep = TERMINAL_KEEP) {
    this.keep = keep;
  }

  append(data: string): void {
    this.text += data;
    this.end += data.length;
    if (this.text.length > this.keep * 1.25) {
      // Start at a line, so the window doesn't begin halfway through a color or cursor sequence.
      const cut = this.text.length - this.keep;
      const line = this.text.indexOf('\n', cut);
      this.text = this.text.slice(
        line >= 0 && line - cut < 4096 ? line + 1 : cut,
      );
    }
  }

  get kept(): string {
    return this.text;
  }
}

/** What starts a shell; node-pty's spawn, or a stand-in in tests. */
export type SpawnPty = (
  file: string,
  args: string[] | string,
  options: IPtyForkOptions,
) => IPty;

/** A program a terminal runs in place of a shell. */
export interface TerminalProgram extends Omit<TerminalShell, 'args'> {
  /** One string on Windows, when it is a command line written out already. */
  args: string[] | string;
  env: Record<string, string>;
}

interface Terminal {
  id: string;
  session: string;
  cwd: string;
  /** What runs in it, by name. */
  shell: string;
  pty: IPty;
  buffer: TerminalBuffer;
  exit?: number;
  /** Output waiting to go to the window, and where it starts. */
  pending: string;
  pendingAt: number;
  timer?: ReturnType<typeof setTimeout>;
}

const require = createRequire(import.meta.url);

/**
 * node-pty's macOS binaries start shells through a helper program that npm may unpack without permission to run.
 * VS Code and others hit the same; making it runnable once is enough.
 */
function ensureSpawnHelper(): void {
  if (process.platform !== 'darwin') {
    return;
  }
  try {
    const root = dirname(dirname(require.resolve('node-pty')));
    for (const dir of [
      join(root, 'build', 'Release'),
      join(root, 'prebuilds', `darwin-${process.arch}`),
    ]) {
      const helper = join(dir, 'spawn-helper');
      if (!existsSync(helper)) {
        continue;
      }
      try {
        accessSync(helper, fsConstants.X_OK);
      } catch {
        chmodSync(helper, 0o755);
      }
    }
  } catch {
    // Starting the shell reports what is wrong.
  }
}

function loadSpawn(): SpawnPty {
  ensureSpawnHelper();
  return (require('node-pty') as typeof import('node-pty')).spawn;
}

/**
 * The terminals in Code sessions' side panels: one shell per session, started in its project folder. A terminal runs
 * until its tab is closed, its session is deleted or Trivium quits; closing the panel or unloading the session leaves
 * it running, and a window opened later draws its latest output again.
 */
export class TerminalManager {
  private readonly terminals = new Map<string, Terminal>();
  private next = 0;
  private spawnPty?: SpawnPty;
  private readonly options: {
    send: (event: TerminalEvent) => void;
    spawn?: SpawnPty;
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
  };

  constructor(options: TerminalManager['options']) {
    this.options = options;
    this.spawnPty = options.spawn;
  }

  /** The session's terminal, started now when it has none or its shell has exited and `restart` is set. */
  open(
    session: string,
    cwd: string,
    cols: number,
    rows: number,
    restart = false,
  ): TerminalSnapshot {
    const current = this.terminals.get(session);
    if (current && (current.exit === undefined || !restart)) {
      this.resize(session, cols, rows);
      return this.snapshot(current);
    }
    let dir = cwd;
    try {
      if (!statSync(cwd).isDirectory()) {
        dir = dirname(cwd);
      }
    } catch {
      throw new Error(`The folder ${cwd} doesn't exist.`);
    }
    const env = this.options.env ?? process.env;
    const shell = terminalShell(this.options.platform ?? process.platform, env);
    return this.run(
      session,
      {...shell, env: terminalEnv(env)},
      dir,
      cols,
      rows,
    );
  }

  /** Runs a program in the terminal of this name, in place of what ran there, and says when it has ended. */
  run(
    session: string,
    program: TerminalProgram,
    cwd: string,
    cols: number,
    rows: number,
    onExit?: () => void,
  ): TerminalSnapshot {
    this.kill(session);
    this.spawnPty ??= loadSpawn();
    const pty = this.spawnPty(program.file, program.args, {
      name: 'xterm-256color',
      cols: clamp(cols, 2, 1000, 80),
      rows: clamp(rows, 1, 1000, 24),
      cwd,
      env: program.env,
    });
    const terminal: Terminal = {
      id: `t${++this.next}`,
      session,
      cwd,
      shell: program.name,
      pty,
      buffer: new TerminalBuffer(),
      pending: '',
      pendingAt: 0,
    };
    this.terminals.set(session, terminal);
    pty.onData(data => {
      if (this.terminals.get(session) !== terminal) {
        return;
      }
      if (!terminal.pending) {
        terminal.pendingAt = terminal.buffer.end;
      }
      terminal.buffer.append(data);
      terminal.pending += data;
      terminal.timer ??= setTimeout(() => this.flush(terminal), FLUSH_MS);
    });
    pty.onExit(({exitCode}) => {
      if (this.terminals.get(session) !== terminal) {
        return;
      }
      this.flush(terminal);
      terminal.exit = exitCode;
      this.options.send({
        type: 'exit',
        id: terminal.id,
        session,
        code: exitCode,
      });
      onExit?.();
    });
    return this.snapshot(terminal);
  }

  private snapshot(terminal: Terminal): TerminalSnapshot {
    return {
      id: terminal.id,
      shell: terminal.shell,
      cwd: terminal.cwd,
      text: terminal.buffer.kept,
      end: terminal.buffer.end,
      ...(terminal.exit !== undefined ? {exit: terminal.exit} : {}),
    };
  }

  private flush(terminal: Terminal): void {
    if (terminal.timer) {
      clearTimeout(terminal.timer);
    }
    terminal.timer = undefined;
    if (!terminal.pending) {
      return;
    }
    const data = terminal.pending;
    terminal.pending = '';
    this.options.send({
      type: 'data',
      id: terminal.id,
      session: terminal.session,
      at: terminal.pendingAt,
      data,
    });
  }

  /** Types into the session's terminal. */
  write(session: string, data: string): void {
    const terminal = this.terminals.get(session);
    if (terminal && terminal.exit === undefined && typeof data === 'string') {
      terminal.pty.write(data);
    }
  }

  resize(session: string, cols: number, rows: number): void {
    const terminal = this.terminals.get(session);
    if (!terminal || terminal.exit !== undefined) {
      return;
    }
    const c = clamp(cols, 2, 1000, terminal.pty.cols);
    const r = clamp(rows, 1, 1000, terminal.pty.rows);
    if (c === terminal.pty.cols && r === terminal.pty.rows) {
      return;
    }
    try {
      terminal.pty.resize(c, r);
    } catch {
      // The shell exited between the check and the call.
    }
  }

  /** Ends the session's terminal and whatever runs in it, as closing its tab does. */
  kill(session: string): void {
    const terminal = this.terminals.get(session);
    if (!terminal) {
      return;
    }
    this.terminals.delete(session);
    if (terminal.timer) {
      clearTimeout(terminal.timer);
    }
    if (terminal.exit === undefined) {
      try {
        terminal.pty.kill();
      } catch {
        // Already gone.
      }
    }
  }

  dispose(): void {
    for (const session of [...this.terminals.keys()]) {
      this.kill(session);
    }
  }
}

function clamp(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  return Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.floor(value)))
    : fallback;
}
