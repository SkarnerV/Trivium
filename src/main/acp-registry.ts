import {execFile} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {
  chmod,
  mkdir,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {promisify} from 'node:util';
import {t} from '../shared/i18n.ts';
import {type Fetch, saveDownload} from './download.ts';
import {isInside} from './reader.ts';

/**
 * The ACP Registry, an open list of agents with each one's name, logo, version and how to run it. Trivium keeps the
 * last copy it read, so the list still opens offline, and checks every field before using it.
 */

const URL_OF_REGISTRY =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';

/** How old the saved copy may be when someone opens the list. The registry is rebuilt every hour. */
const FRESH_MS = 60 * 60_000;
const REGISTRY_TIMEOUT_MS = 20_000;
/** A logo that takes longer than this is left out rather than holding up the list. */
const LOGO_TIMEOUT_MS = 5000;
const MAX_LOGO = 64 * 1024;

const run = promisify(execFile);

/** How an agent runs on this computer: a build to download, or a package that npx or uvx downloads as it starts. */
export type Distribution = {args: string[]; env: Record<string, string>} & (
  | {kind: 'binary'; archive: string; sha256?: string; program: string}
  | {kind: 'npx' | 'uvx'; package: string}
);

export interface RegistryEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  icon?: string;
  distribution: Distribution;
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string');
const isStringRecord = (value: unknown): value is Record<string, string> =>
  isRecord(value) &&
  Object.values(value).every(item => typeof item === 'string');
const isHttps = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^https:\/\//i.test(value) &&
  URL.canParse(value);
const matches = (value: unknown, pattern: RegExp): value is string =>
  typeof value === 'string' && pattern.test(value);

const OS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'darwin',
  linux: 'linux',
  win32: 'windows',
};
const ARCH: Record<string, string> = {arm64: 'aarch64', x64: 'x86_64'};

const ARCHIVE = /\.(zip|tar\.gz|tgz|tar\.bz2|tbz2)$/i;
const INSTALLER = /\.(dmg|pkg|deb|rpm|msi|appimage)$/i;

