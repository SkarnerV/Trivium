import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changedTree,
  type ChangedRow,
  newBranchName,
  pickerOrder,
  refKey,
  startingPair,
  treeRows,
} from '../src/renderer/branch-compare.ts';
import {pickedFileKey} from '../src/renderer/panels.ts';
import type {GitCommitFile, GitRef} from '../src/shared/protocol.ts';

const main: GitRef = {name: 'main', kind: 'branch'};
const login: GitRef = {name: 'feature/login', kind: 'branch'};
const docs: GitRef = {name: 'docs', kind: 'branch'};
const remote: GitRef = {name: 'origin/main', kind: 'remote'};
const tag: GitRef = {name: 'main', kind: 'tag'};

void test('a compare starts from the default branch, with the current branch compared', () => {
  const current = {...login, current: true};
  assert.deepEqual(
    startingPair({refs: [docs, current, main], defaultBranch: main}),
    {base: main, compare: current},
  );
});

void test('on the default branch itself, the most recently committed other one is compared', () => {
  const current = {...main, current: true};
  assert.deepEqual(
    startingPair({refs: [current, docs, login], defaultBranch: current}),
    {base: current, compare: docs},
  );
});

void test('with no default branch, another branch is the base', () => {
  const current = {...login, current: true};
  assert.deepEqual(startingPair({refs: [current, docs]}), {
    base: docs,
    compare: current,
  });
  // A detached HEAD: two branches still make a pair, and one ref is compared with itself.
  assert.deepEqual(startingPair({refs: [docs, login]}), {
    base: docs,
    compare: login,
  });
  assert.deepEqual(startingPair({refs: [docs]}), {base: docs, compare: docs});
  assert.equal(startingPair({refs: []}), undefined);
});

void test('a branch and a tag of the same name are different refs, listed branches first', () => {
  assert.notEqual(refKey(main), refKey(tag));
  assert.deepEqual(pickerOrder([tag, remote, login, main]), [
    login,
    main,
    remote,
    tag,
  ]);
});

void test("a compare's file is a different pick in another compare", () => {
  const file = {rel: 'src/a.ts', status: 'modified' as const, adds: 1, dels: 0};
  const pick = (from: string, to: string) =>
    pickedFileKey({kind: 'compare', from, to, file});
  assert.equal(pick('a', 'b'), pick('a', 'b'));
  assert.notEqual(pick('a', 'b'), pick('c', 'b'));
  assert.notEqual(
    pick('a', 'b'),
    pickedFileKey({kind: 'commit', id: 'b', short: 'b', file}),
  );
});

const changed = (rel: string, from?: string): GitCommitFile => ({
  rel,
  from,
  status: from ? 'renamed' : 'modified',
  adds: 1,
  dels: 0,
});

/** A row as `depth name`, a folder's ending in a slash and a shut one's in a plus. */
const shown = (rows: ChangedRow[]) =>
  rows.map(row =>
    row.kind === 'folder'
      ? `${row.depth} ${row.folder.name}/${row.open ? '' : '+'}`
      : `${row.depth} ${row.file.rel.slice(row.file.rel.lastIndexOf('/') + 1)}`,
  );

void test('changed files keep their folders, folders first, each by name', () => {
  const tree = changedTree([
    changed('README.md'),
    changed('src/pages/Login.tsx'),
    changed('src/App.tsx'),
    changed('src/services/Auth.ts'),
    changed('src/pages/item10.tsx'),
    changed('src/pages/item9.tsx'),
    changed('.github/ci.yml'),
  ]);
  assert.deepEqual(shown(treeRows(tree, new Set())), [
    '0 .github/',
    '1 ci.yml',
    '0 src/',
    '1 pages/',
    '2 item9.tsx',
    '2 item10.tsx',
    '2 Login.tsx',
    '1 services/',
    '2 Auth.ts',
    '1 App.tsx',
    '0 README.md',
  ]);
});

void test('a folder that only holds another folder shares its row', () => {
  const tree = changedTree([
    changed('src/main/git/refs.ts'),
    changed('src/main/git/diff.ts'),
    changed('src/main/host.ts'),
    changed('docs/standards/ui/tree.md'),
  ]);
  assert.deepEqual(shown(treeRows(tree, new Set())), [
    '0 docs/standards/ui/',
    '1 tree.md',
    '0 src/main/',
    '1 git/',
    '2 diff.ts',
    '2 refs.ts',
    '1 host.ts',
  ]);
  // A shared row opens and shuts by the deepest folder it names.
  const folder = tree.folders.find(each => each.name === 'src/main');
  assert.equal(folder?.path, 'src/main');
});

void test('a shut folder hides what it holds, and a renamed file sits where it is now', () => {
  const tree = changedTree([
    changed('src/new/name.ts', 'src/old/name.ts'),
    changed('src/new/other.ts'),
    changed('lib/util.ts'),
  ]);
  assert.deepEqual(shown(treeRows(tree, new Set(['src/new']))), [
    '0 lib/',
    '1 util.ts',
    '0 src/new/+',
  ]);
  assert.deepEqual(shown(treeRows(changedTree([]), new Set())), []);
});

void test('a search names a new branch unless a local one has that name', () => {
  assert.equal(newBranchName('  fix  the login ', [main]), 'fix-the-login');
  assert.equal(newBranchName('main', [main]), undefined);
  assert.equal(newBranchName('', [main]), undefined);
  // A tag or a remote's branch of that name leaves it free.
  assert.equal(newBranchName('main', [tag, remote]), 'main');
});
