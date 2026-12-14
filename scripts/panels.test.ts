import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOSED_TABS,
  detailTabKey,
  fileTabKey,
  localAddress,
  matchFiles,
  moveTab,
  orderTabs,
  panelFor,
  panelKeys,
  panelOpen,
  panelViews,
  replaceTab,
  shownView,
  terminalAppKey,
  withClosed,
  withoutClosed,
  workingDocument,
} from '../src/renderer/panels.ts';
import type {
  FileChange,
  Run,
  SessionView,
  Step,
} from '../src/shared/protocol.ts';

const change = (path: string, status: FileChange['status'] = 'modified') =>
  ({path, status}) as FileChange;
const write = (changes: FileChange[]) =>
  ({app: 'write', changes}) as SessionView;
const step = (tool: string, target: string, status: Step['status'] = 'done') =>
  ({tool, target, status}) as Step;
const runs = (...steps: Step[]) => [{steps}] as Run[];

test('Write has its documents, and Review only while there are edits to look at', () => {
  assert.deepEqual(panelViews(write([]), undefined), ['preview']);
  assert.deepEqual(panelViews(write([change('a.md')]), undefined), [
    'preview',
    'review',
  ]);
  assert.deepEqual(panelViews(write([change('a.md', 'deleted')]), undefined), [
    'preview',
  ]);
});

test('Code keeps the tabs the user opened', () => {
  const code = {app: 'code', changes: []} as unknown as SessionView;
  assert.deepEqual(panelViews(code, undefined), ['git', 'files']);
  assert.deepEqual(panelViews(code, ['git', 'services']), ['git', 'services']);
});

test('subagents add no tab of their own: they open beside the thread', () => {
  const code = {
    app: 'code',
    changes: [],
    runs: [{steps: [{id: 'fanout', subagent: {children: [{}, {}]}}]}],
  } as unknown as SessionView;
  const views = panelViews(code, ['git', 'services']);
  assert.deepEqual(views, ['git', 'services']);
  assert.equal(shownView(views, undefined), 'services');
  assert.equal(panelOpen('code', code, undefined), false);
});

test('edits bring Review forward, unless the user picked Preview', () => {
  const edited = panelViews(write([change('a.md')]), undefined);
  assert.equal(shownView(edited, undefined), 'review');
  assert.equal(shownView(edited, 'preview'), 'preview');
});

test('Preview comes back once nothing is left to review, even after picking Review', () => {
  assert.equal(
    shownView(panelViews(write([]), undefined), 'review'),
    'preview',
  );
});

test('the panel stays closed until there is a document, and stays as the user set it', () => {
  assert.equal(panelFor('write', write([])), undefined);
  assert.equal(panelOpen('write', write([]), undefined), false);
  assert.equal(panelOpen('write', write([]), false), true);
  assert.equal(panelOpen('write', write([change('a.md')]), true), false);
});

test('a document the session read shows while none is open', () => {
  assert.equal(
    workingDocument(runs(step('read', 'notes/spec.md')), true),
    'notes/spec.md',
  );
  assert.equal(
    workingDocument(runs(step('read', 'a.md'), step('read', 'b.txt')), true),
    'b.txt',
  );
  assert.equal(
    workingDocument(runs(step('read', 'notes/spec.md')), false),
    undefined,
  );
});

test('only documents count as reading, and only finished steps count at all', () => {
  assert.equal(
    workingDocument(runs(step('read', 'src/main.ts')), true),
    undefined,
  );
  assert.equal(
    workingDocument(runs(step('read', 'a.md', 'running')), true),
    undefined,
  );
  assert.equal(
    workingDocument(runs(step('read', 'a.md', 'error')), true),
    undefined,
  );
  assert.equal(workingDocument(runs(step('grep', 'a.md')), true), undefined);
});

test('the file the session edited last wins, open documents or not', () => {
  const steps = runs(
    step('read', 'a.md'),
    step('edit', 'b.tex'),
    step('read', 'c.md'),
  );
  assert.equal(workingDocument(steps, true), 'b.tex');
  assert.equal(workingDocument(steps, false), 'b.tex');
  assert.equal(
    workingDocument(
      [...runs(step('edit', 'a.md')), ...runs(step('write', 'b.md'))],
      false,
    ),
    'b.md',
  );
});

