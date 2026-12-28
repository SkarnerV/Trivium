import {
  type ChildProcess,
  execFile,
  spawn,
  spawnSync,
} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  type WriteStream,
} from 'node:fs';
import {
  access,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import {constants as osConstants} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {
  type BashOperations,
  getShellConfig,
} from '@earendil-works/pi-coding-agent';
import type {ServiceInfo} from '../shared/protocol.ts';
import {t} from '../shared/i18n.ts';
import {
  BACKGROUND_AFTER_MS,
  BACKGROUND_LIMIT_MS,
  type BackgroundEnd,
  backgroundNote,
  LOG_KEEP_MS,
  LOG_LIMIT_BYTES,
} from './long-commands.ts';

/**
 * Every agent command runs with this variable set to an id of its own. Processes inherit it, so the ones a
 * command leaves running still carry it after the shell has gone, wherever they were reparented.
 */
export const MARKER = 'TRIVIUM_COMMAND_ID';

/** A live process, as the system lists it. */
export interface ProcessRow {
  pid: number;
  ppid: number;
  /** The process group, on macOS and Linux. */
  pgid?: number;
  name: string;
  /** Its command line, on macOS and Linux. */
  command?: string;
  /** When it started, in ms, where the system says. */
  created?: number;
  /** The command id it carries, if any. */
  marker?: string;
}

/** What a service needs to find its processes again. */
export interface ServiceKey {
  id: string;
  startedAt: number;
  /** The shell that ran the command; its process group holds the command's processes on macOS and Linux. */
  shellPid?: number;
  /** How that shell's command line starts, up to the command: its path and `-c`. */
  shellLine?: string;
  /**
   * On Windows, a command that started programs detached, such as with Start-Process, and when it ended. What it
   * started is not a Git Bash process, so its id cannot be read, and its launcher has exited.
   */
  detached?: {command: string; endedAt: number};
}

/** Whether a command may start programs that outlive it apart from Git Bash: Start-Process, or cmd's start. */
export function startsDetached(command: string): boolean {
  return /\b(?:start-process|saps)\b|(?:^|[;&|(\n]\s*|\bcmd(?:\.exe)?\s+\/[ck]\s+)start\s/i.test(
    command,
  );
}

/**
 * A process a detached command left: started while the command ran, by a launcher that has since exited, and
 * running a program the command names.
 */
function leftBehind(
  row: ProcessRow,
  service: ServiceKey,
  alive: Set<number>,
): boolean {
  const detached = service.detached;
  if (!detached || alive.has(row.ppid) || row.created === undefined)
    return false;
  if (
    row.created < service.startedAt - 1000 ||
    row.created > detached.endedAt + 1000
  )
    return false;
  // A batch file, or a shim such as npm's or pnpm's, runs in cmd, which the command need not name.
  if (/^cmd$/i.test(row.name)) return true;
  const name = row.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return name !== '' && new RegExp(`\\b${name}\\b`, 'i').test(detached.command);
}

/**
 * Whether the process with its shell's id is the program that took the shell's place, as bash does with a command
 * that is one program, such as `sleep 60` or a script. The name can't tell, since a script's own shell is bash too.
 * Once the shell has exited, another process may get its id, but not as a child of this one.
 */
function tookShellsPlace(row: ProcessRow, service: ServiceKey): boolean {
  return (
    row.ppid === process.pid &&
    row.command?.startsWith(service.shellLine ?? '') === false
  );
}

/**
 * Each service's live processes: the ones carrying its id, in its shell's process group, or left by a detached
 * command, and their children. On Windows a native child carries no readable environment, so it is found by its
 * parent; one started before the service is a reused process id, not a child.
 */
export function groupProcesses(
  rows: ProcessRow[],
  services: ServiceKey[],
): Map<string, ProcessRow[]> {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) {
    const list = children.get(row.ppid);
    if (list) list.push(row);
    else children.set(row.ppid, [row]);
  }
  const alive = new Set(rows.map(row => row.pid));
  const claimed = new Set<number>();
  const groups = new Map<string, ProcessRow[]>();
  for (const service of services) {
    const seeds = rows.filter(
      row =>
        !claimed.has(row.pid) &&
        (row.marker === service.id ||
          (service.shellPid !== undefined &&
            row.pgid === service.shellPid &&
            (row.pid !== service.shellPid || tookShellsPlace(row, service))) ||
          leftBehind(row, service, alive)),
    );
    const found: ProcessRow[] = [];
    const queue = [...seeds];
    for (const row of seeds) claimed.add(row.pid);
    while (queue.length) {
      const row = queue.shift()!;
      found.push(row);
      for (const child of children.get(row.pid) ?? []) {
        if (
          claimed.has(child.pid) ||
          (child.created !== undefined &&
            child.created < service.startedAt - 1000)
        )
          continue;
        claimed.add(child.pid);
        queue.push(child);
      }
    }
    if (found.length)
      groups.set(
        service.id,
        found.sort((a, b) => a.pid - b.pid),
      );
  }
  return groups;
}

/** The processes to signal so a whole group ends: those whose parent is not in it. */
export function rootsOf(rows: ProcessRow[]): ProcessRow[] {
  const pids = new Set(rows.map(row => row.pid));
  return rows.filter(row => !pids.has(row.ppid));
}

/**
 * A command's processes as the programs it left running, one per root process with everything under it: a
 * command that started a frontend and a backend left two services, not one.
 */
export function splitByRoot(rows: ProcessRow[]): ProcessRow[][] {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) {
    const list = children.get(row.ppid);
    if (list) list.push(row);
    else children.set(row.ppid, [row]);
  }
  return rootsOf(rows).map(root => {
    const part: ProcessRow[] = [];
    const queue = [root];
    while (queue.length) {
      const row = queue.shift()!;
      part.push(row);
      queue.push(...(children.get(row.pid) ?? []));
    }
    return part.sort((a, b) => a.pid - b.pid);
  });
}

