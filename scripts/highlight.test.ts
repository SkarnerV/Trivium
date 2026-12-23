import assert from 'node:assert/strict';
import test from 'node:test';
import {
  highlightDiff,
  highlightLines,
  languageNamed,
  languageOf,
  markRuns,
  runsOf,
} from '../src/renderer/highlight.ts';

void test('a file is highlighted in the language its name says, or not at all', () => {
  assert.equal(languageOf('src/App.tsx'), 'tsx');
  assert.equal(languageOf('C:\\repo\\main.PY'), 'py');
  assert.equal(languageOf('build/Dockerfile'), 'dockerfile');
  assert.equal(languageOf('scripts/setup.ps1'), 'ps1');
  assert.equal(languageOf('web/App.vue'), 'xml');
  assert.equal(languageOf('docs/guide.mdx'), 'markdown');
  assert.equal(languageOf('report/index.html'), 'html');
  assert.equal(languageOf('design/canvas.json'), 'json');
  assert.equal(languageOf('LICENSE'), undefined);
  assert.equal(languageOf('notes.unknownext'), undefined);
});

void test('a code fence names its language by name or extension, in any case', () => {
  assert.equal(languageNamed('ts'), 'ts');
  assert.equal(languageNamed('Python'), 'python');
  assert.equal(languageNamed('jsonc'), 'json');
  assert.equal(languageNamed(''), undefined);
  assert.equal(languageNamed('text-with-no-language'), undefined);
  // Not a property every object has.
  assert.equal(languageNamed('constructor'), undefined);
});

void test("highlight.js's spans become runs by tone, split at line breaks, with entities decoded", () => {
  assert.deepEqual(
    runsOf(
      '<span class="hljs-keyword">if</span> a &lt; b\n<span class="hljs-comment">/* x\ny */</span>',
    ),
    [
      [{text: 'if', tone: 'keyword'}, {text: ' a < b'}],
      [{text: '/* x', tone: 'comment'}],
      [{text: 'y */', tone: 'comment'}],
    ],
  );
  // A function's name is a title; what is inside ${...} in a string shows plain.
  assert.deepEqual(
    runsOf(
      '<span class="hljs-title function_">f</span><span class="hljs-string">`a<span class="hljs-subst">${b}</span>`</span>',
    ),
    [
      [
        {text: 'f', tone: 'title'},
        {text: '`a', tone: 'string'},
        {text: '${b}'},
        {text: '`', tone: 'string'},
      ],
    ],
  );
});

void test('code has a line of runs per line of text, and no highlighting without a language', () => {
  const lines = highlightLines('const a = 1;\n\n// done\n', 'ts');
  assert.equal(lines?.length, 4);
  assert.deepEqual(lines?.[0][0], {text: 'const', tone: 'keyword'});
  assert.deepEqual(lines?.[1], []);
  assert.deepEqual(lines?.[2], [{text: '// done', tone: 'comment'}]);
  assert.equal(highlightLines('const a = 1;', undefined), undefined);
  assert.equal(highlightLines('const a = 1;', 'nolanguage'), undefined);
});

void test('a diff highlights each side as one text, so a comment that spans lines keeps its color', () => {
  const runs = highlightDiff(
    [
      {kind: 'hunk', text: '@@ -1,3 +1,3 @@'},
      {kind: 'ctx', text: '/* start'},
      {kind: 'del', text: 'old */ let a = 1;'},
      {kind: 'add', text: 'new */ let a = 2;'},
    ],
    'ts',
  );
  assert.equal(runs?.[0], undefined);
  assert.deepEqual(runs?.[1], [{text: '/* start', tone: 'comment'}]);
  assert.deepEqual(runs?.[2]?.[0], {text: 'old */', tone: 'comment'});
  assert.deepEqual(runs?.[3]?.[0], {text: 'new */', tone: 'comment'});
  assert.equal(highlightDiff([{kind: 'add', text: 'x'}], undefined), undefined);
});

void test('a match of the search is one piece across colors, and the text between matches its own pieces', () => {
  const runs = [{text: 'const', tone: 'keyword' as const}, {text: ' a = cons'}];
  assert.deepEqual(markRuns(runs, /st a/i), [
    {match: false, at: 0, runs: [{text: 'con', tone: 'keyword'}]},
    {
      match: true,
      at: 3,
      runs: [{text: 'st', tone: 'keyword'}, {text: ' a'}],
    },
    {match: false, at: 7, runs: [{text: ' = cons'}]},
  ]);
  assert.deepEqual(
    markRuns([{text: 'aXa'}], /a/i).map(piece => piece.match),
    [true, false, true],
  );
  assert.deepEqual(markRuns(runs, undefined), [{match: false, at: 0, runs}]);
});
