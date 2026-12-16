import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {ReleaseNotes} from '../src/shared/protocol.ts';
import {changelogReleases, whatsNew} from '../src/main/whats-new.ts';

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- **Not out yet.** Still being made.

## [0.3.0] - 2026-03-01

### Added

- **Canvases.** Open a \`canvas.json\`.

### Removed

- **Write mode.** Gone.

## [0.3.0-beta.1] - 2026-02-20

### Added

- **Canvases.** Open a \`canvas.json\`.

## [0.2.0] - 2026-02-01

### Fixed

- **Reverts on Windows.** Folders go too.

## [0.1.0] - 2026-01-01

First release.

- Three modes.

[0.2.0]: https://example.com/compare/v0.1.0...v0.2.0
`;

const versions = (notes: ReleaseNotes[]) => notes.map(note => note.version);

void test('the changelog gives each release its groups, leaving out Unreleased and releases with no lists', () => {
  const releases = changelogReleases(CHANGELOG);
  assert.deepEqual(versions(releases), ['0.3.0', '0.3.0-beta.1', '0.2.0']);
  assert.deepEqual(releases[0], {
    version: '0.3.0',
    date: '2026-03-01',
    groups: [
      {heading: 'Added', items: ['**Canvases.** Open a `canvas.json`.']},
      {heading: 'Removed', items: ['**Write mode.** Gone.']},
    ],
  });
});

void test('an update shows every stable release since the one last seen, newest first', () => {
  assert.deepEqual(versions(whatsNew(CHANGELOG, '0.3.0', '0.2.0')), ['0.3.0']);
  assert.deepEqual(versions(whatsNew(CHANGELOG, '0.3.0', '0.1.0')), [
    '0.3.0',
    '0.2.0',
  ]);
});

void test('nothing is new when this version, or a later one, has been seen', () => {
  assert.deepEqual(whatsNew(CHANGELOG, '0.3.0', '0.3.0'), []);
  // Switched back to an earlier release from About.
  assert.deepEqual(whatsNew(CHANGELOG, '0.2.0', '0.3.0'), []);
});

void test('a copy updated from a release that kept no seen version shows only this one', () => {
  assert.deepEqual(versions(whatsNew(CHANGELOG, '0.3.0', undefined)), [
    '0.3.0',
  ]);
});

void test('a beta shows its own notes, and the release after it leaves betas out', () => {
  assert.deepEqual(versions(whatsNew(CHANGELOG, '0.3.0-beta.1', '0.2.0')), [
    '0.3.0-beta.1',
  ]);
  assert.deepEqual(versions(whatsNew(CHANGELOG, '0.3.0', '0.3.0-beta.1')), [
    '0.3.0',
  ]);
});

void test('a version with no changelog entry has nothing to show', () => {
  assert.deepEqual(whatsNew(CHANGELOG, '0.4.0', '0.3.0'), []);
});

void test("the real changelog's latest release has notes to show", () => {
  const changelog = readFileSync(
    new URL('../CHANGELOG.md', import.meta.url),
    'utf8',
  );
  const parsed: unknown = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  );
  assert.ok(
    typeof parsed === 'object' &&
      parsed !== null &&
      'version' in parsed &&
      typeof parsed.version === 'string',
  );
  const {version} = parsed;
  const [notes] = whatsNew(changelog, version, undefined);
  assert.equal(notes?.version, version);
  assert.ok(notes.groups.every(group => group.items.length > 0));
});
