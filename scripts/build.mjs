import {mkdir, rm} from 'node:fs/promises';
import {build} from 'esbuild';
import {bundles, copyStatic, dist, statics} from './bundles.mjs';

// Chunk names carry a hash, so an earlier build's chunks would pile up.
await rm(`${dist}chunks`, {recursive: true, force: true});
// dist/xterm.css came from the build before styles were bundled.
await rm(`${dist}xterm.css`, {force: true});
// Research and Write had window icons of their own.
for (const icon of ['research', 'write'].flatMap(mode =>
  ['png', 'ico'].map(extension => `trivium-icon-${mode}.${extension}`),
)) {
  await rm(dist + icon, {force: true});
}
await mkdir(dist, {recursive: true});
await Promise.all([
  ...Object.values(bundles).map(options => build(options)),
  ...statics.map(copyStatic),
]);
