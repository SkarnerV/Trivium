import {readFileSync} from 'node:fs';
import {relative, sep} from 'node:path';
import {diffLines} from 'diff';
import {baseFile} from '../git.mjs';

/** ESLint bulk suppressions count errors per file and rule. A fixed error
 * must not donate its allowance to a new error on an edited line.
 * @param {import('eslint').ESLint.LintResult[]} results */
export default function report(results) {
  /** @type {{repo:string,base:string,changed:string[]}} */
  const {repo, base, changed} = JSON.parse(readFileSync(0, 'utf8'));
  const dirty = new Set(changed);
  const lines = [];
  for (const result of results) {
    const file = relative(process.cwd(), result.filePath).split(sep).join('/');
    const messages = [...result.messages];
    if (dirty.has(file) && result.suppressedMessages.length) {
      const before = baseFile(repo, base, file) ?? '';
      let line = 1;
      const added = new Set();
      for (const part of diffLines(
        before,
        readFileSync(result.filePath, 'utf8'),
        {ignoreWhitespace: true, stripTrailingCr: true},
      )) {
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
      messages.push(
        ...result.suppressedMessages.filter(m => added.has(m.line)),
      );
    }
    for (const message of messages) {
      lines.push(
        `${file}:${message.line ?? 1}:${message.column ?? 1} ${message.ruleId ?? 'eslint'} ${message.message}`,
      );
    }
  }
  return lines.join('\n');
}
