import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {bundles, dist, statics} from './bundles.mjs';

/**
 * The dist files one bundle writes at its top level.
 * @param {import('esbuild').BuildOptions} bundle
 * @return {string[]}
 */
function outputsOf(bundle) {
  if (bundle.outfile) {
    return [`dist/${bundle.outfile.slice(dist.length)}`];
  }
  const entries = bundle.entryPoints;
  if (!bundle.outdir || !entries || Array.isArray(entries)) {
    return [];
  }
  return Object.entries(entries).map(
    ([name, source]) =>
      `dist/${name}${source.endsWith('.css') ? '.css' : '.js'}`,
  );
}

/**
 * electron-builder packages only the dist files its config lists. A bundle
 * built into dist and left off that list works in development and is missing
 * from the packaged app, where whatever loads it by path fails.
 */
function packagedFiles() {
  const config = readFileSync(
    new URL('../electron-builder.yml', import.meta.url),
    'utf8',
  );
  return [...config.matchAll(/^\s+- (dist\/\S+)\s*$/gm)].map(match => match[1]);
}

test('every bundle built into dist is packaged', () => {
  const packaged = packagedFiles();
  for (const [name, bundle] of Object.entries(bundles)) {
    for (const file of outputsOf(bundle)) {
      assert.ok(
        packaged.includes(file),
        `${name} is built to ${file}, which electron-builder.yml does not package`,
      );
    }
  }
});

test('every file copied into dist is packaged', () => {
  const packaged = packagedFiles();
  for (const {to} of statics) {
    const file = `dist/${to.slice(dist.length)}`;
    assert.ok(
      packaged.some(pattern =>
        new RegExp(
          `^${pattern.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]*')}$`,
        ).test(file),
      ),
      `${file} is copied into dist, which electron-builder.yml does not package`,
    );
  }
});
