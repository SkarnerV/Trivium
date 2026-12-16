import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import {git, paths} from './git.mjs';

const component = 'src/renderer/ui/GateSample.tsx';
const types = 'src/shared/gate-sample.ts';
/** @param {string} body */
const view = body =>
  'export function GateSample() {\n  return ' + body + ';\n}\n';
/** @param {string} classes */
const classes = classes => view('<span className="' + classes + '" />');
const correct =
  "import {t} from '../i18n.tsx';\n\n" +
  view('<span className="flex text-accent">{t(\'Save\')}</span>');
const legacy = 'src/renderer/styles/legacy.css';
const semantic = 'design/tokens/semantic.tokens.json';

/** Each rejected commit must identify the intended rule, not just fail.
 * @type {Array<[string,string,string,RegExp]>} */
const cases = [
  [
    'Google interface name',
    types,
    'export interface IFoo {\n  value: string;\n}\n',
    /naming-convention/,
  ],
  ['explicit any', types, 'export type Sample = any;\n', /no-explicit-any/],
  [
    'double assertion',
    types,
    'export const sample = 1 as unknown as string;\n',
    /no-double-assertion/,
  ],
  [
    'non-null assertion',
    types,
    'export const sample = (value?: string) => value!;\n',
    /no-non-null-assertion/,
  ],
  [
    'TS suppression',
    types,
    '// @ts-ignore\nexport const sample = 1;\n',
    /require-disable-reason|ban-ts-comment/,
  ],
  [
    'ESLint suppression',
    types,
    '/* eslint-disable */\nexport const sample = 1;\n',
    /require-disable-reason/,
  ],
  [
    'cross-layer import',
    component,
    "import 'node:fs';\n" + view('<span />'),
    /module-boundaries/,
  ],
  [
    'script type error',
    'scripts/gate-sample.test.ts',
    "export const sample: number = 'wrong';\n",
    /TS2322/,
  ],
  ['arbitrary color', component, classes('bg-[#fff]'), /no-restricted-classes/],
  [
    'arbitrary spacing',
    component,
    classes('p-[13px]'),
    /no-restricted-classes/,
  ],
  [
    'conflicting classes',
    component,
    classes('p-2 p-4'),
    /no-conflicting-classes/,
  ],
  [
    'Prettier Tailwind class order',
    'scripts/gate-classes.mjs',
    "import {cva} from 'class-variance-authority';\n\nexport const sample = cva('p-2 flex');\n",
    /gate-classes\.mjs[\s\S]*prettier/i,
  ],
  [
    'unknown utility',
    component,
    classes('bg-not-a-token'),
    /no-unknown-classes/,
  ],
  ['important', component, classes('!mt-2'), /no-restricted-classes/],
  [
    'unregistered variable',
    component,
    classes('bg-(--unregistered)'),
    /no-restricted-classes/,
  ],
  ['motion opt-in', component, classes('transition'), /no-restricted-classes/],
  [
    'legacy freeze',
    legacy,
    readFileSync(legacy, 'utf8') + '\n.extra { color: red; }\n',
    /css-freeze/,
  ],
  ['CSS inventory', 'src/renderer/extra.css', '.extra {}\n', /css-allowlist/],
  [
    'inline style',
    component,
    view("<span style={{color: 'red'}} />"),
    /no-inline-style/,
  ],
  [
    'untranslated JSX',
    component,
    view('<span>Hello world</span>'),
    /no-literal-string/,
  ],
  [
    'untranslated attribute',
    component,
    view('<span title="Hello world" />'),
    /no-literal-string/,
  ],
  [
    'missing translation',
    component,
    correct.replace("'Save'", "'Unlisted'"),
    /Unlisted/,
  ],
  [
    'keyboard access',
    component,
    view('<div onClick={() => undefined} />'),
    /jsx-a11y\/click-events-have-key-events/,
  ],
  [
    'contrast regression',
    semantic,
    readFileSync(semantic, 'utf8').replace(
      '{color.code.accent-text}',
      '{color.white}',
    ),
    /contrast: code:accent-text/,
  ],
  [
    'baseline growth',
    'scripts/standards/ui/css-allowlist.json',
    JSON.stringify({
      files: [
        ...JSON.parse(
          readFileSync('scripts/standards/ui/css-allowlist.json', 'utf8'),
        ).files,
        'extra.css',
      ],
    }),
    /shrink-only/,
  ],
  [
    'format touched legacy',
    'CHANGELOG.md',
    readFileSync('CHANGELOG.md', 'utf8') + '\n#    Unformatted heading\n',
    /prettier/i,
  ],
  [
    'reused legacy suppression',
    'src/main/browser.ts',
    readFileSync('src/main/browser.ts', 'utf8').replace(
      'let result: any;',
      'let result: unknown;',
    ) + '\nexport type ExtraDebt = any;\n',
    /no-explicit-any/,
  ],
  ['partial staging', types, 'export type Staged = any;\n', /no-explicit-any/],
];

