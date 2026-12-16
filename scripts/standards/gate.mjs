import {execFileSync} from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {isAbsolute, join, relative, resolve, sep} from 'node:path';
import {parseArgs} from 'node:util';
import {git, paths, revision} from './git.mjs';

const {values} = parseArgs({
  options: {
    index: {type: 'boolean'},
    'working-tree': {type: 'boolean'},
    ci: {type: 'boolean'},
    push: {type: 'boolean'},
    all: {type: 'boolean'},
    only: {type: 'string'},
    base: {type: 'string'},
  },
});
const repo = realpathSync(git('.', 'rev-parse', '--show-toplevel').trim());
const mode = ['index', 'working-tree', 'ci', 'push'].filter(
  key => values[/** @type {keyof typeof values} */ (key)],
);
if (
  mode.length > 1 ||
  (values.only && !['ui', 'format'].includes(values.only))
) {
  throw new Error('Invalid gate mode');
}
const ref = values.base || (values.ci && process.env.QUALITY_BASE) || 'HEAD';
const base = revision(repo, ref);
const staged = Boolean(values.index);
let snapshot;
try {
  let root = repo;
  if (staged) {
    snapshot = mkdtempSync(join(tmpdir(), 'trivium-index-'));
    root = join(snapshot, 'tree');
    mkdirSync(root);
    // Pin one complete index across inventory, diff and checkout. Git may
    // supply its own index for a partial commit or replace the index concurrently.
    const index = git(
      repo,
      'rev-parse',
      '--path-format=absolute',
      '--git-path',
      'index',
    ).trim();
    const copy = join(snapshot, 'index');
    copyFileSync(index, copy);
    process.env.GIT_INDEX_FILE = copy;
    git(
      repo,
      'checkout-index',
      '--all',
      '--ignore-skip-worktree-bits',
      '--prefix=' + resolve(root).split(sep).join('/') + '/',
    );
    for (const entry of paths(repo, 'ls-files', '--stage', '-z')) {
      if (entry.startsWith('160000 ')) {
        throw new Error(entry + ': snapshot cannot materialize a submodule');
      }
      if (entry.startsWith('120000 ')) {
        const file = entry.slice(entry.indexOf('\t') + 1);
        const target = relative(
          realpathSync(root),
          realpathSync(join(root, file)),
        );
        if (
          target === '..' ||
          target.startsWith('..' + sep) ||
          isAbsolute(target)
        ) {
          throw new Error(
            file + ':1:1 snapshot-link Link points outside the staged tree.',
          );
        }
      }
    }
    symlinkSync(
      realpathSync(join(repo, 'node_modules')),
      join(root, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  }
  const diff = paths(
    repo,
    'diff',
    ...(staged ? ['--cached'] : []),
    '--name-only',
    '--no-renames',
    '-z',
    base,
    '--',
  );
  const others = staged
    ? []
    : paths(repo, 'ls-files', '--others', '--exclude-standard', '-z');
  const changed = [...new Set([...diff, ...others])];
  const files = paths(repo, 'ls-files', '--cached', '-z').concat(others);
  const env = {...process.env};
  // A fresh node --test must execute even when Git was launched by a test.
  delete env.NODE_TEST_CONTEXT;
  // The snapshot is deliberately not a Git checkout. Base reads target the
  // original repo explicitly, and children must not inherit hook-local paths.
  for (const key of git(repo, 'rev-parse', '--local-env-vars')
    .trim()
    .split(/\r?\n/)) {
    delete env[key];
  }
  execFileSync(process.execPath, ['scripts/standards/pipeline.mjs'], {
    cwd: root,
    env,
    stdio: ['pipe', 'inherit', 'inherit'],
    input: JSON.stringify({
      repo,
      base,
      files: files.filter(f => existsSync(join(root, f))),
      changed,
      staged,
      full: !staged || Boolean(values.all),
      only: values.only,
      push: Boolean(values.push),
    }),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (snapshot) {
    // rmSync gives up at once on a folder Windows still holds, whatever maxRetries says; rm waits and tries again.
    await rm(snapshot, {recursive: true, force: true, maxRetries: 5});
  }
}
