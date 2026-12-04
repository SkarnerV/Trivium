import {execFileSync} from 'node:child_process';

/** @param {string} repo @param {string[]} args */
export function git(repo, ...args) {
  return execFileSync('git', ['--no-optional-locks', ...args], {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** @param {string} repo @param {string[]} args */
export function paths(repo, ...args) {
  return git(repo, ...args)
    .split('\0')
    .filter(Boolean);
}

/** Resolve once, including an explicit CI base. An invalid ref must fail.
 * @param {string} repo @param {string} ref */
export function revision(repo, ref) {
  return git(
    repo,
    'rev-parse',
    '--verify',
    '--end-of-options',
    ref + '^{commit}',
  ).trim();
}

/** @param {string} repo @param {string} sha @param {string} file */
export function baseFile(repo, sha, file) {
  if (!git(repo, 'ls-tree', '-z', sha, '--', file)) {
    return undefined;
  }
  return git(repo, 'show', sha + ':' + file);
}