/** Windows' process list, from PowerShell's Win32_Process query as JSON. */
export function parseWindowsProcesses(json: string): ProcessRow[] {
  if (!json.trim()) return [];
  const parsed = JSON.parse(json) as unknown;
  const list = (Array.isArray(parsed) ? parsed : [parsed]) as {
    ProcessId: number;
    ParentProcessId: number;
    Name: string | null;
    Created: number | null;
  }[];
  return list.map(entry => ({
    pid: entry.ProcessId,
    ppid: entry.ParentProcessId,
    name: (entry.Name ?? '').replace(/\.exe$/i, ''),
    created: entry.Created ?? undefined,
  }));
}

/** "winpid<TAB>id" lines from Git Bash's /proc: the processes carrying a command id. */
export function parseMarkerLines(text: string): Map<number, string> {
  const markers = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const [pid, id] = line.trim().split('\t');
    if (pid && id && /^\d+$/.test(pid)) markers.set(Number(pid), id);
  }
  return markers;
}

/** `ps` lines of pid, ppid, pgid and command, with the environment after the command on macOS. */
export function parsePs(text: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  const marker = new RegExp(`(?:^|\\s)${MARKER}=([\\w-]+)`);
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const command = match[4]!;
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      name: basename(command.split(/\s/)[0] ?? ''),
      command,
      marker: marker.exec(command)?.[1],
    });
  }
  return rows;
}

/** Listening TCP ports by process, from `netstat -ano`. A listening socket has no remote end, whatever the state is called. */
export function parseNetstat(text: string): Map<number, number[]> {
  const ports = new Map<number, number[]>();
  for (const line of text.split(/\r?\n/)) {
    const match =
      /^\s*TCP\s+(\S+):(\d+)\s+(?:0\.0\.0\.0|\[::\]|\*):0\s+\S+\s+(\d+)\s*$/i.exec(
        line,
      );
    if (match) add(ports, Number(match[3]), Number(match[2]));
  }
  return ports;
}

/** Listening TCP ports by process, from `lsof -Fpn`: a "p" line names the process, "n" lines its addresses. */
export function parseLsof(text: string): Map<number, number[]> {
  const ports = new Map<number, number[]>();
  let pid = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid) {
      const port = /:(\d+)$/.exec(line)?.[1];
      if (port) add(ports, pid, Number(port));
    }
  }
  return ports;
}

function add(ports: Map<number, number[]>, pid: number, port: number): void {
  const list = ports.get(pid) ?? [];
  if (!list.includes(port)) list.push(port);
  ports.set(
    pid,
    list.sort((a, b) => a - b),
  );
}

export function stripAnsi(text: string): string {
  return text.replace(
    /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g,
    '',
  );
}

/**
 * Where a service serves pages: a local address it printed, preferring one on a port it listens on, else the
 * first port it listens on. An address for all interfaces opens as localhost.
 */
