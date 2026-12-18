import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanReply,
  cleanSuggestion,
  cleanTitle,
  nextStepRequest,
  rewriteRequest,
  titleRequest,
} from '../src/main/assist.ts';

void test('a reply loses the fence, label and quotes models wrap it in', () => {
  assert.equal(cleanReply('```\nAdd a login page\n```'), 'Add a login page');
  assert.equal(cleanReply('```text\nAdd tests\n```'), 'Add tests');
  assert.equal(cleanReply('Title: "Fix the build"'), 'Fix the build');
  assert.equal(cleanReply('“修复构建”'), '修复构建');
  assert.equal(cleanReply('「ログインを直す」'), 'ログインを直す');
});

void test('quotes that only open and close parts of a reply stay', () => {
  assert.equal(cleanReply('"foo" and "bar" differ'), '"foo" and "bar" differ');
});

void test('a title is one short line without a trailing period', () => {
  assert.equal(
    cleanTitle('Fix the flaky login test.\n'),
    'Fix the flaky login test',
  );
  assert.equal(cleanTitle('# Add dark mode\n\nMore text'), 'Add dark mode');
  assert.equal(cleanTitle('给设置页加上暗色模式。'), '给设置页加上暗色模式');
  const long = cleanTitle('x'.repeat(100));
  assert.equal(long?.length, 60);
  assert.ok(long?.endsWith('…'));
  assert.equal(cleanTitle('  \n '), undefined);
});

void test('a suggestion is dropped when the model saw no next step', () => {
  assert.equal(cleanSuggestion('NONE'), undefined);
  assert.equal(cleanSuggestion('"none."'), undefined);
  assert.equal(cleanSuggestion(''), undefined);
  assert.equal(cleanSuggestion('x'.repeat(201)), undefined);
  assert.equal(cleanSuggestion('Run the tests\n'), 'Run the tests');
  assert.equal(cleanSuggestion('运行测试'), '运行测试');
});

void test('requests cut long prompts and keep the end of long answers', () => {
  const title = titleRequest('p'.repeat(5000));
  assert.equal(title.user.length, 4001);
  const next = nextStepRequest('Do it', `${'a'.repeat(7000)}THE END`);
  assert.ok(next.user.endsWith('THE END\n</agent>'));
  assert.ok(!next.user.includes('a'.repeat(6001)));
});

void test('a rewrite carries the last exchange only when there is one', () => {
  assert.equal(rewriteRequest('fix it').user, 'fix it');
  const withContext = rewriteRequest('fix it', {
    prompt: 'Why does the build fail?',
    answer: 'The import path is wrong in main.ts.',
  });
  assert.match(withContext.user, /import path is wrong/);
  assert.match(withContext.user, /<message>\nfix it\n<\/message>/);
});
