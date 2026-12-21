import type {Locale} from '../shared/i18n.ts';
import type {ReleaseNotes} from '../shared/protocol.ts';
import {newerThan} from './updater.ts';

export const CHANGELOG_FILES: Record<Locale, string> = {
  en: 'CHANGELOG.md',
  'zh-CN': 'CHANGELOG.zh-CN.md',
  ja: 'CHANGELOG.ja.md',
};

/**
 * The released versions in CHANGELOG.md, newest first: each `## [x.y.z] - date` heading and its `### Added`,
 * `### Changed`… lists. Unreleased changes and the link definitions at the end are left out.
 */
export function changelogReleases(changelog: string): ReleaseNotes[] {
  const releases: ReleaseNotes[] = [];
  let release: ReleaseNotes | undefined;
  let items: string[] | undefined;
  for (const line of changelog.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^## \[([^\]]+)\](?:\s*-\s*(\S+))?/.exec(line);
    if (heading) {
      const version = heading[1] ?? '';
      release = /^\d/.test(version)
        ? {version, date: heading[2] ?? '', groups: []}
        : undefined;
      if (release) {
        releases.push(release);
      }
      items = undefined;
      continue;
    }
    if (!release) {
      continue;
    }
    const group = /^### (.+)/.exec(line);
    if (group) {
      items = [];
      release.groups.push({heading: (group[1] ?? '').trim(), items});
      continue;
    }
    const item = /^[-*]\s+(.+)/.exec(line);
    if (item && items) {
      items.push((item[1] ?? '').trim());
    }
  }
  return releases.filter(found => found.groups.some(g => g.items.length > 0));
}

/**
 * What changed since the version the user last saw, newest first, for the What's new dialog. Nothing when
 * Trivium is no newer than that. With no version seen yet, as for a copy updated from a release that didn't
 * keep one, only this version's notes. Betas are left out unless this is one, as the release that follows them
 * repeats their notes.
 */
export function whatsNew(
  changelog: string,
  current: string,
  seen: string | undefined,
): ReleaseNotes[] {
  if (seen !== undefined && !newerThan(current, seen)) {
    return [];
  }
  return changelogReleases(changelog).filter(
    ({version}) =>
      version === current ||
      (seen !== undefined &&
        !version.includes('-') &&
        newerThan(version, seen) &&
        !newerThan(version, current)),
  );
}
