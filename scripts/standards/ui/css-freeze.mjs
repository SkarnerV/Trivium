import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postcss from 'postcss';
import {baseFile, paths, revision} from '../git.mjs';

const LEGACY = 'src/renderer/styles/legacy.css';
const ALLOWLIST = 'scripts/standards/ui/css-allowlist.json';

/** @typedef {import('postcss').ChildNode} Child */
/** @param {Child} node */
function signature(node) {
  switch (node.type) {
    case 'rule':
      return node.selector;
    case 'atrule':
      return '@' + node.name + ' ' + node.params;
    case 'decl':
      return node.prop;
    default:
      return '';
  }
}

/** Match an ordered subsequence at each nesting level, including duplicate rules and fallback declarations.
 * @param {Child[]} before @param {Child[]} after @param {Set<string> | undefined} tokens
 * @return {Child | undefined} */
function firstAddition(before, after, tokens) {
  let cursor = 0;
  for (const node of after) {
    if (node.type === 'comment') {
      continue;
    }
    let matched = false;
    /** @type {Child} */
    let offending = node;
    while (cursor < before.length) {
      const old = before[cursor++];
      if (node.type !== old.type || signature(node) !== signature(old)) {
        continue;
      }
      if (node.type === 'decl' && old.type === 'decl') {
        const token = /^var\((--[\w-]+)\)$/.exec(node.value)?.[1];
        if (
          (node.important && !old.important) ||
          (node.value !== old.value &&
            !(
              token &&
              !/^var\(--[\w-]+\)$/.test(old.value) &&
              (!tokens || tokens.has(token))
            ))
        ) {
          continue;
        }
      } else if ('nodes' in node && 'nodes' in old) {
        const child = firstAddition(old.nodes ?? [], node.nodes ?? [], tokens);
        if (child) {
          offending = child;
          continue;
        }
      }
      matched = true;
      break;
    }
    if (!matched) {
      return offending;
    }
  }
  return undefined;
}

/** @param {string} before @param {string} after @param {Set<string>} [tokens] */
export function freeze(before, after, tokens) {
  const node = firstAddition(
    postcss.parse(before).nodes,
    postcss.parse(after).nodes,
    tokens,
  );
  if (node) {
    throw new Error(
      `${LEGACY}:${node.source?.start?.line}:${node.source?.start?.column} css-freeze Added or changed ${signature(node)}. Delete it or use a registered token.`,
    );
  }
}

/** @param {string[]} files @param {string[]} allowed */
export function checkAllowlist(files, allowed) {
  for (const file of files) {
    if (/\.css$/i.test(file) && !allowed.includes(file)) {
      throw new Error(
        file + ':1:1 css-allowlist Stylesheet outside the approved paths.',
      );
    }
  }
}

/** @param {string} root @param {string} repo @param {string} base @param {string[]} files */
export function checkCss(root, repo, base, files) {
  const read = /** @param {string} file */ file =>
    readFileSync(resolve(root, file), 'utf8');
  checkAllowlist(files, JSON.parse(read(ALLOWLIST)).files);
  const original =
    baseFile(repo, base, LEGACY) ??
    baseFile(repo, base, 'src/renderer/styles.css');
  if (original === undefined) {
    throw new Error(
      LEGACY + ':1:1 css-freeze Missing base stylesheet at ' + base,
    );
  }
  const tokens = new Set(
    [
      ...read('src/renderer/styles/generated/tokens.css').matchAll(
        /(--[\w-]+)\s*:/g,
      ),
    ].map(m => m[1]),
  );
  freeze(original, read(LEGACY), tokens);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.cwd();
  const index = process.argv.indexOf('--base');
  checkCss(
    root,
    root,
    revision(root, index < 0 ? 'HEAD' : process.argv[index + 1]),
    paths(root, 'ls-files', '-co', '--exclude-standard', '-z').filter(file =>
      existsSync(file),
    ),
  );
}
