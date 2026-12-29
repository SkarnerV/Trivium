import {execFile, spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, posix, win32} from 'node:path';
import {type Readable, Writable} from 'node:stream';
import {setTimeout as sleep} from 'node:timers/promises';
import {
  client,
  type ClientContext,
  type InitializeResponse,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  RequestError,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
} from '@agentclientprotocol/sdk';
import type {AgentConfig} from '../shared/acp-agents.ts';
import {t} from '../shared/i18n.ts';
import {resolveKey} from './custom-models.ts';
import {killTree} from './services.ts';
import {onPath, terminalEnv, terminalShell} from './terminals.ts';

/** Finding an agent's program, starting it and talking to it over ACP, for a session or only to look at it. */

/** How long the login shell may take to say what PATH is before Trivium's own is used. */
const SHELL_TIMEOUT_MS = 5000;
/** How long an agent may take to answer first. npx and uvx may download it before that. */
const START_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 180_000;
/** How long an agent has to end by itself when it is stopped. */
const STOP_MS = 3000;
/** How much of what an agent writes to its log is kept, to say why it stopped. */
const KEEP_LOG = 4096;

/** ACP's code for a request that needs the user signed in. */
const AUTH_REQUIRED = -32000;

export const needsSignIn = (error: unknown): boolean =>
  error instanceof RequestError && error.code === AUTH_REQUIRED;

let loginPath: Promise<string | undefined> | undefined;

/** PATH as the user's login shell sets it. An app opened from the Dock starts with a much shorter one. */
function shellPath(): Promise<string | undefined> {
  return (loginPath ??= new Promise(resolve => {
    if (process.platform === 'win32') {
      resolve(undefined);
      return;
    }
    // A profile may print things of its own, so the value goes between marks.
    const mark = '__TRIVIUM_PATH__';
    const child = execFile(
      terminalShell(process.platform, process.env).file,
      ['-ilc', `printf '%s' "${mark}$PATH${mark}"`],
      {timeout: SHELL_TIMEOUT_MS, env: terminalEnv(process.env)},
      (_error, stdout) => resolve(stdout.split(mark)[1] || undefined),
    );
    child.stdin?.end();
  }));
}

/** What an agent's program starts with: Trivium's environment, with the PATH a terminal has. */
export async function agentEnvironment(): Promise<Record<string, string>> {
  const env = terminalEnv(process.env);
  // It has pipes, not a terminal, to write to.
  delete env.TERM;
  delete env.COLORTERM;
  delete env.TERM_PROGRAM;
  const path = await shellPath();
  return path ? {...env, PATH: path} : env;
}

/** Where a program is: at its path, or on PATH, where Windows also looks for the endings of what it can run. */
export function findProgram(
  command: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): string | undefined {
  const windows = platform === 'win32';
  const endings =
    windows && !/\.(?:exe|cmd|bat|com)$/i.test(command)
      ? ['.exe', '.cmd', '.bat', '.com']
      : [''];
  for (const ending of endings) {
    const file = `${command}${ending}`;
    const found = (windows ? /[\\/]/ : /\//).test(command)
      ? exists(file)
        ? file
        : undefined
      : onPath(file, env, exists, windows ? win32 : posix);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** One argument for the command prompt, which splits and expands what isn't quoted and escaped. */
const promptArgument = (value: string): string =>
  `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`.replace(
    /[()\][%!^"`<>&|;, *?]/g,
    '^$&',
  );

/** A program ready to start. */
export interface Launch {
  file: string;
  args: string[];
  env: Record<string, string>;
  /** On Windows, the arguments are a command line written out already. */
  verbatim: boolean;
}

/** A .cmd or .bat, such as npx on Windows, runs only through the command prompt. */
export function programLaunch(
  file: string,
  args: string[],
  env: Record<string, string>,
  platform: NodeJS.Platform = process.platform,
): Launch {
  return platform === 'win32' && /\.(?:cmd|bat)$/i.test(file)
    ? {
        file: env.ComSpec ?? 'cmd.exe',
        args: [
          '/d',
          '/s',
          '/c',
          `"${[file, ...args].map(promptArgument).join(' ')}"`,
        ],
        env,
        verbatim: true,
      }
    : {file, args, env, verbatim: false};
}

const inHome = (word: string): string =>
  word.startsWith('~/') ? join(homedir(), word.slice(2)) : word;

function missing(command: string): Error {
  switch (command) {
    case 'npx':
      return new Error(t("It needs Node.js, which isn't on this computer."));
    case 'uvx':
      return new Error(t("It needs uv, which isn't on this computer."));
    default:
      return new Error(t("{command} isn't on this computer.", {command}));
  }
}

/** What starts an agent: its command, with the variables the registry and the user set, and any added for signing in. */
export async function agentLaunch(
  agent: Pick<AgentConfig, 'command' | 'args' | 'env' | 'registryEnv'>,
  added: {args: string[]; env: Record<string, string>} = {args: [], env: {}},
  environment: () => Promise<Record<string, string>> = agentEnvironment,
): Promise<Launch> {
  const env = {...(await environment()), ...agent.registryEnv};
  for (const [name, value] of Object.entries(agent.env)) {
    env[name] = await resolveKey(value, env);
  }
  const command = inHome(agent.command);
  // Trivium runs a bare `node` itself where there is none.
  const file =
    findProgram(command, env) ?? (command === 'node' ? command : undefined);
  if (!file) {
    throw missing(command);
  }
  return programLaunch(file, [...agent.args.map(inHome), ...added.args], {
    ...env,
    ...added.env,
  });
}

/** What an agent asks and tells while it runs. */
export interface AgentHandlers {
  update: (notification: SessionNotification) => void;
  permission: (
    request: RequestPermissionRequest,
    signal: AbortSignal,
  ) => Promise<RequestPermissionResponse>;
}

/** A running agent. */
export interface AgentLink {
  agent: ClientContext;
  info: InitializeResponse;
  /** Aborts once the agent has stopped, whoever stopped it. */
  signal: AbortSignal;
  /** Ends the agent and everything it started; `now` doesn't give it time to finish. */
  stop: (now?: boolean) => void;
  /** Says what went wrong with a request, with what the agent wrote if it stopped. */
  explain: (error: unknown) => Promise<Error>;
}

/** What a program prints, as the stream the protocol library reads. */
function outputStream(output: Readable): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      output.on('data', (chunk: Buffer) => controller.enqueue(chunk));
      output.once('end', () => controller.close());
      output.once('error', error => controller.error(error));
    },
    cancel() {
      output.destroy();
    },
  });
}

