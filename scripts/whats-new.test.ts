import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {LOCALE_NAMES, LOCALES, type Locale} from '../src/shared/i18n.ts';
import type {ReleaseNotes} from '../src/shared/protocol.ts';
import {SettingsStore} from '../src/main/settings.ts';
import {
  CHANGELOG_FILES,
  changelogReleases,
  whatsNew,
} from '../src/main/whats-new.ts';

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

void test("What's new stays on for settings saved before it could be turned off, and off once it is", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'trivium-whats-new-'));
  try {
    const file = join(folder, 'settings.json');
    writeFileSync(file, JSON.stringify({seenVersion: '0.2.0'}));
    const settings = new SettingsStore(file);
    assert.equal(settings.get().showWhatsNew, true);
    await settings.update({showWhatsNew: false});
    assert.equal(new SettingsStore(file).get().showWhatsNew, false);
  } finally {
    rmSync(folder, {recursive: true, force: true});
  }
});

function readChangelog(locale: Locale): string {
  return readFileSync(
    new URL(`../${CHANGELOG_FILES[locale]}`, import.meta.url),
    'utf8',
  );
}

void test('each language has the same release dates, groups and item counts', () => {
  // Include Unreleased and the ungrouped first release, both omitted by the dialog.
  const outline = (text: string) => text.match(/^## \[\d.*|^### |^- /gm);
  const expected = outline(readChangelog('en'));
  for (const locale of LOCALES) {
    const text = readChangelog(locale);
    assert.ok(text.includes(`**${LOCALE_NAMES[locale]}**`), locale);
    assert.deepEqual(outline(text), expected, locale);
  }
});

void test('the latest release has notes to show in every language', () => {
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
  for (const locale of LOCALES) {
    const [notes] = whatsNew(readChangelog(locale), version, undefined);
    assert.equal(notes?.version, version, locale);
    assert.ok(
      notes.groups.every(group => group.items.length > 0),
      locale,
    );
  }
});