/** @param {string} repo */
function worktreeHash(repo) {
  const hash = createHash('sha256');
  for (const file of paths(
    repo,
    'ls-files',
    '-co',
    '--exclude-standard',
    '-z',
  ).sort()) {
    hash.update(file + '\0');
    hash.update(readFileSync(join(repo, file)));
  }
  return hash.digest('hex');
}

test('Husky commits validate the staged tree', async t => {
  const repo = mkdtempSync(join(tmpdir(), 'trivium-gate-e2e-'));
  const env = {...process.env};
  for (const key of git('.', 'rev-parse', '--local-env-vars')
    .trim()
    .split(/\r?\n/)) {
    delete env[key];
  }
  delete env.HUSKY;
  delete env.CI;
  // Keep personal init scripts and global signing/templates out of the fixture.
  env.XDG_CONFIG_HOME = join(repo, '.git', 'config-home');
  env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null';
  env.GIT_CONFIG_NOSYSTEM = '1';
  try {
    execFileSync('git', ['init', '--quiet'], {cwd: repo, env});
    for (const file of paths(
      '.',
      'ls-files',
      '-co',
      '--exclude-standard',
      '-z',
    )) {
      if (!existsSync(file)) {
        continue;
      }
      const dest = join(repo, file);
      mkdirSync(dirname(dest), {recursive: true});
      copyFileSync(file, dest);
    }
    symlinkSync(
      realpathSync('node_modules'),
      join(repo, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const localGit = /** @param {string[]} args */ (...args) =>
      execFileSync('git', args, {cwd: repo, env, encoding: 'utf8'});
    localGit('config', 'user.name', 'Gate Test');
    localGit('config', 'user.email', 'gate@example.invalid');
    localGit('config', 'core.hooksPath', '.husky/_');
    localGit('add', '--all');
    localGit('commit', '--quiet', '-m', 'Seed Phase 1 fixture');
    execFileSync(process.execPath, ['scripts/standards/setup.mjs'], {
      cwd: repo,
      env,
    });
    execFileSync(
      process.execPath,
      ['scripts/standards/setup.mjs', '--doctor'],
      {cwd: repo, env},
    );
    for (const [name, file, source, expected] of cases) {
      await t.test(name, () => {
        const target = join(repo, file);
        const tracked = existsSync(target);
        // Exercise Git's alternate index without changing the default index.
        if (name === 'partial staging') {
          env.GIT_INDEX_FILE = join(repo, '.git', 'case.index');
          copyFileSync(join(repo, '.git', 'index'), env.GIT_INDEX_FILE);
        }
        try {
          writeFileSync(target, source);
          localGit('add', '--', file);
          if (name === 'partial staging') {
            writeFileSync(target, 'export type Staged = string;\n');
          }
          const before = [
            localGit('rev-parse', 'HEAD'),
            localGit('ls-files', '--stage', '-z'),
            worktreeHash(repo),
          ];
          const result = spawnSync('git', ['commit', '-m', name], {
            cwd: repo,
            env,
            encoding: 'utf8',
            maxBuffer: 8 * 1024 * 1024,
          });
          const output = result.stdout + result.stderr;
          assert.equal(result.status, 1, output);
          assert.match(output, expected);
          assert.deepEqual(
            [
              localGit('rev-parse', 'HEAD'),
              localGit('ls-files', '--stage', '-z'),
              worktreeHash(repo),
            ],
            before,
          );
          assert.equal(existsSync(join(repo, 'dist')), false);
        } finally {
          localGit('restore', '--staged', '--', file);
          if (tracked) {
            localGit('restore', '--worktree', '--', file);
          } else {
            rmSync(target, {force: true});
          }
          delete env.GIT_INDEX_FILE;
        }
      });
    }
    await t.test('accessible translated component commits', () => {
      writeFileSync(join(repo, component), correct);
      localGit('add', '--', component);
      const result = spawnSync(
        'git',
        ['commit', '-m', 'Add a translated component'],
        {cwd: repo, env, encoding: 'utf8'},
      );
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(localGit('show', 'HEAD:' + component), correct);
    });
  } finally {
    // rmSync gives up at once on a folder Windows still holds, whatever maxRetries says; rm waits and tries again.
    await rm(repo, {recursive: true, force: true, maxRetries: 5});
  }
});