/** What a failed request says. Agents often put the reason in the error's data and only "Internal error" in its message. */
function requestMessage(error: RequestError): string {
  const {data} = error;
  const detail =
    typeof data === 'object' && data !== null
      ? 'details' in data
        ? data.details
        : 'message' in data
          ? data.message
          : undefined
      : data;
  return typeof detail === 'string' && detail.trim()
    ? detail.trim()
    : error.message;
}

/** Waits for an answer this long, then gives up with `message`. */
export async function within<T>(
  answer: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  const timer = new AbortController();
  try {
    return await Promise.race([
      answer,
      sleep(ms, undefined, {signal: timer.signal}).then(() => {
        throw new Error(message);
      }),
    ]);
  } finally {
    timer.abort();
  }
}

/**
 * Starts an agent in `cwd` and agrees on the protocol with it. Rejects with what the agent said when it doesn't start.
 * It ends at once when `quit` aborts.
 */
export async function startAgent(
  launch: Launch,
  cwd: string,
  options: {version: string; handlers: AgentHandlers; quit?: AbortSignal},
): Promise<AgentLink> {
  const {handlers, quit} = options;
  quit?.throwIfAborted();
  const child = spawn(launch.file, launch.args, {
    cwd,
    env: launch.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    windowsVerbatimArguments: launch.verbatim,
    // A process group of its own, so what the agent starts ends with it.
    detached: process.platform !== 'win32',
  });
  let log = '';
  let failure: Error | undefined;
  let stopped = false;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (text: string) => {
    log = `${log}${text}`.slice(-KEEP_LOG);
  });
  child.stdin.on('error', () => {});
  const exited = new Promise<void>(resolve => {
    child.once('error', error => {
      failure = error;
      resolve();
    });
    child.once('close', () => resolve());
  });
  const connection = client({name: 'Trivium'})
    .onNotification(methods.client.session.update, ({params}) =>
      handlers.update(params),
    )
    .onRequest(methods.client.session.requestPermission, ({params, signal}) =>
      handlers.permission(params, signal),
    )
    .connect(
      ndJsonStream(Writable.toWeb(child.stdin), outputStream(child.stdout)),
    );

  const kill = () => {
    if (child.pid !== undefined && child.exitCode === null) {
      killTree(child.pid);
    }
  };
  const stop = (now = false) => {
    if (now || process.platform === 'win32') {
      kill();
    }
    if (stopped) {
      return;
    }
    stopped = true;
    connection.close();
    child.stdin.end();
    try {
      if (child.pid !== undefined && process.platform !== 'win32') {
        process.kill(-child.pid, 'SIGTERM');
      }
    } catch {
      // Already gone.
    }
    const timer = setTimeout(kill, STOP_MS);
    void exited.then(() => clearTimeout(timer));
  };
  const quitNow = () => stop(true);
  quit?.addEventListener('abort', quitNow, {once: true});
  void exited.then(() => {
    quit?.removeEventListener('abort', quitNow);
    connection.close();
  });

  const explain = async (error: unknown): Promise<Error> => {
    if (error instanceof RequestError) {
      return new Error(requestMessage(error));
    }
    // A connection breaks a moment before the program that held it is known to have ended.
    await Promise.race([exited, sleep(1000)]);
    if (failure) {
      return failure;
    }
    if (child.exitCode === null && child.signalCode === null) {
      return error instanceof Error ? error : new Error(String(error));
    }
    // The reason stands above the stack that Node prints with it.
    const said = log
      .split('\n')
      .filter(line => line.trim() && !/^\s+at /.test(line))
      .slice(-6)
      .join('\n')
      .trim();
    return new Error(
      said ||
        t('It stopped with code {code}.', {
          code: child.exitCode ?? child.signalCode ?? '',
        }),
    );
  };

  const timeout = /(?:^|[\\/])(?:npx|uvx)(?:\.\w+)?$/i.test(launch.file)
    ? DOWNLOAD_TIMEOUT_MS
    : START_TIMEOUT_MS;
  try {
    const info = await within(
      connection.agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: {
          name: 'trivium',
          title: 'Trivium',
          version: options.version,
        },
        // Trivium signs in through a terminal. It leaves files and commands to the agent.
        clientCapabilities: {auth: {terminal: true}},
      }),
      timeout,
      t("It didn't answer within {seconds} seconds.", {
        seconds: timeout / 1000,
      }),
    );
    if (info.protocolVersion !== PROTOCOL_VERSION) {
      throw new Error(
        t('It speaks version {version} of ACP, which Trivium does not.', {
          version: info.protocolVersion,
        }),
      );
    }
    return {
      agent: connection.agent,
      info,
      signal: connection.signal,
      stop,
      explain,
    };
  } catch (error) {
    const reason = await explain(error);
    stop(true);
    throw reason;
  }
}