export function serviceUrl(
  output: string,
  ports: number[],
): string | undefined {
  const found = [
    ...stripAnsi(output).matchAll(
      /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|[\w-]+\.localhost)(?::(\d{2,5}))?(?:\/[^\s'"<>)\]]*)?/g,
    ),
  ].map(match => ({
    url: match[0]
      .replace(/\/\/(?:0\.0\.0\.0|\[::\])/, '//localhost')
      .replace(/[.,;:]+$/, ''),
    port: Number(match[1] ?? 80),
  }));
  const listening = found.filter(entry => ports.includes(entry.port));
  if (listening.length) return listening.at(-1)!.url;
  if (ports.length) return `http://localhost:${ports[0]}`;
  return found.at(-1)?.url;
}

/** The last part of what a process printed: enough to see it start, or why it stopped. */
export class OutputTail {
  private text = '';
  private readonly limit: number;
  /** Called after each chunk. */
  onChange: () => void = () => {};

  constructor(limit = 16_000) {
    this.limit = limit;
  }

  append(chunk: Buffer | string): void {
    this.text += String(chunk);
    if (this.text.length > this.limit * 2)
      this.text = this.text.slice(-this.limit);
    this.onChange();
  }

  read(): string {
    const text = stripAnsi(
      this.text.length > this.limit ? this.text.slice(-this.limit) : this.text,
    ).replace(/\r\n/g, '\n');
    // A progress line redrawn with \r shows as its latest version.
    return text
      .split('\n')
      .map(line => line.slice(line.lastIndexOf('\r') + 1))
      .join('\n');
  }
}

/** How the tracker reads and ends processes. Tests pass their own. */
export interface ProcessProbe {
  /** Every live process, with the command id it carries where that can be read. */
  list(shell: string | undefined): Promise<ProcessRow[]>;
  /** Just the command ids live processes carry, where that is much quicker than the full list. */
  markers?(shell: string | undefined): Promise<Set<string>>;
  /** Listening TCP ports by process. */
  listening(): Promise<Map<number, number[]>>;
  /** Ends these processes and everything under them. `force` is the second try. */
  kill(rows: ProcessRow[], force: boolean): Promise<void>;
  /** The same, without waiting, for when the app quits. */
  killSync(rows: ProcessRow[]): void;
}

function run(file: string, args: string[], timeout = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {maxBuffer: 64 * 1024 * 1024, timeout, windowsHide: true},
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

const taskkill = join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'taskkill.exe',
);

const WINDOWS_LIST =
  'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,' +
  "@{n='Created';e={if ($_.CreationDate) {[long](($_.CreationDate.ToUniversalTime() - [datetime]'1970-01-01').TotalMilliseconds)} else {$null}}} " +
  '| ConvertTo-Json -Compress';

/**
 * Lists the Git Bash processes carrying a command id, by Windows process id. Git Bash keeps each process's
 * environment under /proc, including native programs it started; one grep reads them all. Reading some process's
 * environment can crash the reader outright, and that process need not be ours, so if grep is killed each is read on
 * its own, which is slower but loses only that one. grep's own exit codes stop at 2, which a process that just ended gives.
 */
export function markerScript(root = '/proc'): string {
  return `scan() { grep -a -H -o '${MARKER}=[A-Za-z0-9_-]*' "$@" 2>/dev/null; }; set -- ${root}/[0-9]*/environ; found=$(scan "$@"); if [ $? -gt 2 ]; then found=$(for file; do scan "$file"; done); fi; printf '%s\\n' "$found" | while IFS= read -r line; do p=\${line#${root}/}; p=\${p%%/*}; read -r w < "${root}/$p/winpid" 2>/dev/null && printf '%s\\t%s\\n' "$w" "\${line##*=}"; done; true`;
}

/** Reads processes with the system's own tools: PowerShell and Git Bash on Windows, ps and lsof elsewhere. */
export const systemProbe: ProcessProbe = {
  async list(shell) {
    if (process.platform === 'win32') {
      const [json, markers] = await Promise.all([
        run(
          join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'WindowsPowerShell',
            'v1.0',
            'powershell.exe',
          ),
          ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LIST],
        ),
        shell
          ? run(shell, ['-c', markerScript()]).catch(() => '')
          : Promise.resolve(''),
      ]);
      const ids = parseMarkerLines(markers);
      return parseWindowsProcesses(json).map(row => ({
        ...row,
        marker: ids.get(row.pid),
      }));
    }
    if (process.platform === 'darwin') {
      // -E adds each process's environment after its command, for the user's own processes. Without it, as for
      // macOS's own programs, the shell's process group still finds what the command left.
      const columns = ['-o', 'pid=,ppid=,pgid=,command='];
      return parsePs(
        await run('/bin/ps', ['-A', '-ww', '-E', ...columns]).catch(() =>
          run('/bin/ps', ['-A', '-ww', ...columns]),
        ),
      );
    }
    const rows = parsePs(
      await run('ps', ['-A', '-ww', '-o', 'pid=,ppid=,pgid=,args=']),
    );
    await Promise.all(
      rows.map(async row => {
        const environ = await readFile(
          `/proc/${row.pid}/environ`,
          'latin1',
        ).catch(() => '');
        row.marker = new RegExp(`(?:^|\\0)${MARKER}=([\\w-]+)`).exec(
          environ,
        )?.[1];
      }),
    );
    return rows;
  },
  markers:
    process.platform === 'win32'
      ? async shell =>
          new Set(
            shell
              ? parseMarkerLines(
                  await run(shell, ['-c', markerScript()]),
                ).values()
              : [],
          )
      : undefined,
  async listening() {
    if (process.platform === 'win32')
      return parseNetstat(
        await run(
          join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'netstat.exe',
          ),
          ['-ano'],
        ),
      );
    // lsof exits 1 when nothing listens.
    return parseLsof(
      await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']).catch(
        (error: {stdout?: string}) => error.stdout ?? '',
      ),
    );
  },
  async kill(rows, force) {
    if (process.platform === 'win32') {
      const pids = (force ? rows : rootsOf(rows)).flatMap(row => [
        '/PID',
        String(row.pid),
      ]);
      // taskkill fails for a process that already ended; the next scan says what is left.
      await run(taskkill, ['/F', '/T', ...pids]).catch(() => '');
      return;
    }
    for (const row of rows) {
      try {
        process.kill(row.pid, force ? 'SIGKILL' : 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
  },
  killSync(rows) {
    if (!rows.length) return;
    if (process.platform === 'win32') {
      spawnSync(
        taskkill,
        [
          '/F',
          '/T',
          ...rootsOf(rows).flatMap(row => ['/PID', String(row.pid)]),
        ],
        {windowsHide: true, timeout: 5000},
      );
      return;
    }
    for (const row of rows) {
      try {
        process.kill(row.pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
  },
};

/** Ends a program that leads a process group, and everything it started, as pi does for a command that is stopped or times out. */
export function killTree(pid: number): void {
  if (process.platform === 'win32') {
    const child = spawn(taskkill, ['/F', '/T', '/PID', String(pid)], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    child.once('error', () => {});
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/**
 * Waits for the shell to exit and its output to stop. Processes it left running may keep the output open; once the
 * shell has exited, a short quiet spell, or a second at most, ends the wait, and they go on printing to the service's log.
 */
function waitForShell(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve, reject) => {
    let open = (child.stdout ? 1 : 0) + (child.stderr ? 1 : 0);
    let exited = false;
    let code: number | null = null;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let latest: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(quiet);
      clearTimeout(latest);
      child.stdout?.off('data', onData);
      child.stderr?.off('data', onData);
      resolve(code);
    };
    const onData = () => {
      if (!exited || settled) return;
      clearTimeout(quiet);
      quiet = setTimeout(finish, 100);
    };
    const onEnd = () => {
      open--;
      if (exited && open <= 0) finish();
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.stdout?.once('end', onEnd);
    child.stderr?.once('end', onEnd);
    child.once('error', error => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    child.once('exit', exitCode => {
      exited = true;
      code = exitCode;
      if (open <= 0) return finish();
      quiet = setTimeout(finish, 100);
      latest = setTimeout(finish, 1000);
    });
  });
}

/** A command's output on disk, from when it moved to the background, starting with what it had printed by then. */
class CommandLog {
  readonly path: string;
  private readonly stream: WriteStream;
  private bytes = 0;

  constructor(path: string, printed: string) {
    this.path = path;
    mkdirSync(dirname(path), {recursive: true});
    this.stream = createWriteStream(path, {mode: 0o600});
    this.stream.on('error', () => {});
    this.write(printed);
  }

  write(chunk: Buffer | string): void {
    if (this.bytes >= LOG_LIMIT_BYTES) return;
    this.bytes += chunk.length;
    this.stream.write(chunk);
    if (this.bytes >= LOG_LIMIT_BYTES)
      this.stream.write('\n[Log limit reached; later output was dropped.]\n');
  }

  end(): void {
    this.stream.end();
  }
}

interface Tracked extends ServiceKey {
  sessionPath: string;
  command: string;
  cwd: string;
  output: OutputTail;
  processes: ProcessRow[];
  ports: number[];
  /** The ports each of its processes listens on. */
  listening: Map<number, number[]>;
  stopping: boolean;
  /** The programs being stopped on their own, by root process id. */
  stoppingRoots: Set<number>;
  /** The tasks.json label, for an app the Launch button started. */
  launch?: string;
  /** A launched app's shell, until it exits: it is the service from the moment it spawns. */
  child?: ChildProcess;
}

/** How a launched app ended. */
export interface AppExit {
  code: number | null;
  /** Stopped from Trivium, rather than ending on its own. */
  stopped: boolean;
  tail: string;
  error?: string;
}

/** A command's state before its processes are read. */
const NOTHING_YET = () => ({
  processes: [],
  ports: [],
  listening: new Map<number, number[]>(),
  stopping: false,
  stoppingRoots: new Set<number>(),
});

/** What services.json keeps, so services left by a crash are found again at the next start. */
interface Saved {
  id: string;
  sessionPath: string;
  command: string;
  cwd: string;
  startedAt: number;
  detached?: ServiceKey['detached'];
  launch?: string;
}

/**
 * Keeps track of the processes agent commands leave running, such as dev servers and watchers, per session.
 * Each command runs with an id in its environment; when the shell exits, any process still carrying the id is a
 * service. They are checked every few seconds and dropped once they have all ended.
 *
 * Unloading a session leaves its services running and listed. Deleting a session stops them. Quitting the app
 * stops them all, after saying so; a crash leaves them running, and the next start finds them again.
 */
export class ServiceTracker {
  private services = new Map<string, Tracked>();
  private readonly file: string;
  private readonly emit: (services: Record<string, ServiceInfo[]>) => void;
  private readonly probe: ProcessProbe;
  private readonly pollMs: number;
  private poll: ReturnType<typeof setInterval> | undefined;
  private outputTimer: ReturnType<typeof setTimeout> | undefined;
  /** The shell commands run in, which Windows needs to read command ids. */
  private shell: string | undefined;
  /** Commands that just ended or moved to the background, until a read has looked for their processes. */
  private pending = new Map<string, Tracked>();
  private refreshing: Promise<void> | undefined;
  private again = false;
  /** Another read after one failed, for commands that just ended; services already listed have the poll. */
  private retry: ReturnType<typeof setTimeout> | undefined;
  private retries = 0;
  private readonly backgroundAfterMs: number;
  private readonly backgroundLimitMs: number;
  /** Commands running in the background: their session paths, by command id. */
  private background = new Map<string, () => string>();
  private disposed = false;

  constructor(options: {
    file: string;
    emit: (services: Record<string, ServiceInfo[]>) => void;
    probe?: ProcessProbe;
    pollMs?: number;
    backgroundAfterMs?: number;
    backgroundLimitMs?: number;
  }) {
    this.file = options.file;
    this.emit = options.emit;
    this.probe = options.probe ?? systemProbe;
    this.pollMs =
      options.pollMs ?? (process.platform === 'win32' ? 5000 : 3000);
    this.backgroundAfterMs = options.backgroundAfterMs ?? BACKGROUND_AFTER_MS;
    this.backgroundLimitMs = options.backgroundLimitMs ?? BACKGROUND_LIMIT_MS;
  }

  private get logDir(): string {
    return join(dirname(this.file), 'command-logs');
  }

  /** Whether a session has a command in the background, which it needs to stay loaded to hear the end of. */
  hasBackground(sessionPath: string): boolean {
    return [...this.background.values()].some(path => path() === sessionPath);
  }

  /** Deletes logs old enough that no session will want them. */
  private async sweepLogs(): Promise<void> {
    const names = await readdir(this.logDir).catch(() => [] as string[]);
    for (const name of names) {
      const file = join(this.logDir, name);
      const {mtimeMs} = await stat(file).catch(() => ({mtimeMs: Date.now()}));
      if (Date.now() - mtimeMs > LOG_KEEP_MS)
        await rm(file, {force: true}).catch(() => {});
    }
  }

  /** Deletes the logs of commands that are no longer running. */
  async clearLogs(): Promise<void> {
    const names = await readdir(this.logDir).catch(() => [] as string[]);
    const running = new Set([...this.background.keys()].map(id => `${id}.log`));
    for (const name of names) {
      if (!running.has(name)) {
        await rm(join(this.logDir, name), {force: true}).catch(() => {});
      }
    }
  }

  /** Finds services a crash left running, from the list saved before it. */
  async init(): Promise<void> {
    await this.sweepLogs();
    if (!existsSync(this.file)) return;
    let saved: Saved[] = [];
    try {
      saved = JSON.parse(await readFile(this.file, 'utf8')) as Saved[];
    } catch {
      return;
    }
    if (!Array.isArray(saved) || !saved.length) return;
    try {
      this.shell ??=
        process.platform === 'win32' ? getShellConfig().shell : undefined;
    } catch {
      // Without Git Bash there are no ids to read.
    }
    // A launched app found again is shown, never started again.
    for (const entry of saved)
      this.pending.set(entry.id, {
        ...entry,
        output: new OutputTail(),
        ...NOTHING_YET(),
      });
    await this.refresh();
    await this.save();
  }

  /**
   * Bash operations that run each command with an id, and check for processes it left once it ends. With
   * `onBackgroundEnd`, long commands move to the background, which the long-commands extension turns on. Without it,
   * a command holds its call until it ends, or is killed at its timeout.
   */
  bashOperations(
    sessionPath: () => string,
    options: {
      shellPath?: string;
      commandPrefix?: string;
      onBackgroundEnd?: (end: BackgroundEnd) => void;
    } = {},
  ): BashOperations {
    return {
      exec: async (command, cwd, {onData, signal, timeout, env}) => {
        if (signal?.aborted) throw new Error('aborted');
        // Models send 0 to mean no timeout.
        if (timeout !== undefined && (!Number.isFinite(timeout) || timeout < 0))
          throw new Error(
            'Invalid timeout: must be a finite number of seconds',
          );
        try {
          await access(cwd);
        } catch {
          throw new Error(
            `Working directory does not exist: ${cwd}\nCannot execute bash commands.`,
          );
        }
        const shell = getShellConfig(options.shellPath);
        this.shell = shell.shell;
        const id = randomBytes(8).toString('hex');
        const fromStdin = shell.commandTransport === 'stdin';
        const startedAt = Date.now();
        const child = spawn(
          shell.shell,
          fromStdin ? shell.args : [...shell.args, command],
          {
            cwd,
            detached: process.platform !== 'win32',
            env: {...(env ?? process.env), [MARKER]: id},
            stdio: [fromStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
            windowsHide: true,
          },
        );
        if (fromStdin) {
          child.stdin?.on('error', () => {});
          child.stdin?.end(command);
        }
        const output = new OutputTail();
        let forward = true;
        let log: CommandLog | undefined;
        const onChunk = (data: Buffer) => {
          output.append(data);
          log?.write(data);
          if (forward) onData(data);
        };
        child.stdout?.on('data', onChunk);
        child.stderr?.on('data', onChunk);
        // The pipes stay read after the command returns, so a service printing to them is not cut off.
        child.stdout?.on('error', () => {});
        child.stderr?.on('error', () => {});
        const stop = () => child.pid && killTree(child.pid);
        signal?.addEventListener('abort', stop, {once: true});
        const shown =
          options.commandPrefix &&
          command.startsWith(`${options.commandPrefix}\n`)
            ? command.slice(options.commandPrefix.length + 1)
            : command;
        const finished = waitForShell(child);
        let tracked: Tracked | undefined;
        let timedOut = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const toBackground = new Promise<'background'>(resolve => {
          // A timeout can shorten the wait, not lengthen it, and it ends nothing: killing a run loses its progress.
          if (options.onBackgroundEnd)
            timer = setTimeout(
              () => resolve('background'),
              Math.min(
                timeout ? timeout * 1000 : Infinity,
                this.backgroundAfterMs,
              ),
            );
          else if (timeout)
            timer = setTimeout(
              () => ((timedOut = true), stop()),
              timeout * 1000,
            );
        });
        try {
          const outcome = await Promise.race([finished, toBackground]);
          if (outcome === 'background' && !signal?.aborted) {
            const commandLog = new CommandLog(
              join(this.logDir, `${id}.log`),
              output.read(),
            );
            log = commandLog;
            onData(
              Buffer.from(
                backgroundNote(Date.now() - startedAt, commandLog.path),
              ),
            );
            this.background.set(id, sessionPath);
            let hitLimit = false;
            const limit = setTimeout(
              () => {
                hitLimit = true;
                stop();
              },
              Math.max(0, this.backgroundLimitMs - (Date.now() - startedAt)),
            );
            limit.unref?.();
            const settle = (exitCode: number | null) => {
              clearTimeout(limit);
              commandLog.end();
              this.background.delete(id);
              if (this.disposed) return;
              options.onBackgroundEnd?.({
                command: shown.trim(),
                exitCode,
                durationMs: Date.now() - startedAt,
                logPath: commandLog.path,
                output: output.read(),
                stopped:
                  !!tracked &&
                  (tracked.stopping || tracked.stoppingRoots.size > 0),
                hitLimit,
              });
            };
            void finished.then(settle, () => settle(null));
            return {exitCode: 0};
          }
          const exitCode = outcome === 'background' ? await finished : outcome;
          if (signal?.aborted) throw new Error('aborted');
          if (timedOut) throw new Error(`timeout:${timeout}`);
          const signalCode = child.signalCode;
          return {
            exitCode:
              exitCode ??
              (signalCode ? 128 + (osConstants.signals[signalCode] ?? 0) : 1),
          };
        } finally {
          forward = false;
          clearTimeout(timer);
          signal?.removeEventListener('abort', stop);
          const detached =
            process.platform === 'win32' && startsDetached(shown)
              ? {command: shown, endedAt: Date.now()}
              : undefined;
          tracked = {
            id,
            startedAt,
            shellPid: child.pid,
            shellLine: [shell.shell, ...shell.args].join(' '),
            detached,
            sessionPath: sessionPath(),
            command: shown.trim(),
            cwd,
            output,
            ...NOTHING_YET(),
          };
          this.ended(tracked);
        }
      },
    };
  }

  /**
   * Starts an app from the Launch button in Trivium's shell, without the agent's command prefix or time limits.
   * It is a service from the moment it spawns, so Stop works before the first process scan. `onExit` hears how
   * it ended.
   */
  launchApp(options: {
    sessionPath: string;
    label: string;
    command: string;
    cwd: string;
    env: NodeJS.ProcessEnv;
    shellPath?: string;
    onExit: (exit: AppExit) => void;
  }): string {
    const shell = getShellConfig(options.shellPath);
    this.shell = shell.shell;
    const id = randomBytes(8).toString('hex');
    const fromStdin = shell.commandTransport === 'stdin';
    const startedAt = Date.now();
    const child = spawn(
      shell.shell,
      fromStdin ? shell.args : [...shell.args, options.command],
      {
        cwd: options.cwd,
        detached: process.platform !== 'win32',
        env: {...options.env, [MARKER]: id},
        stdio: [fromStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    if (fromStdin) {
      child.stdin?.on('error', () => {});
      child.stdin?.end(options.command);
    }
    const output = new OutputTail();
    child.stdout?.on('data', (data: Buffer) => output.append(data));
    child.stderr?.on('data', (data: Buffer) => output.append(data));
    child.stdout?.on('error', () => {});
    child.stderr?.on('error', () => {});
    const tracked: Tracked = {
      id,
      startedAt,
      shellPid: child.pid,
      shellLine: [shell.shell, ...shell.args].join(' '),
      sessionPath: options.sessionPath,
      command: options.command,
      cwd: options.cwd,
      output,
      ...NOTHING_YET(),
      launch: options.label,
      child,
    };
    if (child.pid)
      tracked.processes = [
        {
          pid: child.pid,
          ppid: process.pid,
          name: basename(shell.shell).replace(/\.exe$/i, ''),
        },
      ];
    this.services.set(id, tracked);
    output.onChange = () => this.outputChanged();
    this.changed();
    void this.save().catch(() => {});
    let ended = false;
    const end = (code: number | null, error?: string) => {
      if (ended) return;
      ended = true;
      tracked.child = undefined;
      if (!child.pid) this.services.delete(id);
      const stopped = tracked.stopping || tracked.stoppingRoots.size > 0;
      if (!this.disposed)
        options.onExit({code, stopped, tail: output.read(), error});
      this.changed();
      void this.refresh().catch(() => {});
    };
    child.once('error', error => end(null, error.message));
    child.once('exit', (code, signal) =>
      end(code ?? (signal ? 128 + (osConstants.signals[signal] ?? 0) : null)),
    );
    return id;
  }

  /** A session's running launched app, by its label. */
  launched(sessionPath: string, label: string): string | undefined {
    return [...this.services.values()].find(
      service =>
        service.sessionPath === sessionPath && service.launch === label,
    )?.id;
  }

  /** The running services of every session, by session path. */
  list(): Record<string, ServiceInfo[]> {
    const result: Record<string, ServiceInfo[]> = {};
    for (const service of this.services.values())
      (result[service.sessionPath] ??= []).push(...this.infos(service));
    for (const list of Object.values(result))
      list.sort(
        (a, b) =>
          a.startedAt - b.startedAt ||
          a.processes[0]!.pid - b.processes[0]!.pid,
      );
    return result;
  }

  /** How many services are running, counting each program a command left. */
  count(): number {
    return [...this.services.values()].reduce(
      (sum, service) =>
        sum +
        (this.background.has(service.id)
          ? 1
          : Math.max(1, splitByRoot(service.processes).length)),
      0,
    );
  }

  /**
   * Ends a service and everything it started: a whole command's, or one program of a command that left several.
   * Resolves once its processes are gone, or fails if some are left.
   */
  async stop(id: string): Promise<void> {
    const [commandId, root] = id.split(':');
    const service = this.services.get(commandId!);
    if (!service) return;
    let left: ProcessRow[];
    if (root === undefined) {
      await this.stopAll([service]);
      left = this.services.get(commandId!)?.processes ?? [];
    } else {
      left = await this.stopProgram(service, Number(root));
    }
    if (left.length) {
      throw new Error(
        t(
          process.platform === 'darwin'
            ? "Couldn't stop {name}. Try again, or end it from Activity Monitor."
            : "Couldn't stop {name}. Try again, or end it from Task Manager.",
          {
            name: left.map(row => `${row.name} (${row.pid})`).join(', '),
          },
        ),
      );
    }
  }

  /** Ends one program a command left, leaving its others running, as stopAll does a whole command. Returns what is left of it. */
  private async stopProgram(
    service: Tracked,
    root: number,
  ): Promise<ProcessRow[]> {
    const part = splitByRoot(service.processes).find(rows =>
      rows.some(row => row.pid === root),
    );
    if (!part) return [];
    const pids = new Set(part.map(row => row.pid));
    const remaining = () =>
      (this.services.get(service.id)?.processes ?? []).filter(row =>
        pids.has(row.pid),
      );
    service.stoppingRoots.add(root);
    this.changed();
    try {
      await this.probe.kill(part, false);
      for (let attempt = 0; attempt < 10; attempt++) {
        await this.refresh();
        if (!remaining().length) return [];
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      await this.probe.kill(remaining(), true);
      await new Promise(resolve => setTimeout(resolve, 300));
      await this.refresh();
      return remaining();
    } finally {
      service.stoppingRoots.delete(root);
      this.changed();
    }
  }

  /**
   * Stops a session's services, such as when it is deleted, with those of commands no read has looked for yet.
   * Failed reads don't hold the deletion up: what such a command left is ended once a read finds it.
   */
  async stopSession(sessionPath: string): Promise<void> {
    const ofSession = (services: Map<string, Tracked>) =>
      [...services.values()].filter(
        service => service.sessionPath === sessionPath,
      );
    await this.lookFor(() => ofSession(this.pending));
    for (const service of ofSession(this.pending)) {
      service.stopping = true;
    }
    await this.stopAll(ofSession(this.services));
  }

  /** Whether a command may have left something running that no read has looked for yet. */
  unsettled(): boolean {
    return this.pending.size > 0;
  }

  /**
   * Waits up to `ms` for reads to look for every command, so quitting can count and stop what they left. Those no
   * read got to are saved, for the next start to find.
   */
  async settle(ms: number): Promise<void> {
    let limit: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.lookFor(() => [...this.pending.values()]),
      new Promise<void>(resolve => {
        limit = setTimeout(resolve, ms);
      }),
    ]);
    clearTimeout(limit);
    if (this.pending.size) {
      await this.save().catch(() => {});
    }
  }

  /** Waits until reads have looked for these pending commands, or two reads have tried. */
  private async lookFor(waiting: () => Tracked[]): Promise<void> {
    // The read under way may have begun before the command ended. The one after it looks for every command.
    for (let read = 0; read < 2 && waiting().length; read++) {
      await (this.refreshing ?? this.refresh());
    }
  }

  /** Asks each service to end, waits a moment, then forces whatever is left. */
  async stopAll(services = [...this.services.values()]): Promise<void> {
    if (!services.length) return;
    for (const service of services) service.stopping = true;
    this.changed();
    await this.probe.kill(
      services.flatMap(service => service.processes),
      false,
    );
    for (let attempt = 0; attempt < 10; attempt++) {
      await this.refresh();
      if (services.every(service => !this.services.has(service.id))) return;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    const left = services.filter(service => this.services.has(service.id));
    await this.probe.kill(
      left.flatMap(service => service.processes),
      true,
    );
    await new Promise(resolve => setTimeout(resolve, 300));
    await this.refresh();
    for (const service of left) service.stopping = false;
    this.changed();
  }

  /** Ends every service at once, for when the app quits. */
  dispose(): void {
    this.disposed = true;
    clearInterval(this.poll);
    clearTimeout(this.outputTimer);
    clearTimeout(this.retry);
    this.probe.killSync(
      [...this.services.values()].flatMap(service => service.processes),
    );
    this.services.clear();
    void this.save().catch(() => {});
  }

  private ended(service: Tracked): void {
    this.pending.set(service.id, service);
    void this.refresh().catch(() => {});
  }

  /** Reads the process list once for every service and every command that just ended; overlapping calls share a read. */
  refresh(): Promise<void> {
    if (this.refreshing) {
      this.again = true;
      return this.refreshing;
    }
    this.refreshing = this.scan()
      .then(() => {
        this.retries = 0;
      })
      .catch(() => {
        // A failed read keeps what was last known; the next poll tries again. Commands that just ended are
        // tried again too, a few times, since no poll may be running for them.
        if (this.pending.size && this.retries < 3 && !this.retry) {
          this.retries++;
          this.retry = setTimeout(() => {
            this.retry = undefined;
            void this.refresh();
          }, this.pollMs);
          this.retry.unref?.();
        }
      })
      .finally(() => {
        this.refreshing = undefined;
        if (this.again) {
          this.again = false;
          void this.refresh();
        }
      });
    return this.refreshing;
  }

  private async scan(): Promise<void> {
    // They stay pending until this read is done: if it fails, they are not known to have ended, and wait for the next.
    const checked = [...this.pending.values()];
    const dropChecked = () => {
      for (const service of checked) {
        this.pending.delete(service.id);
      }
    };
    let pending = checked;
    // Most commands leave nothing running; on Windows a quick look for their ids saves reading every process.
    // A detached command's programs carry no id that can be read, so it is always checked.
    if (!this.services.size && pending.length && this.probe.markers) {
      const ids = await this.probe.markers(this.shell);
      pending = pending.filter(
        service => ids.has(service.id) || service.detached,
      );
    }
    if (!this.services.size && !pending.length) {
      dropChecked();
      return;
    }
    const rows = await this.probe.list(this.shell);
    const all = [...this.services.values(), ...pending];
    const groups = groupProcesses(rows, all);
    const live = all.filter(service => groups.has(service.id));
    const ports = live.length
      ? await this.probe.listening().catch(() => new Map<number, number[]>())
      : new Map<number, number[]>();
    dropChecked();
    let changed = false;
    for (const service of all) {
      const processes = groups.get(service.id);
      if (!processes) {
        // A launched app's shell is its service until it exits, whatever the scan saw.
        if (service.child) continue;
        if (this.services.delete(service.id)) changed = true;
        continue;
      }
      const next = [
        ...new Set(processes.flatMap(row => ports.get(row.pid) ?? [])),
      ].sort((a, b) => a - b);
      if (
        !this.services.has(service.id) ||
        JSON.stringify(processes.map(row => row.pid)) !==
          JSON.stringify(service.processes.map(row => row.pid)) ||
        next.join() !== service.ports.join()
      ) {
        changed = true;
      }
      service.processes = processes;
      service.ports = next;
      service.listening = new Map(
        processes.flatMap(row =>
          ports.has(row.pid) ? [[row.pid, ports.get(row.pid)!] as const] : [],
        ),
      );
      if (!this.services.has(service.id)) {
        this.services.set(service.id, service);
        service.output.onChange = () => this.outputChanged();
      }
    }
    // Their session was deleted while no read worked.
    const orphans = pending.filter(
      service => service.stopping && this.services.has(service.id),
    );
    void this.stopAll(orphans).catch(() => {});
    if (changed) {
      this.changed();
      await this.save();
    }
  }

  private changed(): void {
    clearTimeout(this.outputTimer);
    this.outputTimer = undefined;
    if (this.services.size && !this.poll) {
      this.poll = setInterval(() => void this.refresh(), this.pollMs);
      this.poll.unref?.();
    } else if (!this.services.size && this.poll) {
      clearInterval(this.poll);
      this.poll = undefined;
    }
    this.emit(this.list());
  }

  /** New output shows at most once a second. */
  private outputChanged(): void {
    this.outputTimer ??= setTimeout(() => {
      this.outputTimer = undefined;
      this.emit(this.list());
    }, 1000);
  }

  /**
   * A command's services: one, or one per program when it left several running, each with its own id, ports
   * and address. They share the command's output, which all of them printed to.
   */
  private infos(service: Tracked): ServiceInfo[] {
    const output = service.output.read();
    const parts = splitByRoot(service.processes);
    const info = (
      id: string,
      processes: ProcessRow[],
      ports: number[],
      url: string | undefined,
      stopping: boolean,
    ): ServiceInfo => ({
      id,
      command: service.command,
      cwd: service.cwd,
      startedAt: service.startedAt,
      processes: processes.map(row => ({pid: row.pid, name: row.name})),
      ports,
      url,
      output,
      stopping,
      launch: service.launch,
    });
    // A command still running is one thing to the user, however its shell and programs are parented: Stop ends all of it.
    if (parts.length <= 1 || this.background.has(service.id) || service.launch)
      return [
        info(
          service.id,
          service.processes,
          service.ports,
          serviceUrl(output, service.ports),
          service.stopping,
        ),
      ];
    return parts.map(part => {
      const root = rootsOf(part)[0]!;
      const ports = [
        ...new Set(part.flatMap(row => service.listening.get(row.pid) ?? [])),
      ].sort((a, b) => a - b);
      // An address printed without a port of this program's could be another program's.
      const url = ports.length ? serviceUrl(output, ports) : undefined;
      return info(
        `${service.id}:${root.pid}`,
        part,
        ports,
        url,
        service.stopping || service.stoppingRoots.has(root.pid),
      );
    });
  }

  private async save(): Promise<void> {
    // Not the shell's process id: after a restart another process may have it. Commands a failed read left
    // unchecked are kept too.
    const saved: Saved[] = [
      ...this.services.values(),
      ...this.pending.values(),
    ].map(({id, sessionPath, command, cwd, startedAt, detached, launch}) => ({
      id,
      sessionPath,
      command,
      cwd,
      startedAt,
      detached,
      launch,
    }));
    if (!saved.length && !existsSync(this.file)) return;
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(saved, null, 2), {mode: 0o600});
    await rename(tmp, this.file);
  }
}
