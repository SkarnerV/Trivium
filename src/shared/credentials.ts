import type {CredentialSite} from './protocol.ts';

/** The environment variable names Trivium reads and writes: a letter or underscore, then letters, digits and underscores. */
export function isVariableName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

/**
 * Variables that Windows, the shell or the programs Trivium starts rely on. Trivium takes a sign-in's variable out
 * of its environment and hides its value in everything the agent reads, so naming one of these would break every
 * terminal, or hide the user's own name in every path.
 */
const RESERVED = new Set([
  'APPDATA',
  'COMMONPROGRAMFILES',
  'COMPUTERNAME',
  'COMSPEC',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LOCALAPPDATA',
  'LOGNAME',
  'NODE_OPTIONS',
  'NUMBER_OF_PROCESSORS',
  'OS',
  'PATH',
  'PATHEXT',
  'PROCESSOR_ARCHITECTURE',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PSMODULEPATH',
  'PUBLIC',
  'PWD',
  'SHELL',
  'SYSTEMDRIVE',
  'SYSTEMROOT',
  'TEMP',
  'TERM',
  'TMP',
  'TMPDIR',
  'USER',
  'USERDOMAIN',
  'USERNAME',
  'USERPROFILE',
  'WINDIR',
]);

/** Whether programs need this variable to run, in any case, as Windows ignores case in variable names. */
export function isReservedVariable(name: string): boolean {
  return RESERVED.has(name.toUpperCase());
}

/** A name that can hold a sign-in: a variable name that programs don't need for themselves. */
export function canHoldCredential(name: string): boolean {
  return isVariableName(name) && !isReservedVariable(name);
}

/** A host such as example.com, or a host and port such as localhost:5173: no scheme, path or spaces. */
function isHost(pattern: string): boolean {
  return (
    /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(pattern) && /[A-Za-z0-9]/.test(pattern)
  );
}

export function isRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/** What stops a site being saved, by where it shows. */
export interface SiteProblems {
  pattern?: 'empty' | 'host' | 'regex' | 'taken';
  /** By field index. */
  keys: Map<number, 'empty' | 'taken'>;
  variables: Map<number, 'invalid' | 'reserved'>;
  noFields: boolean;
}

export function siteProblems(
  site: CredentialSite,
  others: CredentialSite[],
): SiteProblems {
  const pattern = site.pattern.trim();
  const problems: SiteProblems = {
    keys: new Map(),
    variables: new Map(),
    noFields: site.fields.length === 0,
  };
  if (!pattern) {
    problems.pattern = 'empty';
  } else if (site.match === 'domain' && !isHost(pattern)) {
    problems.pattern = 'host';
  } else if (site.match === 'regex' && !isRegex(pattern)) {
    problems.pattern = 'regex';
  } else if (
    others.some(
      other =>
        other.match === site.match &&
        other.pattern.trim().toLowerCase() === pattern.toLowerCase(),
    )
  ) {
    problems.pattern = 'taken';
  }
  const seen = new Set<string>();
  site.fields.forEach((field, index) => {
    const key = field.key.trim();
    if (!key) {
      problems.keys.set(index, 'empty');
    } else if (seen.has(key)) {
      problems.keys.set(index, 'taken');
    }
    seen.add(key);
    const variable = field.variable.trim();
    if (!isVariableName(variable)) {
      problems.variables.set(index, 'invalid');
    } else if (isReservedVariable(variable)) {
      problems.variables.set(index, 'reserved');
    }
  });
  return problems;
}

export function hasProblems(problems: SiteProblems): boolean {
  return (
    problems.pattern !== undefined ||
    problems.keys.size > 0 ||
    problems.variables.size > 0 ||
    problems.noFields
  );
}