test('tabs keep the order they were dragged into; ones opened since go at the end', () => {
  const tabs = ['git', 'files', fileTabKey('/p/a.ts'), 'services'].map(key => ({
    key,
  }));
  assert.deepEqual(orderTabs(tabs, undefined), tabs);
  const order = ['services', fileTabKey('/p/a.ts'), 'git', 'files'];
  assert.deepEqual(
    orderTabs(tabs, order).map(tab => tab.key),
    order,
  );
  // A tab the order doesn't know goes last; one the order names but that is closed is skipped.
  const opened = [...tabs, {key: fileTabKey('/p/b.ts')}].filter(
    tab => tab.key !== 'files',
  );
  assert.deepEqual(
    orderTabs(opened, order).map(tab => tab.key),
    ['services', fileTabKey('/p/a.ts'), 'git', fileTabKey('/p/b.ts')],
  );
});

test('a drag moves one tab to its new place', () => {
  assert.deepEqual(moveTab(['a', 'b', 'c', 'd'], 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveTab(['a', 'b', 'c', 'd'], 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveTab(['a', 'b'], 'b', 9), ['a', 'b']);
  assert.deepEqual(moveTab(['a', 'b'], 'x', 0), ['a', 'b']);
});

test('closed tabs are remembered once each, the latest last, up to a limit', () => {
  let closed = withClosed(undefined, {kind: 'view', view: 'files'});
  closed = withClosed(closed, {
    kind: 'file',
    path: '/p/a.ts',
    name: 'a.ts',
    web: false,
  });
  closed = withClosed(closed, {kind: 'view', view: 'files'});
  assert.deepEqual(
    closed.map(tab =>
      tab.kind === 'view' ? tab.view : tab.kind === 'file' ? tab.path : tab.url,
    ),
    ['/p/a.ts', 'files'],
  );
  for (let i = 0; i < 20; i++) {
    closed = withClosed(closed, {
      kind: 'file',
      path: `/p/${i}`,
      name: String(i),
      web: false,
    });
  }
  assert.equal(closed.length, CLOSED_TABS);
  const last = closed.at(-1);
  assert.equal(last?.kind === 'file' && last.path, '/p/19');
});

test('preview is a tab per file while it has files, and one tab without', () => {
  assert.deepEqual(
    panelKeys(['git', 'preview', 'newtab'], ['/p/a.ts', '/p/b.ts']),
    ['git', fileTabKey('/p/a.ts'), fileTabKey('/p/b.ts'), 'newtab'],
  );
  assert.deepEqual(panelKeys(['git', 'preview'], []), ['git', 'preview']);
});

void test('a file picked in Files or Source Control is a tab of its own, the same each time it is picked', () => {
  const picked = detailTabKey({kind: 'project', rel: 'src/a.ts'});
  const staged = detailTabKey({
    kind: 'change',
    rel: 'src/a.ts',
    area: 'staged',
  });
  assert.equal(picked, detailTabKey({kind: 'project', rel: 'src/a.ts'}));
  assert.notEqual(
    staged,
    detailTabKey({kind: 'change', rel: 'src/a.ts', area: 'unstaged'}),
  );
  assert.deepEqual(
    panelKeys(['git', 'files', 'detail'], [], [], [picked, staged]),
    ['git', 'files', picked, staged],
  );
  assert.deepEqual(panelKeys(['detail'], [], [], []), ['detail']);
});

test('the New tab becomes what it opens, in its place; one open already keeps its own', () => {
  assert.deepEqual(
    replaceTab(['git', 'newtab', 'files'], 'newtab', 'services'),
    ['git', 'services', 'files'],
  );
  assert.deepEqual(replaceTab(['git', 'newtab', 'files'], 'newtab', 'git'), [
    'git',
    'files',
  ]);
});

test('the search finds files by name, those starting with the text first, then by folder', () => {
  const files = [
    'src/auth/redirect.ts',
    'test/redirect.test.ts',
    'src/auth/guard.ts',
    'src/myredirect.ts',
    'docs/redirects/notes.md',
    'README.md',
  ];
  assert.deepEqual(matchFiles(files, 'redir'), [
    {rel: 'src/auth/redirect.ts', at: 0},
    {rel: 'test/redirect.test.ts', at: 0},
    {rel: 'src/myredirect.ts', at: 2},
    {rel: 'docs/redirects/notes.md', at: -1},
  ]);
  assert.deepEqual(matchFiles(files, 'GUARD'), [
    {rel: 'src/auth/guard.ts', at: 0},
  ]);
  assert.deepEqual(matchFiles(files, '  '), []);
  assert.equal(matchFiles(files, 's', 2).length, 2);
});

test('only a page on this computer is an address; anything else is a file to look for', () => {
  assert.equal(localAddress('localhost:5173'), 'http://localhost:5173/');
  assert.equal(
    localAddress('127.0.0.1:8080/login'),
    'http://127.0.0.1:8080/login',
  );
  assert.equal(
    localAddress('http://app.localhost/x'),
    'http://app.localhost/x',
  );
  assert.equal(localAddress('localhost'), 'http://localhost/');
  assert.equal(localAddress('https://example.com'), undefined);
  assert.equal(localAddress('example.com:80'), undefined);
  assert.equal(localAddress('redirect.ts'), undefined);
  assert.equal(localAddress('app.localhost.ts'), undefined);
  assert.equal(localAddress('localhost.ts'), undefined);
  assert.equal(localAddress('local host'), undefined);
});

test('a closed tab opened again is forgotten', () => {
  const closed = withClosed(
    withClosed(undefined, {kind: 'view', view: 'files'}),
    {kind: 'file', path: '/p/a.ts', name: 'a.ts', web: false},
  );
  assert.deepEqual(
    withoutClosed(closed, {
      kind: 'file',
      path: '/p/a.ts',
      name: '',
      web: false,
    }),
    [{kind: 'view', view: 'files'}],
  );
  assert.deepEqual(withoutClosed(closed, {kind: 'view', view: 'git'}), closed);
});

test("in the terminal, Ctrl keys go to the shell except the app's few that no shell needs", () => {
  const key = (
    key: string,
    mods: Partial<{
      ctrlKey: boolean;
      metaKey: boolean;
      shiftKey: boolean;
      altKey: boolean;
    }> = {},
    code = `Key${key.toUpperCase()}`,
  ) => ({
    key,
    code,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  });
  // Windows and Linux: the shell keeps Ctrl+C, K, P, N, T, R, L and plain keys.
  for (const letter of ['c', 'k', 'p', 'n', 't', 'r', 'l']) {
    assert.equal(
      terminalAppKey(key(letter, {ctrlKey: true}), false),
      false,
      letter,
    );
  }
  assert.equal(terminalAppKey(key('a'), false), false);
  // The app keeps switching modes, Settings, leaving the terminal and Ctrl+Shift shortcuts other than copy and paste.
  assert.equal(
    terminalAppKey(key('1', {ctrlKey: true}, 'Digit1'), false),
    true,
  );
  assert.equal(terminalAppKey(key(',', {ctrlKey: true}, 'Comma'), false), true);
  assert.equal(
    terminalAppKey(key('`', {ctrlKey: true}, 'Backquote'), false),
    true,
  );
  assert.equal(
    terminalAppKey(key('T', {ctrlKey: true, shiftKey: true}), false),
    true,
  );
  assert.equal(
    terminalAppKey(key('C', {ctrlKey: true, shiftKey: true}), false),
    false,
  );
  assert.equal(
    terminalAppKey(key('V', {ctrlKey: true, shiftKey: true}), false),
    false,
  );
  // macOS: every ⌘ shortcut is the app's, and Ctrl is the shell's.
  assert.equal(terminalAppKey(key('k', {metaKey: true}), true), true);
  assert.equal(terminalAppKey(key('c', {ctrlKey: true}), true), false);
  // Ctrl+` leaves the terminal on macOS too, where ⌘` cycles windows.
  assert.equal(
    terminalAppKey(key('`', {ctrlKey: true}, 'Backquote'), true),
    true,
  );
});
