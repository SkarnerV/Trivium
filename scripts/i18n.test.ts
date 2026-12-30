import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import {
  getLocale,
  LOCALES,
  resolveLocale,
  setLocale,
  t,
  TABLES,
  worded,
} from '../src/shared/i18n.ts';
import {EXPOSURES} from '../src/shared/connectors.ts';
import {PERMISSION_MODES} from '../src/shared/permissions.ts';
import {WORK_MODES} from '../src/shared/work-modes.ts';
import {RECOMMENDED} from '../src/shared/recommended.ts';
import {COLOR_GROUPS, COLOR_INFO} from '../src/shared/theme-colors.ts';

const SRC = join(import.meta.dirname, '..', 'src');

function sources(dir: string): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'locales' ? [] : sources(path);
    }
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * Every string a t() or tx() call can look up: the literals its first argument can evaluate to, such as both
 * sides of `t(open ? "Hide" : "Show")`, but not the ones it only compares against.
 */
function keysInSource(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const file of sources(SRC)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const collect = (node: ts.Node, where: string): void => {
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node)
      ) {
        if (node.text) {
          keys.set(node.text, where);
        }
      } else if (ts.isParenthesizedExpression(node)) {
        collect(node.expression, where);
      } else if (ts.isConditionalExpression(node)) {
        collect(node.whenTrue, where);
        collect(node.whenFalse, where);
      } else if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
          node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
      ) {
        collect(node.left, where);
        collect(node.right, where);
      } else if (ts.isElementAccessExpression(node)) {
        collect(node.expression, where);
      } else if (ts.isObjectLiteralExpression(node)) {
        for (const property of node.properties) {
          if (ts.isPropertyAssignment(property)) {
            collect(property.initializer, where);
          }
        }
      }
    };
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        (node.expression.text === 't' || node.expression.text === 'tx') &&
        node.arguments[0]
      ) {
        const {line} = source.getLineAndCharacterOfPosition(node.getStart());
        collect(node.arguments[0], `${file.slice(SRC.length + 1)}:${line + 1}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return keys;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

test('every text the code translates has a translation in each language', () => {
  const missing: string[] = [];
  for (const [key, where] of keysInSource()) {
    for (const [locale, table] of Object.entries(TABLES)) {
      if (!(key in table)) {
        missing.push(`${locale}: ${JSON.stringify(key)} (${where})`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('text the shared lists hand to t() has a translation in each language', () => {
  const texts = [
    ...EXPOSURES.flatMap(entry => [entry.label, entry.hint]),
    ...PERMISSION_MODES.flatMap(mode => [mode.label, mode.hint]),
    ...WORK_MODES.flatMap(mode => [mode.label, mode.hint]),
    ...COLOR_GROUPS.map(group => group.label),
    ...Object.values(COLOR_INFO).flatMap(color => [color.label, color.paints]),
    ...Object.values(RECOMMENDED).flatMap(list =>
      list.flatMap(item => [
        item.adds,
        item.why,
        ...(item.note ? [item.note] : []),
      ]),
    ),
  ];
  for (const [locale, table] of Object.entries(TABLES)) {
    assert.deepEqual(
      texts.filter(text => !(text in table)),
      [],
      locale,
    );
  }
});

test('the languages translate the same texts, with the same placeholders', () => {
  const [first, ...rest] = Object.entries(TABLES);
  for (const [locale, table] of rest) {
    assert.deepEqual(
      Object.keys(table).sort(),
      Object.keys(first[1]).sort(),
      `${locale} and ${first[0]}`,
    );
  }
  for (const [locale, table] of Object.entries(TABLES)) {
    for (const [key, value] of Object.entries(table)) {
      assert.deepEqual(
        placeholders(value),
        placeholders(key),
        `${locale}: ${JSON.stringify(key)}`,
      );
      assert.ok(value.trim(), `${locale}: ${JSON.stringify(key)} is empty`);
    }
  }
});

test("the system's language picks a translation, or English when Trivium has none", () => {
  assert.equal(resolveLocale('system', ['zh-CN', 'en-US']), 'zh-CN');
  assert.equal(resolveLocale('system', ['zh-TW']), 'zh-CN');
  assert.equal(resolveLocale('system', ['ja-JP']), 'ja');
  assert.equal(resolveLocale('system', ['fr-FR', 'ja']), 'ja');
  assert.equal(resolveLocale('system', ['en-GB', 'ja']), 'en');
  assert.equal(resolveLocale('system', ['de-DE']), 'en');
  assert.equal(resolveLocale(undefined, []), 'en');
  assert.equal(resolveLocale('ja', ['zh-CN']), 'ja');
});

test('t() fills placeholders and falls back to English', () => {
  const before = getLocale();
  try {
    setLocale('ja');
    assert.equal(t('{n} files', {n: 3}), '3 個のファイル');
    assert.equal(
      t('Text nobody translated, {name}', {name: 'x'}),
      'Text nobody translated, x',
    );
    setLocale('en');
    assert.equal(t('{n} files', {n: 3}), '3 files');
  } finally {
    setLocale(before);
  }
});

void test('sessions are threads in every text while the thread inbox is on, and only then', () => {
  const before = getLocale();
  try {
    for (const locale of LOCALES) {
      for (const text of Object.keys(TABLES.ja)) {
        setLocale(locale);
        const usual = t(text);
        assert.equal(
          usual,
          locale === 'en' ? text : TABLES[locale][text],
          locale,
        );
        setLocale(locale, true);
        const now = t(text);
        assert.doesNotMatch(
          now.replace('{sessions}', '').replace('x-session-id', ''),
          /session|会话|セッション/i,
          locale,
        );
        assert.deepEqual(placeholders(now), placeholders(usual), locale);
      }
    }
  } finally {
    setLocale(before);
  }
});

void test('calling a session a thread leaves names, placeholders and what people wrote alone', () => {
  const before = getLocale();
  try {
    setLocale('en', true);
    assert.equal(t('New session'), 'New thread');
    assert.equal(
      t(
        "{line} isn't a body path like metadata.trace_id or a header like header:x-session-id.",
        {line: 'a b'},
      ),
      "a b isn't a body path like metadata.trace_id or a header like header:x-session-id.",
    );
    assert.equal(
      t('Session: {title}', {title: 'Fix the session cookie'}),
      'Thread: Fix the session cookie',
    );
    assert.equal(
      t('{sessions} use it too, and their apps lose it. Saved data is kept.', {
        sessions: t('{n} sessions', {n: 2}),
      }),
      '2 threads use it too, and their apps lose it. Saved data is kept.',
    );
    // The conversation such a text calls the thread is the main one, once the other is a thread as well.
    assert.equal(
      t(
        'Click opens its session beside the thread. Shift-click opens a new window.',
      ),
      'Click opens its thread beside the main thread. Shift-click opens a new window.',
    );
    setLocale('zh-CN', true);
    assert.equal(t('New session'), '新线程');
    assert.equal(
      t('Allow edits in the project for this session'),
      '此线程中允许编辑项目',
    );
    // Text without a translation is English in every language.
    assert.equal(worded('Rename this session'), 'Rename this thread');
    setLocale('ja', true);
    assert.equal(t('New session'), '新しいスレッド');
    assert.equal(
      t(
        'Click opens its session beside the thread. Shift-click opens a new window.',
      ),
      'クリックするとメインスレッドの横にスレッドを開きます。Shift キーを押しながらクリックすると新しいウインドウで開きます。',
    );
    setLocale('en');
    assert.equal(worded('Rename this session'), 'Rename this session');
  } finally {
    setLocale(before);
  }
});