/** A file inside the agent's folder, as "bin/agent", or undefined for a path that would leave it. */
function insidePath(cmd: unknown): string | undefined {
  if (typeof cmd !== 'string') {
    return undefined;
  }
  const parts = cmd.replaceAll('\\', '/').replace(/^\.\//, '').split('/');
  return parts.every(part => part && part !== '.' && part !== '..') &&
    !cmd.includes(':')
    ? parts.join('/')
    : undefined;
}

function readBuild(build: unknown): Distribution | undefined {
  if (!isRecord(build)) {
    return undefined;
  }
  const {archive, sha256, args = [], env = {}} = build;
  const program = insidePath(build.cmd);
  if (
    !program ||
    !isHttps(archive) ||
    INSTALLER.test(new URL(archive).pathname) ||
    !isStrings(args) ||
    !isStringRecord(env) ||
    (sha256 !== undefined && !matches(sha256, /^[0-9a-f]{64}$/i))
  ) {
    return undefined;
  }
  return {kind: 'binary', archive, sha256, program, args, env};
}

/** A package with the version pinned, so it runs what the registry lists and its name can't be read as an option. */
const PACKAGE = {
  npx: /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*@\d[\w.+-]*$/i,
  uvx: /^[a-z0-9][\w.-]*(?:==|@)\d[\w.+-]*$/i,
};

function readPackage(
  kind: 'npx' | 'uvx',
  listed: unknown,
): Distribution | undefined {
  if (!isRecord(listed)) {
    return undefined;
  }
  const {package: name, args = [], env = {}} = listed;
  return matches(name, PACKAGE[kind]) && isStrings(args) && isStringRecord(env)
    ? {kind, package: name, args, env}
    : undefined;
}

/** The registry's agents that this computer can run, each with the one way to run it here. */
export function readRegistry(
  raw: unknown,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): RegistryEntry[] {
  const listed: unknown[] =
    isRecord(raw) && Array.isArray(raw.agents) ? raw.agents : [];
  const entries = new Map<string, RegistryEntry>();
  for (const agent of listed) {
    if (!isRecord(agent) || !isRecord(agent.distribution)) {
      continue;
    }
    const {id, name, version, description, icon} = agent;
    const {binary, npx, uvx} = agent.distribution;
    const distribution =
      readBuild(
        isRecord(binary) ? binary[`${OS[platform]}-${ARCH[arch]}`] : undefined,
      ) ??
      readPackage('npx', npx) ??
      readPackage('uvx', uvx);
    // The id and the version name folders.
    if (
      distribution &&
      matches(id, /^[a-z0-9][a-z0-9_-]*$/i) &&
      matches(name, /\S/) &&
      matches(version, /^\d[\w.+-]*$/) &&
      !entries.has(id)
    ) {
      entries.set(id, {
        id,
        name,
        version,
        description: typeof description === 'string' ? description : '',
        icon: isHttps(icon) ? icon : undefined,
        distribution,
      });
    }
  }
  return [...entries.values()];
}

/** What Trivium keeps of the registry between starts. */
interface SavedRegistry {
  fetched: number;
  registry: unknown;
  /** Each agent's logo as SVG text, by its id. */
  logos: Record<string, string>;
}

export class AcpRegistry {
  private readonly dir: string;
  private readonly file: string;
  private readonly fetch: Fetch;
  private saved: SavedRegistry = {fetched: 0, registry: undefined, logos: {}};
  private refreshing?: Promise<void>;

  constructor(options: {
    /** Where the copy of the registry and the agents' downloads go, each agent's in a folder named by its id. */
    dir: string;
    fetch: Fetch;
  }) {
    this.dir = options.dir;
    this.file = join(options.dir, 'registry.json');
    this.fetch = options.fetch;
    try {
      const saved: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      if (
        isRecord(saved) &&
        typeof saved.fetched === 'number' &&
        isStringRecord(saved.logos)
      ) {
        this.saved = {
          fetched: saved.fetched,
          registry: saved.registry,
          logos: saved.logos,
        };
      }
    } catch {
      // Never read yet, or damaged: the next read replaces it.
    }
  }

  /** The agents in the saved copy, without asking anyone. */
  entries(): RegistryEntry[] {
    return readRegistry(this.saved.registry);
  }

  logo(id: string): string | undefined {
    return Object.hasOwn(this.saved.logos, id)
      ? this.saved.logos[id]
      : undefined;
  }

  /** The agents, read again when the saved copy is older than `maxAge`. Offline, that copy serves however old it is. */
  async list(maxAge = FRESH_MS): Promise<RegistryEntry[]> {
    const age = Date.now() - this.saved.fetched;
    if (age < 0 || age >= maxAge) {
      try {
        await (this.refreshing ??= this.refresh().finally(() => {
          this.refreshing = undefined;
        }));
      } catch (error) {
        if (!this.entries().length) {
          throw new Error(
            t("The ACP Registry can't be reached: {error}", {
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      }
    }
    return this.entries();
  }

  private async refresh(): Promise<void> {
    const response = await this.fetch(URL_OF_REGISTRY, {
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const registry: unknown = await response.json();
    const entries = readRegistry(registry);
    if (!entries.length) {
      throw new Error(t('It lists no agent this computer can run.'));
    }
    const logos = await Promise.all(
      entries.map(async ({id, icon}): Promise<[string, string]> => [
        id,
        (icon && (await this.fetchLogo(icon))) || this.logo(id) || '',
      ]),
    );
    this.saved = {
      fetched: Date.now(),
      registry,
      logos: Object.fromEntries(logos.filter(([, logo]) => logo)),
    };
    await mkdir(this.dir, {recursive: true});
    await writeFile(`${this.file}.tmp`, JSON.stringify(this.saved));
    await rename(`${this.file}.tmp`, this.file);
  }

  private async fetchLogo(url: string): Promise<string | undefined> {
    try {
      const response = await this.fetch(url, {
        signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
      });
      const svg = response.ok ? (await response.text()).trim() : '';
      return svg.length <= MAX_LOGO && /^<(\?xml|svg)[\s>]/.test(svg)
        ? svg
        : undefined;
    } catch {
      return undefined;
    }
  }

  /** Downloads an agent's build into a folder of its own, if it has one, and says how to start the agent. */
  async install(
    entry: RegistryEntry,
    signal?: AbortSignal,
  ): Promise<{command: string; args: string[]}> {
    const {distribution} = entry;
    switch (distribution.kind) {
      case 'npx':
        return {
          command: 'npx',
          args: ['-y', distribution.package, ...distribution.args],
        };
      case 'uvx':
        return {
          command: 'uvx',
          args: [distribution.package, ...distribution.args],
        };
      case 'binary': {
        const folder = join(this.dir, entry.id, entry.version);
        await rm(folder, {recursive: true, force: true});
        try {
          return {
            command: await this.unpack(distribution, folder, signal),
            args: distribution.args,
          };
        } catch (error) {
          await rm(folder, {recursive: true, force: true}).catch(() => {});
          throw error;
        }
      }
    }
  }

  /** Downloads and unpacks a build into `folder`, and returns its program's path. */
  private async unpack(
    build: Extract<Distribution, {kind: 'binary'}>,
    folder: string,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const program = join(folder, build.program);
    await mkdir(dirname(program), {recursive: true});
    const response = await this.fetch(build.archive, {signal});
    // A redirect must not lead to a plain connection either.
    if (response.url && !isHttps(response.url)) {
      throw new Error(t('The download is not served over HTTPS.'));
    }
    if (ARCHIVE.test(new URL(build.archive).pathname)) {
      const archive = `${folder}.download`;
      try {
        await saveDownload(response, archive, {sha256: build.sha256});
        // The system's own tar reads every format here, and refuses entries that would land outside the folder.
        await run(tarProgram(), ['-xf', archive, '-C', folder], {
          windowsHide: true,
          maxBuffer: 16 * 1024 * 1024,
          signal,
        });
      } finally {
        await rm(archive, {force: true}).catch(() => {});
      }
    } else {
      await saveDownload(response, program, {sha256: build.sha256});
    }
    // A link in the archive could still point the program somewhere else.
    if (
      !existsSync(program) ||
      !isInside(await realpath(folder), await realpath(program))
    ) {
      throw new Error(t('The download has no {file}.', {file: build.program}));
    }
    if (process.platform !== 'win32') {
      await chmod(program, 0o755);
    }
    return program;
  }

  /** Deletes an agent's downloads: all of them, or all but the version kept. */
  async remove(id: string, keep?: string): Promise<void> {
    const folder = join(this.dir, id);
    if (keep === undefined) {
      await rm(folder, {recursive: true, force: true});
      return;
    }
    const versions = await readdir(folder).catch(() => []);
    for (const version of versions.filter(name => name !== keep)) {
      await rm(join(folder, version), {recursive: true, force: true});
    }
  }
}

const tarProgram = (): string =>
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';
