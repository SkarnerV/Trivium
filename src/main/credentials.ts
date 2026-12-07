import {execFile} from 'node:child_process';
import {join} from 'node:path';
import type {
  CredentialSite,
  CredentialSiteField,
  CredentialSource,
  CredentialVariable,
} from '../shared/protocol.ts';
import {canHoldCredential, isReservedVariable} from '../shared/credentials.ts';
import {t} from '../shared/i18n.ts';
import {isLocalUrl} from './browser-input.ts';

/** Shorter values are left in tool output: replacing every "ab" would garble it, and no real secret is that short. */
const SHORTEST_REDACTED = 4;

/**
 * Whether a page at `url` is one a site's values may be typed into. A domain such as `example.com` covers itself and
 * its subdomains on any port; `localhost:5173` covers that host and port only. A regular expression is tested against
 * the whole address. Either way pages must be https, or http on this computer, so a value never crosses the network in
 * the clear.
 */
export function matchesSite(
  url: string,
  site: Pick<CredentialSite, 'match' | 'pattern'>,
): boolean {
  let page: URL;
  try {
    page = new URL(url);
  } catch {
    return false;
  }
  const secure =
    page.protocol === 'https:' ||
    (page.protocol === 'http:' && isLocalUrl(url));
  if (!secure) {
    return false;
  }
  if (site.match === 'regex') {
    try {
      return new RegExp(site.pattern).test(url);
    } catch {
      return false;
    }
  }
  let host: URL;
  try {
    host = new URL(`https://${site.pattern.trim().toLowerCase()}`);
  } catch {
    return false;
  }
  if (!host.hostname) {
    return false;
  }
  if (host.port) {
    return page.host === host.host;
  }
  return (
    page.hostname === host.hostname ||
    page.hostname.endsWith(`.${host.hostname}`)
  );
}

/** What the agent may fill in on a page: each key once, from the first site that has a value for it. */
export interface PageField extends CredentialSiteField {
  site: CredentialSite;
}

/** The user's and the computer's saved environment variables, where the system keeps them. */
export interface SavedEnvironment {
  /** The values of these names, the user's and the computer's apart. */
  read(names: string[]): Promise<{
    user: Map<string, string>;
    system: Map<string, string>;
  }>;
  /** Sets the user's variable, for every program started from now on. */
  write(name: string, value: string): Promise<void>;
}

/**
 * The values behind the sign-ins in Settings. Each variable is taken out of Trivium's own environment once read, so no
 * shell, terminal or process Trivium starts can print it: the model only ever gets a field filled, never a value.
 * Where the system keeps saved variables (Windows), they are read again before each use, so a change made elsewhere
 * applies without a restart; the user's win over the computer's, as they do in Windows, and both over what Trivium
 * started with.
 */
export class CredentialStore {
  /** What each variable held in the environment Trivium started with. */
  private readonly launch = new Map<string, string>();
  private user = new Map<string, string>();
  private system = new Map<string, string>();
  /** Whether the saved variables were read, so a variable missing from them is known not to be the computer's. */
  private readSaved = false;
  /** Every value ever read, so a value changed since still never reaches the model. */
  private readonly seen = new Set<string>();
  private readonly env: NodeJS.ProcessEnv;
  private readonly saved?: SavedEnvironment;
  private sites: CredentialSite[] = [];

  constructor(env: NodeJS.ProcessEnv, saved?: SavedEnvironment) {
    this.env = env;
    this.saved = saved;
  }

  /** Takes the sites from Settings, moving any variable they name out of the environment. */
  capture(sites: CredentialSite[]): void {
    this.sites = sites;
    for (const name of this.names()) {
      this.take(name);
    }
  }

  /** Reads the saved variables again. A failure keeps what was read before. */
  async refresh(names: string[] = this.names()): Promise<void> {
    const wanted = names.filter(canHoldCredential);
    if (!this.saved || wanted.length === 0) {
      return;
    }
    try {
      const read = await this.saved.read(wanted);
      for (const name of wanted) {
        this.user.delete(name);
        this.system.delete(name);
      }
      this.user = new Map([...this.user, ...read.user]);
      this.system = new Map([...this.system, ...read.system]);
      this.readSaved = true;
      for (const value of [...read.user.values(), ...read.system.values()]) {
        this.seen.add(value);
      }
    } catch (error) {
      console.warn('Could not read the saved environment variables', error);
    }
  }

  /** The variables with these names as Settings shows them, values included: Settings is the user's own window. */
  variables(names: string[]): CredentialVariable[] {
    return names.map(name => {
      if (!canHoldCredential(name)) {
        return {name, editable: false};
      }
      // A name typed in Settings before it is saved is read where it is, and taken once saved.
      const launch = this.launch.get(name) ?? this.env[name];
      const found = this.lookup(name, launch);
      return {
        name,
        value: found?.value,
        source: found?.source,
        editable:
          this.saved !== undefined &&
          this.readSaved &&
          found?.source !== 'system',
      };
    });
  }

