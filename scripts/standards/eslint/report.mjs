import {readFileSync} from 'node:fs';
import {relative, sep} from 'node:path';
import {diffLines} from 'diff';
import prettier from 'prettier';
import {baseFile} from '../git.mjs';

/**
 * Collect 1-based line numbers added in `after` relative to `before`.
 * @param {string} before
 * @param {string} after
 * @return {Set<number>}
 */
function addedLines(before, after) {
  let line = 1;
  /** @type {Set<number>} */
  const added = new Set();
  for (const part of diffLines(before, after, {
    ignoreWhitespace: true,
    stripTrailingCr: true,
  })) {
    if (part.removed) {
      continue;
    }
    if (part.added) {
      for (let i = 0; i < part.count; i++) {
        added.add(line + i);
      }
    }
    line += part.count;
  }
  return added;
}

/**
 * Format `source` with the project Prettier config so pure reformatting of a
 * legacy file does not look like new errors on edited lines.
 * @param {string} source
 * @param {string} filePath
 * @return {Promise<string>}
 */
async function formatBaseline(source, filePath) {
  if (!source) {
    return source;
  }
  try {
    const config = await prettier.resolveConfig(filePath);
    if (!config) {
      return source;
    }
    return await prettier.format(source, {...config, filepath: filePath});
  } catch {
    return source;
  }
}

/** ESLint bulk suppressions count errors per file and rule. A fixed error
 * must not donate its allowance to a new error on an edited line.
 * @param {import('eslint').ESLint.LintResult[]} results */
export default async function report(results) {
  /** @type {{repo:string,base:string,changed:string[]}} */
  const {repo, base, changed} = JSON.parse(readFileSync(0, 'utf8'));
  const dirty = new Set(changed);
  const lines = [];
  for (const result of results) {
    const file = relative(process.cwd(), result.filePath).split(sep).join('/');
    const messages = [...result.messages];
    if (dirty.has(file) && result.suppressedMessages.length) {
      const before = baseFile(repo, base, file) ?? '';
      const after = readFileSync(result.filePath, 'utf8');
      const rawAdded = addedLines(before, after);
      const candidates = result.suppressedMessages.filter(m =>
        rawAdded.has(m.line),
      );
      if (candidates.length) {
        const formatted = await formatBaseline(before, result.filePath);
        const formattedAdded =
          formatted === before ? rawAdded : addedLines(formatted, after);
        messages.push(...candidates.filter(m => formattedAdded.has(m.line)));
      }
    }
    for (const message of messages) {
      lines.push(
        `${file}:${message.line ?? 1}:${message.column ?? 1} ${message.ruleId ?? 'eslint'} ${message.message}`,
      );
    }
  }
  return lines.join('\n');
}
