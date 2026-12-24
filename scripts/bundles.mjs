import {copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tailwindPlugin} from './tailwind-plugin.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const production = process.argv.includes('--production');
export const dist = `${root}dist/`;

/** @type {Record<string, import('esbuild').BuildOptions>} */
export const bundles = {
  childPermissions: {
    entryPoints: [`${root}src/main/child-permissions.ts`],
    outfile: `${dist}child-permissions.mjs`,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['@earendil-works/*'],
  },
  // The pi SDK resolves its own package assets at runtime, so it stays
  // external, as does node-pty, which loads its native binaries from its own
  // package folder.
  main: {
    entryPoints: [`${root}src/main/main.ts`],
    outfile: `${dist}main.mjs`,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['electron', '@earendil-works/*', 'node-pty'],
    sourcemap: !production,
  },
  preload: {
    entryPoints: [`${root}src/preload/preload.ts`],
    outfile: `${dist}preload.cjs`,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
  },
  // Split so a heavy library the renderer imports on demand, such as Mermaid,
  // loads only when needed.
  renderer: {
    entryPoints: {renderer: `${root}src/renderer/main.tsx`},
    outdir: dist,
    chunkNames: 'chunks/[name]-[hash]',
    splitting: true,
    bundle: true,
    platform: 'browser',
    format: 'esm',
    jsx: 'automatic',
    loader: {'.svg': 'text'},
    sourcemap: !production,
    minify: production,
    define: {
      'process.env.NODE_ENV': JSON.stringify(
        production ? 'production' : 'development',
      ),
    },
  },
  // Draws a presentation inside the Preview panel's frame, which loads this by itself.
  slidesFrame: {
    entryPoints: [`${root}src/renderer/slides-frame.ts`],
    outfile: `${dist}slides-frame.js`,
    bundle: true,
    platform: 'browser',
    format: 'iife',
    minify: true,
    // For drawings the viewer would open with PDF.js, which Trivium doesn't ship.
    external: ['pdfjs-dist'],
    define: {'process.env.NODE_ENV': JSON.stringify('production')},
    // Their licenses ask for this where the code is shipped; esbuild keeps the notices of the others by itself.
    banner: {
      js: `/*! Includes @aiden0z/pptx-renderer and Apache ECharts (Apache-2.0, https://www.apache.org/licenses/LICENSE-2.0),
and mtx-decompressor 1.4.2 (MPL-2.0, https://mozilla.org/MPL/2.0/), unmodified, with its source at
https://github.com/ChristopherVR/mtx-decompressor/tree/v1.4.2 */`,
    },
  },
  // The one stylesheet: xterm.css and the frozen legacy.css in the legacy
  // layer, then Tailwind's theme and utilities (see styles/app.css).
  styles: {
    entryPoints: {styles: `${root}src/renderer/styles/app.css`},
    outdir: dist,
    bundle: true,
    minify: production,
    plugins: [tailwindPlugin({optimize: false})],
  },
};

/**
 * @typedef {object} StaticFile
 * @property {string} from
 * @property {string} to
 */

/**
 * Files copied into dist as they are, keyed by their source path.
 * @type {StaticFile[]}
 */
export const statics = [
  'src/renderer/index.html',
  'src/assets/trivium-icon.png',
  'src/assets/trivium-icon.ico',
  // Read by What's new.
  'CHANGELOG.md',
  'CHANGELOG.zh-CN.md',
  'CHANGELOG.ja.md',
].map(path => ({
  from: `${root}${path}`,
  to: `${dist}${path.split('/').pop() ?? path}`,
}));

/**
 * @param {StaticFile} file
 * @return {Promise<void>}
 */
export const copyStatic = file => copyFile(file.from, file.to);
