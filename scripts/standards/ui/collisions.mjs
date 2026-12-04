/**
 * @fileoverview U5: proves `legacy classes ∩ generated Tailwind utilities = ∅`.
 *
 * Utilities sit in a later cascade layer than legacy.css, so a utility that
 * shares a name with a legacy selector would silently restyle existing UI. Tailwind
 * scans plain words in source, so this is checked on the real output.
 *
 *   node scripts/standards/ui/collisions.mjs [--root <dir>]
 */

import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const DEFAULT_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const LEGACY_CSS = 'src/renderer/styles/legacy.css';
export const TAILWIND_CSS = 'src/renderer/styles/tailwind.css';

/**
 * @param {postcss.Root} root
 * @param {(rule: postcss.Rule) => boolean} [where]
 * @return {Set<string>} Every class name used in a selector.
 */
export function selectorClasses(root, where = () => true) {
  /** @type {Set<string>} */
  const classes = new Set();
  root.walkRules(rule => {
    if (!where(rule)) {
      return;
    }
    // Keyframe stops are not selectors.
    if (
      rule.parent?.type === 'atrule' &&
      /keyframes$/i.test(rule.parent.name)
    ) {
      return;
    }
    selectorParser(selectors => {
      selectors.walkClasses(node => {
        classes.add(node.value);
      });
    }).processSync(rule.selector);
  });
  return classes;
}

/**
 * @param {string} css
 * @return {Set<string>}
 */
export function legacyCssClasses(css) {
  return selectorClasses(postcss.parse(css));
}

/**
 * Classes Tailwind generated, read from its own utilities layer.
 * @param {string} css Compiled tailwind.css.
 * @return {Set<string>}
 */
export function generatedUtilityClasses(css) {
  return selectorClasses(postcss.parse(css), rule => {
    for (
      let node = rule.parent;
      node && node.type !== 'root';
      node = node.parent
    ) {
      if (
        node.type === 'atrule' &&
        /** @type {postcss.AtRule} */ (node).name === 'layer'
      ) {
        return /** @type {postcss.AtRule} */ (node).params === 'utilities';
      }
    }
    return false;
  });
}

/**
 * @param {string} root
 * @param {string} [bundle] Compiled CSS (defaults to dist/styles.css).
 * @return {Promise<{errors: string[], generated: Set<string>, legacy: Set<string>}>}
 */
export async function checkCollisions(root, bundle) {
  const legacy = legacyCssClasses(
    await readFile(join(root, LEGACY_CSS), 'utf8'),
  );
  const css = bundle ?? (await readFile(join(root, 'dist/styles.css'), 'utf8'));
  const generated = generatedUtilityClasses(css);
  /** @type {string[]} */
  const errors = [];
  if (!css.startsWith('@layer theme, base, legacy, components, utilities;')) {
    errors.push(
      'dist/styles.css:1:1 layer-order Expected theme, base, legacy, components, utilities.',
    );
  }
  for (const name of [...generated].sort()) {
    if (legacy.has(name)) {
      errors.push(
        `.${name} is both a legacy.css class and a generated Tailwind utility; exclude it with @source not inline() in ${TAILWIND_CSS} or rename the legacy class`,
      );
    }
  }
  return {errors, generated, legacy};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const index = process.argv.indexOf('--root');
  const root =
    index >= 0 ? resolve(process.argv[index + 1] ?? '.') : DEFAULT_ROOT;
  const {errors, generated, legacy} = await checkCollisions(root);
  for (const error of errors) {
    console.error(`✖ collisions: ${error}`);
  }
  if (!errors.length) {
    console.log(
      `✔ collisions: ${generated.size} generated utilities, ${legacy.size} legacy classes, no overlap`,
    );
  }
  process.exitCode = errors.length ? 1 : 0;
}
