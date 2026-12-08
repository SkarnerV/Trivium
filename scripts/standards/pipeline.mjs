import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {build} from 'esbuild';
import {bundles} from '../bundles.mjs';
import {baseFile} from './git.mjs';
import {checkNode} from './setup.mjs';
import {typecheck} from './typecheck.mjs';
import {checkCss} from './ui/css-freeze.mjs';

/** @type {{repo:string, base:string, files:string[], changed:string[], full:boolean, only?:string, push:boolean}} */
const {repo, base, files, changed, full, only, push} = JSON.parse(
  readFileSync(0, 'utf8'),
);
const root = process.cwd();
const dirty = new Set(changed);
/** @param {string} file */
const json = file => JSON.parse(readFileSync(file, 'utf8'));
/** @param {string[]} args */
function node(...args) {
  const result = spawnSync(process.execPath, args, {stdio: 'inherit'});
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(args[0] + ' failed');
  }
}

function dependencies() {
  const pkg = json('package.json');
  const lock = json('package-lock.json').packages;
  for (const group of ['dependencies', 'devDependencies']) {
    if (!isDeepStrictEqual(pkg[group], lock[''][group])) {
      throw new Error(
        'package-lock.json:1:1 lockfile Dependency specifications differ from package.json.',
      );
    }
    for (const name of Object.keys(pkg[group])) {
      const dir = 'node_modules/' + name;
      const version = lock[dir]?.version;
      const spec = pkg[group][name];
      if (
        (/^\d+\.\d+\.\d+(?:[-+].*)?$/.test(spec) && spec !== version) ||
        json(join(dir, 'package.json')).version !== version
      ) {
        throw new Error(
          'package-lock.json:1:1 dependencies Run npm ci to install the locked ' +
            name +
            '.',
        );
      }
    }
  }
}

const FORMAT = 'scripts/standards/legacy-format-files.json';
const BASELINES = [
  'eslint-suppressions.json',
  'design/tokens/contrast.exceptions.json',
  FORMAT,
  'scripts/standards/ui/legacy-ui-files.json',
  'scripts/standards/ui/legacy-classes.json',
  'scripts/standards/ui/css-allowlist.json',
];

/** @param {string} file @param {string} detail */
function growth(file, detail) {
  throw new Error(
    file + ':1:1 shrink-only Baseline grew or weakened at ' + detail,
  );
}
function baselines() {
  for (const file of BASELINES) {
    const next = json(file);
    const previous = baseFile(repo, base, file);
    if (previous === undefined) {
      continue;
    }
    const old = JSON.parse(previous);
    if (file === 'eslint-suppressions.json') {
      for (const path of Object.keys(next)) {
        if (!Object.hasOwn(old, path)) {
          growth(file, path);
        }
        for (const rule of Object.keys(next[path])) {
          const count = next[path][rule].count;
          if (
            !old[path][rule] ||
            !Number.isSafeInteger(count) ||
            count < 1 ||
            count > old[path][rule].count
          ) {
            growth(file, path + ' ' + rule);
          }
        }
      }
    } else if (file.endsWith('exceptions.json')) {
      for (const entry of next.exceptions) {
        const match = old.exceptions.find(
          /** @param {{id:string}} prior */ prior => prior.id === entry.id,
        );
        if (!match || entry.ratio < match.ratio) {
          growth(file, entry.id);
        }
      }
    } else {
      const key = file.endsWith('classes.json') ? 'classes' : 'files';
      const allowed = new Set(old[key]);
      const entries = next[key];
      if (new Set(entries).size !== entries.length) {
        growth(file, 'duplicate entry');
      }
      for (const entry of entries) {
        if (!allowed.has(entry)) {
          growth(file, entry);
        }
      }
    }
  }
}

/** Keep commands below the Windows CreateProcess argument limit.
 * @param {string[]} targets */
function* batches(targets) {
  let size = 0;
  let batch = [];
  for (const file of targets) {
    if (size + file.length > 18000) {
      yield batch;
      batch = [];
      size = 0;
    }
    batch.push(file);
    size += file.length + 3;
  }
  if (batch.length) {
    yield batch;
  }
}
function format() {
  const debt = new Set(json(FORMAT).files);
  for (const batch of batches(
    files.filter(file => !debt.has(file) || dirty.has(file)),
  )) {
    node(
      'node_modules/prettier/bin/prettier.cjs',
      '--check',
      '--ignore-unknown',
      '--',
      ...batch,
    );
  }
}
function lint() {
  const fanout = changed.some(
    f =>
      f.startsWith('design/tokens/') ||
      /\.css$/i.test(f) ||
      f === 'src/renderer/ui/style-vars.json',
  );
  const targets = full
    ? ['.']
    : files.filter(
        f =>
          /\.(?:[cm]?js|tsx?)$/.test(f) &&
          (dirty.has(f) || (fanout && f.startsWith('src/renderer/'))),
      );
  const established =
    baseFile(repo, base, 'eslint-suppressions.json') !== undefined;
  for (const batch of batches(targets)) {
    const result = spawnSync(
      process.execPath,
      [
        // Type-aware lint of the whole tree passes the default heap on macOS runners.
        '--max-old-space-size=4096',
        'node_modules/eslint/bin/eslint.js',
        '--max-warnings=0',
        '--format',
        './scripts/standards/eslint/report.mjs',
        '--',
        ...batch,
      ],
      {
        encoding: 'utf8',
        input: JSON.stringify({
          repo,
          base,
          changed: established ? changed : [],
        }),
        stdio: ['pipe', 'pipe', 'inherit'],
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    if (result.error) {
      throw result.error;
    }
    if (result.stdout.trim() || result.status !== 0) {
      throw new Error(result.stdout.trim() || 'ESLint failed');
    }
  }
}

try {
  checkNode();
  dependencies();
  baselines();
  if (only === 'format') {
    format();
  } else {
    node('scripts/standards/ui/tokens.mjs', '--check');
    checkCss(root, repo, base, files);
    node(
      'node_modules/stylelint/bin/stylelint.mjs',
      'src/renderer/styles/**/*.css',
      '--max-warnings=0',
      '--ignore-disables',
      '--formatter',
      'unix',
    );
    lint();
    format();
    if (await typecheck(root, files)) {
      throw new Error('TypeScript check failed');
    }
    await build(bundles.styles);
    node('scripts/standards/ui/collisions.mjs');
    node(
      '--experimental-strip-types',
      '--test',
      'scripts/i18n.test.ts',
      'scripts/ui-tokens.test.ts',
      'scripts/ui-css-freeze.test.mjs',
      'scripts/styles-bundle.test.mjs',
    );
    if (push) {
      for (const script of ['test', 'build']) {
        const result = spawnSync(
          process.platform === 'win32' ? 'npm.cmd' : 'npm',
          ['run', script],
          {stdio: 'inherit', shell: process.platform === 'win32'},
        );
        if (result.status !== 0) {
          throw new Error('npm run ' + script + ' failed');
        }
      }
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
