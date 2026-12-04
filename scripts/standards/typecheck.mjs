/**
 * @fileoverview Type-checks every layer (tsconfig.{shared,main,preload,
 * renderer,tools}.json) with `tsc --noEmit`, in parallel, then proves that
 * every first-party .ts/.tsx/.mjs file is covered by at least one layer.
 *
 *   node scripts/standards/typecheck.mjs [--root <dir>]
 */

import {execFileSync, spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const LAYERS = /** @type {const} */ ([
  'shared',
  'main',
  'preload',
  'renderer',
  'tools',
]);
const SOURCE = /\.(ts|tsx|mts|cts|mjs|cjs|js)$/;
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'release',
  '.git',
  '.husky',
]);
const DEFAULT_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * @param {string} root
 * @return {Promise<string[]>} Every first-party source, relative, with '/'.
 */
export async function firstPartySources(root) {
  if (existsSync(join(root, '.git'))) {
    // Tracked plus new, unignored files: what a commit could contain.
    return execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
    )
      .split('\0')
      .filter(file => SOURCE.test(file))
      .filter(file => existsSync(join(root, file)))
      .sort();
  }
  /** @type {string[]} */
  const found = [];
  /** @param {string} dir */
  const walk = async dir => {
    for (const entry of await readdir(dir, {withFileTypes: true})) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          await walk(join(dir, entry.name));
        }
      } else if (SOURCE.test(entry.name)) {
        found.push(relative(root, join(dir, entry.name)).split(sep).join('/'));
      }
    }
  };
  await walk(root);
  return found.sort();
}

/**
 * @param {string} root
 * @param {string} layer
 * @return {Promise<{layer: string, code: number, output: string, files: Set<string>}>}
 */
function runLayer(root, layer) {
  const tsc = createRequire(join(root, 'package.json')).resolve(
    'typescript/bin/tsc',
  );
  return new Promise(done => {
    const child = spawn(
      process.execPath,
      [
        tsc,
        '-p',
        `tsconfig.${layer}.json`,
        '--noEmit',
        '--listFiles',
        '--pretty',
        'false',
      ],
      {cwd: root, stdio: ['ignore', 'pipe', 'pipe']},
    );
    let output = '';
    child.stdout.on('data', chunk => (output += String(chunk)));
    child.stderr.on('data', chunk => (output += String(chunk)));
    child.on('close', code => {
      /** @type {Set<string>} */
      const files = new Set();
      /** @type {string[]} */
      const diagnostics = [];
      for (const line of output.split(/\r?\n/)) {
        const path = resolve(root, line.trim());
        if (line.trim() && existsSync(path) && !line.includes('): ')) {
          const rel = relative(root, path).split(sep).join('/');
          if (!rel.startsWith('..') && !rel.startsWith('node_modules/')) {
            files.add(rel);
          }
        } else if (line.trim()) {
          diagnostics.push(
            line.replace(
              /^(.+)\((\d+),(\d+)\): error (TS\d+): /,
              '$1:$2:$3 $4 ',
            ),
          );
        }
      }
      done({layer, code: code ?? 1, output: diagnostics.join('\n'), files});
    });
  });
}

/**
 * @param {string} root
 * @param {string[]} [inventory] Exact Git paths in an index snapshot.
 * @return {Promise<number>}
 */
export async function typecheck(root, inventory) {
  const started = Date.now();
  const results = await Promise.all(LAYERS.map(layer => runLayer(root, layer)));
  let failed = false;
  /** @type {Set<string>} */
  const covered = new Set();
  for (const result of results) {
    for (const file of result.files) {
      covered.add(file);
    }
    if (result.code !== 0) {
      failed = true;
      console.error(`✖ tsc (tsconfig.${result.layer}.json)\n${result.output}`);
    }
  }
  const sources = inventory
    ? inventory.filter(file => SOURCE.test(file))
    : await firstPartySources(root);
  const uncovered = sources.filter(file => !covered.has(file));
  if (uncovered.length) {
    failed = true;
    console.error(
      `✖ tsc: not covered by any tsconfig layer:\n  ${uncovered.join('\n  ')}`,
    );
  }
  if (!failed) {
    console.log(
      `✔ tsc: ${LAYERS.length} layers, ${covered.size} files, ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
  }
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const index = process.argv.indexOf('--root');
  const root =
    index >= 0 ? resolve(process.argv[index + 1] ?? '.') : DEFAULT_ROOT;
  process.exitCode = await typecheck(root);
}
