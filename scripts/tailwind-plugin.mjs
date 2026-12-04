/**
 * @fileoverview esbuild plugin that runs Tailwind CSS v4 (through
 * @tailwindcss/postcss) on the Tailwind entry stylesheet. Everything else in
 * the CSS graph (legacy.css, xterm.css, platform/*.css) is bundled by esbuild
 * as-is, so the frozen legacy rules reach dist/styles.css untouched.
 *
 * Tailwind reports what it read as PostCSS messages; they become esbuild
 * watchFiles/watchDirs so `npm run dev` rebuilds the stylesheet when a
 * scanned source or an imported stylesheet changes, on Windows and POSIX.
 */

import {glob, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname, isAbsolute, join, normalize, resolve} from 'node:path';

/** Matches the Tailwind entry on both path separators. */
export const TAILWIND_ENTRY = /[\\/]styles[\\/]tailwind\.css$/;

/**
 * @typedef {object} TailwindPluginOptions
 * @property {RegExp} [filter] Which stylesheets Tailwind compiles.
 * @property {boolean} [optimize] Let Tailwind minify (production builds).
 */

/**
 * @param {string} path
 * @return {string} An absolute, platform-native path.
 */
export function nativePath(path) {
  const plain = path.startsWith('file:') ? fileURLToPath(path) : path;
  return normalize(isAbsolute(plain) ? plain : resolve(plain));
}

/**
 * @param {string} css
 * @param {string} from
 * @param {boolean} optimize
 * @return {Promise<{css: string, files: Set<string>, dirs: Set<string>}>}
 */
export async function compileTailwind(css, from, optimize) {
  const [{default: postcss}, {default: tailwind}] = await Promise.all([
    import('postcss'),
    import('@tailwindcss/postcss'),
  ]);
  const result = await postcss([tailwind({optimize})]).process(css, {
    from,
  });
  const files = new Set([nativePath(from)]);
  const dirs = new Set();
  for (const message of result.messages) {
    if (message.type === 'dependency' && typeof message.file === 'string') {
      files.add(nativePath(message.file));
    }
    if (message.type === 'dir-dependency' && typeof message.dir === 'string') {
      const dir = nativePath(message.dir);
      dirs.add(dir);
      // esbuild's watchDirs only sees entries added or removed, so the
      // scanned files themselves are watched for edits.
      const pattern = typeof message.glob === 'string' ? message.glob : '**/*';
      for await (const file of glob(pattern, {cwd: dir})) {
        files.add(nativePath(join(dir, file)));
      }
    }
  }
  return {css: result.css, files, dirs};
}

/**
 * @param {TailwindPluginOptions} [options]
 * @return {import('esbuild').Plugin}
 */
export function tailwindPlugin(options = {}) {
  const filter = options.filter ?? TAILWIND_ENTRY;
  const optimize = options.optimize ?? false;
  return {
    name: 'trivium-tailwind',
    setup(build) {
      build.onLoad({filter}, async args => {
        const source = await readFile(args.path, 'utf8');
        try {
          const {css, files, dirs} = await compileTailwind(
            source,
            args.path,
            optimize,
          );
          return {
            contents: css,
            loader: 'css',
            resolveDir: dirname(args.path),
            watchFiles: [...files],
            watchDirs: [...dirs],
          };
        } catch (error) {
          return {
            errors: [
              {
                text: error instanceof Error ? error.message : String(error),
              },
            ],
            watchFiles: [args.path],
          };
        }
      });
    },
  };
}