  /** Saves values to the user's environment variables. A computer's variable is never changed. */
  async set(values: Record<string, string>): Promise<void> {
    const saved = this.saved;
    if (!saved) {
      throw new Error(
        t(
          "Trivium can't save environment variables on this system. Set them where your shell reads them, then restart Trivium.",
        ),
      );
    }
    const names = Object.keys(values);
    await this.refresh(names);
    for (const name of names) {
      if (isReservedVariable(name)) {
        throw new Error(
          t(
            "Programs need {name} to run, so it can't hold a sign-in. Name a variable of your own.",
            {name},
          ),
        );
      }
      const [variable] = this.variables([name]);
      if (!variable?.editable) {
        throw new Error(
          t(
            '{name} is a system variable, set for everyone on this computer, so Trivium leaves it as it is.',
            {name},
          ),
        );
      }
    }
    for (const [name, value] of Object.entries(values)) {
      await saved.write(name, value);
      this.user.set(name, value);
      this.seen.add(value);
    }
  }

  /** What the agent may fill in on a page. Regex sites come first, then domains, the most specific first. */
  fieldsFor(url: string): PageField[] {
    const sites = this.sites
      .filter(site => matchesSite(url, site))
      .sort((a, b) => rank(b) - rank(a));
    const fields = new Map<string, PageField>();
    for (const site of sites) {
      for (const field of site.fields) {
        if (
          !fields.has(field.key) &&
          this.value(field.variable) !== undefined
        ) {
          fields.set(field.key, {...field, site});
        }
      }
    }
    return [...fields.values()];
  }

  /** A variable's value, by the order Windows gives them. */
  value(name: string): string | undefined {
    return this.lookup(name, this.launch.get(name))?.value;
  }

  /** The text with every value in it replaced, for anything a page shows the model. */
  redact(text: string): string {
    let redacted = text;
    for (const value of this.seen) {
      if (value.length >= SHORTEST_REDACTED) {
        redacted = redacted.replaceAll(value, '[credential]');
      }
    }
    return redacted;
  }

  private names(): string[] {
    return [
      ...new Set(
        this.sites.flatMap(site => site.fields.map(field => field.variable)),
      ),
    ].filter(canHoldCredential);
  }

  private take(name: string): void {
    const value = this.env[name];
    if (value) {
      this.launch.set(name, value);
      this.seen.add(value);
    }
    delete this.env[name];
  }

  private lookup(
    name: string,
    launch: string | undefined,
  ): {value: string; source: CredentialSource} | undefined {
    const user = this.user.get(name);
    if (user) {
      return {value: user, source: 'user'};
    }
    const system = this.system.get(name);
    if (system) {
      return {value: system, source: 'system'};
    }
    // Read without the saved variables, a value Trivium started with may still be the computer's.
    if (launch) {
      return {value: launch, source: 'launch'};
    }
    return undefined;
  }
}

/** Regex sites name pages on purpose, so they come before domains; a longer domain is more specific. */
function rank(site: CredentialSite): number {
  return site.match === 'regex'
    ? Number.MAX_SAFE_INTEGER
    : site.pattern.trim().length;
}

/** Windows keeps saved environment variables in the registry; elsewhere there is no one place, so none is read. */
export function savedEnvironment(): SavedEnvironment | undefined {
  return process.platform === 'win32' ? windowsEnvironment : undefined;
}

/**
 * Windows PowerShell reads and writes them through .NET, which also tells running programs that the environment
 * changed. Names and values pass through standard input and output as ASCII (JSON escapes and base64), never as
 * arguments other processes could see, and unharmed by the console's code page.
 */
const READ_SCRIPT =
  '$names = ([Console]::In.ReadToEnd() | ConvertFrom-Json); $out = @{user = @{}; system = @{}}; ' +
  'foreach ($n in $names) { ' +
  "$u = [Environment]::GetEnvironmentVariable($n, 'User'); if ($u) { $out.user[$n] = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($u)) }; " +
  "$m = [Environment]::GetEnvironmentVariable($n, 'Machine'); if ($m) { $out.system[$n] = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($m)) } }; " +
  '$out | ConvertTo-Json -Compress';

const WRITE_SCRIPT =
  '$v = ([Console]::In.ReadToEnd() | ConvertFrom-Json); ' +
  "[Environment]::SetEnvironmentVariable($v.name, $v.value, 'User')";

const windowsEnvironment: SavedEnvironment = {
  async read(names) {
    const out = await powershell(READ_SCRIPT, names);
    const parsed: unknown = JSON.parse(out);
    return {user: decoded(parsed, 'user'), system: decoded(parsed, 'system')};
  },
  async write(name, value) {
    if (!canHoldCredential(name)) {
      throw new Error(`${name} isn't a variable name.`);
    }
    await powershell(WRITE_SCRIPT, {name, value});
  },
};

function decoded(
  parsed: unknown,
  scope: 'user' | 'system',
): Map<string, string> {
  const values = new Map<string, string>();
  if (typeof parsed !== 'object' || parsed === null || !(scope in parsed)) {
    return values;
  }
  const entries: unknown = Reflect.get(parsed, scope);
  if (typeof entries !== 'object' || entries === null) {
    return values;
  }
  for (const [name, encoded] of Object.entries(entries)) {
    if (typeof encoded === 'string') {
      values.set(name, Buffer.from(encoded, 'base64').toString('utf8'));
    }
  }
  return values;
}

/** JSON with every character past ASCII escaped, which Windows PowerShell reads the same in any code page. */
function asciiJson(input: unknown): string {
  return JSON.stringify(input).replace(
    /[\u007f-\uffff]/g,
    char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function powershell(script: string, input: unknown): Promise<string> {
  const file = join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {windowsHide: true, timeout: 30_000},
      (error, stdout) => {
        if (error) {
          reject(new Error(error.message));
        } else {
          resolve(stdout);
        }
      },
    );
    child.stdin?.end(asciiJson(input));
  });
}
