import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import type {UpdateStatus} from '../src/shared/protocol.ts';
import {headlines} from '../src/shared/release-notes.ts';
import {
  assetName,
  installTarget,
  latestTag,
  newerThan,
  previousTags,
  readPrevious,
  readRelease,
  Updater,
  type UpdaterOptions,
  windowsScript,
} from '../src/main/updater.ts';

test('versions compare by number, and a release comes after its prereleases', () => {
  assert.equal(newerThan('v0.3.0', '0.2.0'), true);
  assert.equal(newerThan('0.10.0', '0.9.9'), true);
  assert.equal(newerThan('0.2.0', '0.2.0'), false);
  assert.equal(newerThan('0.1.9', '0.2.0'), false);
  assert.equal(newerThan('1.0.0', '1.0.0-beta.2'), true);
  assert.equal(newerThan('1.0.0-beta.10', '1.0.0-beta.9'), true);
  assert.equal(newerThan('1.0.0-beta', '1.0.0'), false);
});

test('each platform downloads the file electron-builder names for it', () => {
  assert.equal(
    assetName('0.3.0', 'win32', 'x64'),
    'Trivium-0.3.0-Windows-x64.zip',
  );
  assert.equal(
    assetName('0.3.0', 'darwin', 'arm64'),
    'Trivium-0.3.0-macOS-arm64.dmg',
  );
  assert.equal(
    assetName('0.3.0', 'darwin', 'x64'),
    'Trivium-0.3.0-macOS-x64.dmg',
  );
  assert.equal(assetName('0.3.0', 'win32', 'arm64'), undefined);
  assert.equal(assetName('0.3.0', 'linux', 'x64'), undefined);
});

test("an update replaces Trivium's folder on Windows and its bundle on macOS", () => {
  assert.equal(
    installTarget('win32', 'C:\\Apps\\Trivium\\Trivium.exe'),
    'C:\\Apps\\Trivium',
  );
  assert.equal(
    installTarget('darwin', '/Applications/Trivium.app/Contents/MacOS/Trivium'),
    '/Applications/Trivium.app',
  );
  assert.equal(installTarget('darwin', '/usr/local/bin/electron'), undefined);
});

const RELEASE = {
  tag_name: 'v0.3.0',
  html_url: 'https://github.com/SkarnerV/Trivium/releases/tag/v0.3.0',
  body: 'Notes',
  published_at: '2026-11-01T00:00:00Z',
  assets: [
    {
      name: 'Trivium-0.3.0-Windows-x64.zip',
      browser_download_url: 'https://example.test/win.zip',
      size: 10,
      digest: 'sha256:abc',
    },
    {
      name: 'Trivium-0.3.0-macOS-arm64.dmg',
      browser_download_url: 'https://example.test/arm.dmg',
      size: 20,
      digest: null,
    },
  ],
};

test("a newer release is read with this platform's download", () => {
  const found = readRelease(RELEASE, '0.2.0', 'win32', 'x64');
  assert.equal(found?.release.version, '0.3.0');
  assert.equal(found?.release.url, RELEASE.html_url);
  assert.deepEqual(found?.asset, {
    name: 'Trivium-0.3.0-Windows-x64.zip',
    url: 'https://example.test/win.zip',
    size: 10,
    digest: 'sha256:abc',
  });
  assert.equal(
    readRelease(RELEASE, '0.2.0', 'darwin', 'arm64')?.asset?.digest,
    undefined,
  );
  // Found, but with nothing to download for this platform.
  assert.equal(
    readRelease(RELEASE, '0.2.0', 'darwin', 'x64')?.asset,
    undefined,
  );
});

test('the running version, older ones, drafts and prereleases are not updates', () => {
  assert.equal(readRelease(RELEASE, '0.3.0', 'win32', 'x64'), undefined);
  assert.equal(readRelease(RELEASE, '0.4.0', 'win32', 'x64'), undefined);
  assert.equal(
    readRelease({...RELEASE, draft: true}, '0.2.0', 'win32', 'x64'),
    undefined,
  );
  assert.equal(
    readRelease({...RELEASE, prerelease: true}, '0.2.0', 'win32', 'x64'),
    undefined,
  );
  assert.equal(readRelease({}, '0.2.0', 'win32', 'x64'), undefined);
});

function updater(
  json: unknown,
  overrides: Partial<UpdaterOptions> = {},
): {updater: Updater; events: UpdateStatus[]} {
  const events: UpdateStatus[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'trivium-updater-'));
  const instance = new Updater({
    version: '0.2.0',
    platform: 'win32',
    arch: 'x64',
    execPath: join(dir, 'Trivium.exe'),
    packaged: true,
    portable: false,
    dir,
    fetch: async () => new Response(JSON.stringify(json), {status: 200}),
    emit: status => events.push(status),
    enabled: () => true,
    betas: () => false,
    confirmQuit: async () => true,
    quit: () => {},
    ...overrides,
  });
  return {updater: instance, events};
}

test('a check finds the release and says whether Trivium can install it', async () => {
  const {updater: found} = updater(RELEASE);
  const status = await found.check();
  assert.equal(status.state, 'available');
  assert.equal(
    status.state === 'available' && status.release.installable,
    true,
  );

  const fromSource = await updater(RELEASE, {packaged: false}).updater.check();
  assert.equal(
    fromSource.state === 'available' && fromSource.release.installable,
    false,
  );
  assert.match(
    fromSource.state === 'available' ? (fromSource.release.reason ?? '') : '',
    /source/,
  );

  const portable = await updater(RELEASE, {portable: true}).updater.check();
  assert.match(
    portable.state === 'available' ? (portable.release.reason ?? '') : '',
    /ZIP/,
  );

  assert.equal(
    (await updater({...RELEASE, tag_name: 'v0.2.0'}).updater.check()).state,
    'current',
  );
});

test('a check the user asked for reports a failure; a scheduled one keeps what it had', async () => {
  const failing = {fetch: async () => new Response('', {status: 403})};
  const manual = await updater(RELEASE, failing).updater.check(true);
  assert.equal(manual.state, 'error');
  assert.match(manual.state === 'error' ? manual.message : '', /rate limited/);

  const {updater: quiet, events} = updater(RELEASE, failing);
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal((await quiet.check(false)).state, 'idle');
  } finally {
    console.error = original;
  }
  assert.deepEqual(
    events.map(event => event.state),
    ['idle'],
  );
});

test('the newest tag in the releases feed is the latest release, leaving out prereleases', () => {
  const entry = (tag: string) =>
    `<link rel="alternate" type="text/html" href="https://github.com/SkarnerV/Trivium/releases/tag/${tag}"/>`;
  assert.equal(
    latestTag(
      [entry('v1.0.0-beta.1'), entry('v0.10.0'), entry('v0.9.0')].join('\n'),
    ),
    'v0.10.0',
  );
  assert.equal(latestTag(entry('v0.3.0-windows-zip.1')), undefined);
  assert.equal(latestTag('<feed></feed>'), undefined);
});

/** GitHub with the API out of requests: the website still has the feed and the download. */
function rateLimited(
  tag: string,
  input: {status?: number; body?: Uint8Array; asset?: number} = {},
): {fetch: UpdaterOptions['fetch']; requests: string[]} {
  const requests: string[] = [];
  return {
    requests,
    fetch: async (url, init) => {
      requests.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('api.github.com')) {
        return new Response('', {status: input.status ?? 403});
      }
      if (url.endsWith('releases.atom')) {
        return new Response(
          `<link href="https://github.com/SkarnerV/Trivium/releases/tag/${tag}"/>`,
        );
      }
      if (input.asset) {
        return new Response(null, {status: input.asset});
      }
      if (init?.method === 'HEAD') {
        return new Response(null, {headers: {'content-length': '10'}});
      }
      return new Response((input.body ?? new Uint8Array(10)).slice());
    },
  };
}

test('when the API is rate limited, the check finds the release on the website', async () => {
  const download =
    'GET https://github.com/SkarnerV/Trivium/releases/download/v0.3.0/Trivium-0.3.0-Windows-x64.zip';
  for (const status of [403, 429]) {
    const github = rateLimited('v0.3.0', {status});
    const {updater: found} = updater(RELEASE, {fetch: github.fetch});
    const result = await found.check();
    assert.equal(result.state, 'available');
    assert.equal(
      result.state === 'available' && result.release.installable,
      true,
    );
    assert.equal(
      result.state === 'available' && result.release.url,
      'https://github.com/SkarnerV/Trivium/releases/tag/v0.3.0',
    );
    assert.equal(github.requests.at(-1), download.replace('GET', 'HEAD'));
  }

  // The size from the website still catches a download cut short.
  const short = rateLimited('v0.3.0', {body: new Uint8Array(4)});
  const {updater: cut} = updater(RELEASE, {fetch: short.fetch});
  await cut.check();
  await assert.rejects(cut.install(), /incomplete \(4 of 10 bytes\)/);
  assert.equal(short.requests.at(-1), download);

  const missing = await updater(RELEASE, {
    fetch: rateLimited('v0.3.0', {asset: 404}).fetch,
  }).updater.check();
  assert.equal(
    missing.state === 'available' && missing.release.installable,
    false,
  );
  assert.match(
    missing.state === 'available' ? (missing.release.reason ?? '') : '',
    /no download/,
  );

  const same = rateLimited('v0.2.0');
  assert.equal(
    (await updater(RELEASE, {fetch: same.fetch}).updater.check()).state,
    'current',
  );
  assert.equal(
    same.requests.length,
    2,
    'nothing to download, so nothing to measure',
  );
});

test("a failure other than a rate limit doesn't fall back to the website", async () => {
  const github = rateLimited('v0.3.0', {status: 500});
  const result = await updater(RELEASE, {fetch: github.fetch}).updater.check();
  assert.match(result.state === 'error' ? result.message : '', /500/);
  assert.equal(github.requests.length, 1);
});

test("a download that doesn't match the release's checksum is not installed", async () => {
  const body = new Uint8Array(10);
  const release = {
    ...RELEASE,
    assets: [{...RELEASE.assets[0], digest: 'sha256:0000'}],
  };
  const {updater: instance} = updater(release, {
    fetch: async url =>
      url.includes('api.github.com')
        ? new Response(JSON.stringify(release))
        : new Response(body, {headers: {'content-length': '10'}}),
  });
  await instance.check();
  await assert.rejects(instance.install(), /checksum/);
  const status = instance.get();
  assert.equal(status.state, 'error');
  // The release stays, so the user can try again.
  assert.equal(status.state === 'error' && status.release?.version, '0.3.0');
});

test(
  "the Windows script swaps in the new version, keeps the user's other files, and starts Trivium",
  {skip: process.platform !== 'win32' && 'PowerShell script'},
  () => {
    const root = mkdtempSync(join(tmpdir(), 'trivium-swap-'));
    try {
      const target = join(root, 'Trivium');
      const staging = join(target, '.trivium-update');
      mkdirSync(join(target, 'resources', 'old-only'), {recursive: true});
      writeFileSync(join(target, 'resources', 'app.txt'), 'old');
      writeFileSync(
        join(target, 'resources', 'old-only', 'stale.txt'),
        'stale',
      );
      writeFileSync(join(target, 'notes.txt'), 'mine');
      mkdirSync(join(staging, 'resources'), {recursive: true});
      writeFileSync(join(staging, 'resources', 'app.txt'), 'new');
      writeFileSync(join(staging, 'added.txt'), 'added');
      // Stands in for Trivium.exe: a script that records it was started.
      const started = join(root, 'started.txt');
      const exe = join(root, 'start.cmd');
      writeFileSync(exe, `@echo started> "${started}"\r\n`);
      const log = join(root, 'failed.log');
      const script = join(root, 'install.ps1');
      // Any process that has already exited will do for the wait.
      writeFileSync(
        script,
        `\uFEFF${windowsScript({pid: 999999, source: staging, target, staging, exe, log})}`,
      );
      const result = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          script,
        ],
        {encoding: 'utf8'},
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        existsSync(log),
        false,
        existsSync(log) ? readFileSync(log, 'utf8') : '',
      );
      assert.equal(
        readFileSync(join(target, 'resources', 'app.txt'), 'utf8'),
        'new',
      );
      assert.equal(existsSync(join(target, 'resources', 'old-only')), false);
      assert.equal(readFileSync(join(target, 'added.txt'), 'utf8'), 'added');
      assert.equal(readFileSync(join(target, 'notes.txt'), 'utf8'), 'mine');
      assert.equal(existsSync(staging), false);
      assert.equal(existsSync(join(target, '.trivium-previous')), false);
      for (let i = 0; i < 50 && !existsSync(started); i++) {
        spawnSync('powershell.exe', [
          '-NoProfile',
          '-Command',
          'Start-Sleep -Milliseconds 100',
        ]);
      }
      assert.equal(existsSync(started), true);
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  },
);

test(
  'the Windows install script runs, and keeps running after Trivium exits, when started the way Trivium starts it',
  {skip: process.platform !== 'win32' && 'PowerShell script', timeout: 30_000},
  async () => {
    // A space and non-ASCII letters, as in many users' profile folders.
    const root = mkdtempSync(join(tmpdir(), 'trivium update 更新-'));
    try {
      // Separate empty files, only ever checked for: a file PowerShell writes while Node reads it fails one side or the other.
      const started = join(root, 'started');
      const outlived = join(root, 'outlived');
      const script = join(root, 'install.ps1');
      writeFileSync(
        script,
        `\uFEFFNew-Item -ItemType File -Path '${started}' | Out-Null\nStart-Sleep -Seconds 2\nNew-Item -ItemType File -Path '${outlived}' | Out-Null\n`,
      );
      // Stands in for Trivium: starts the script as restart() does, then exits at once. Node ends the children it
      // didn't start detached when it exits, and a PowerShell started detached never ran its script at all.
      const updater = pathToFileURL(
        join(import.meta.dirname, '..', 'src', 'main', 'updater.ts'),
      ).href;
      const parent = spawnSync(
        process.execPath,
        [
          '--experimental-strip-types',
          '--input-type=module',
          '-e',
          `
				import { launch, windowsLaunch } from ${JSON.stringify(updater)};
				launch(windowsLaunch(${JSON.stringify(script)}));
				setTimeout(() => process.exit(0), 300);
			`,
        ],
        {encoding: 'utf8'},
      );
      assert.equal(parent.status, 0, parent.stderr);
      for (let i = 0; i < 100 && !existsSync(outlived); i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.ok(existsSync(started), 'the script ran');
      assert.ok(
        existsSync(outlived),
        'the script kept running after Trivium exited',
      );
    } finally {
      // PowerShell can still be exiting. Each retry of `rm` tries again; `rmSync` gives up on the first EBUSY in Node 22.
      await rm(root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    }
  },
);

test("starting on Windows clears a version an earlier install left unpacked in Trivium's folder", async () => {
  const target = mkdtempSync(join(tmpdir(), 'trivium-install-'));
  const {updater: instance} = updater(RELEASE, {
    execPath: join(target, 'Trivium.exe'),
    enabled: () => false,
  });
  mkdirSync(join(target, '.trivium-update', 'resources'), {recursive: true});
  mkdirSync(join(target, '.trivium-previous'), {recursive: true});
  writeFileSync(join(target, 'notes.txt'), 'mine');
  try {
    await instance.start();
  } finally {
    instance.dispose();
  }
  assert.equal(existsSync(join(target, '.trivium-update')), false);
  assert.equal(existsSync(join(target, '.trivium-previous')), false);
  assert.equal(existsSync(join(target, 'notes.txt')), true);
  rmSync(target, {recursive: true, force: true});
});

/** A published release of `version` with a 10-byte Windows download. */
function published(version: string): typeof RELEASE {
  const release = structuredClone(RELEASE);
  release.tag_name = `v${version}`;
  release.html_url = `https://github.com/SkarnerV/Trivium/releases/tag/v${version}`;
  release.body = `- **Headline of ${version}.** More.`;
  release.assets = release.assets.slice(0, 1).map(asset => {
    asset.name = `Trivium-${version}-Windows-x64.zip`;
    asset.browser_download_url = `https://example.test/${version}.zip`;
    asset.digest = null;
    return asset;
  });
  return release;
}

const HISTORY = [
  published('0.19.0'),
  published('0.18.0'),
  {...published('0.17.1'), draft: true},
  {...published('0.17.0'), prerelease: true},
  published('0.16.0'),
  published('0.15.0'),
  published('0.14.1'),
  published('0.14.0'),
  published('0.13.0'),
  published('0.12.0'),
];

await test('the previous releases are the five published before this one, newest first', () => {
  const found = readPrevious(HISTORY, '0.18.0', 'win32', 'x64');
  assert.deepEqual(
    found.map(entry => entry.release.version),
    ['0.16.0', '0.15.0', '0.14.1', '0.14.0', '0.13.0'],
  );
  assert.equal(found[0]?.asset?.url, 'https://example.test/0.16.0.zip');
  assert.equal(
    readPrevious(HISTORY, '0.18.0', 'darwin', 'x64')[0]?.asset,
    undefined,
  );
  assert.deepEqual(readPrevious(HISTORY, '0.12.0', 'win32', 'x64'), []);
});

await test('the releases feed gives the five tags before this one, leaving out prereleases', () => {
  const feed = ['v0.19.0', 'v0.18.0', 'v0.17.0-beta.1', 'v0.17.0', 'v0.16.0']
    .concat(['v0.15.0', 'v0.14.0', 'v0.13.0', 'v0.12.0', 'v0.17.0'])
    .map(
      tag =>
        `<link href="https://github.com/SkarnerV/Trivium/releases/tag/${tag}"/>`,
    )
    .join('\n');
  assert.deepEqual(previousTags(feed, '0.18.0'), [
    'v0.17.0',
    'v0.16.0',
    'v0.15.0',
    'v0.14.0',
    'v0.13.0',
  ]);
});

await test('the previous releases are asked of GitHub once, and again only after a failure', async () => {
  const requests: string[] = [];
  let fail = true;
  const {updater: instance} = updater(HISTORY, {
    version: '0.18.0',
    fetch: url => {
      requests.push(url);
      if (fail) {
        fail = false;
        return Promise.resolve(new Response('', {status: 500}));
      }
      return Promise.resolve(new Response(JSON.stringify(HISTORY)));
    },
  });
  await assert.rejects(
    instance.previousReleases(),
    /Could not load releases: GitHub answered 500/,
  );
  const releases = await instance.previousReleases();
  assert.deepEqual(
    releases.map(release => [release.version, release.installable]),
    [
      ['0.16.0', true],
      ['0.15.0', true],
      ['0.14.1', true],
      ['0.14.0', true],
      ['0.13.0', true],
    ],
  );
  assert.equal(releases[0]?.notes, '- **Headline of 0.16.0.** More.');
  await instance.previousReleases();
  assert.equal(requests.length, 2);
  assert.match(requests[1] ?? '', /\/releases\?per_page=30$/);

  const fromSource = updater(HISTORY, {version: '0.18.0', packaged: false});
  const [first] = await fromSource.updater.previousReleases();
  assert.equal(first?.installable, false);
  assert.match(
    first?.reason ?? '',
    /running from source. Check out an earlier tag/,
  );
});

await test('when the API is rate limited, the previous releases come from the feed in one more request', async () => {
  const github = rateLimited('v0.17.0', {body: new Uint8Array(4)});
  const {updater: instance} = updater(HISTORY, {
    version: '0.18.0',
    fetch: github.fetch,
  });
  const [release] = await instance.previousReleases();
  assert.equal(release?.version, '0.17.0');
  assert.equal(release?.installable, true);
  assert.equal(
    release?.url,
    'https://github.com/SkarnerV/Trivium/releases/tag/v0.17.0',
  );
  assert.equal(github.requests.length, 2, 'no request to measure downloads');

  // With no size from GitHub, the download's own length still catches one cut short.
  const cut = rateLimited('v0.17.0', {body: new Uint8Array(4)});
  const short = updater(HISTORY, {
    version: '0.18.0',
    fetch: (url, init) =>
      url.endsWith('.zip')
        ? Promise.resolve(
            new Response(new Uint8Array(4), {
              headers: {'content-length': '10'},
            }),
          )
        : cut.fetch(url, init),
  });
  await short.updater.previousReleases();
  await assert.rejects(
    short.updater.installPrevious('0.17.0'),
    /incomplete \(4 of 10 bytes\)/,
  );
});

await test('only a listed previous release is installed, and a failed one can be tried again', async () => {
  const {updater: instance} = updater(HISTORY, {
    version: '0.18.0',
    fetch: url =>
      Promise.resolve(
        url.includes('api.github.com')
          ? new Response(JSON.stringify(HISTORY))
          : new Response(new Uint8Array(4)),
      ),
  });
  await assert.rejects(
    instance.installPrevious('0.16.0'),
    /not one of the previous releases/,
  );
  await instance.previousReleases();
  await assert.rejects(
    instance.installPrevious('0.19.0'),
    /not one of the previous releases/,
  );
  await assert.rejects(instance.installPrevious('0.16.0'), /incomplete/);
  const status = instance.get();
  assert.equal(status.state === 'error' && status.release?.version, '0.16.0');
  await assert.rejects(instance.install(), /incomplete/);
});

await test('a second click while an install starts does not start another', async () => {
  let downloads = 0;
  const {updater: instance} = updater(HISTORY, {
    version: '0.18.0',
    fetch: url => {
      if (url.includes('api.github.com')) {
        const list = url.includes('per_page');
        return Promise.resolve(
          new Response(JSON.stringify(list ? HISTORY : HISTORY[0])),
        );
      }
      downloads++;
      // Shorter than the release says, so the install ends before it unpacks anything.
      return Promise.resolve(new Response(new Uint8Array(4)));
    },
  });
  await instance.previousReleases();
  await instance.check();
  const first = instance.install();
  assert.equal(instance.get().state, 'downloading', 'the button goes at once');
  const second = instance.install();
  const previous = instance.installPrevious('0.16.0');
  await Promise.all([
    assert.rejects(first, /incomplete/),
    second,
    assert.rejects(previous, /Wait for the version being installed/),
  ]);
  assert.equal(downloads, 1);

  // After a failure, Try again is one install too.
  await Promise.all([
    assert.rejects(instance.install(), /incomplete/),
    instance.install(),
  ]);
  assert.equal(downloads, 2);
});

for (const status of [200, 500]) {
  await test(`a check answered ${status} during an install leaves the install's status alone`, async () => {
    const answers: Array<(response: Response) => void> = [];
    const later = () =>
      new Promise<Response>(resolve => {
        answers.push(resolve);
      });
    let checks = 0;
    const {updater: instance} = updater(RELEASE, {
      fetch: url =>
        url.includes('api.github.com') && ++checks === 1
          ? Promise.resolve(new Response(JSON.stringify(RELEASE)))
          : later(),
    });
    await instance.check();
    const check = instance.check(false);
    const install = instance.install();
    answers[0]?.(new Response(JSON.stringify(RELEASE), {status}));
    assert.equal((await check).state, 'downloading');
    assert.equal(instance.get().state, 'downloading');
    while (answers.length < 2) {
      await new Promise(resolve => setImmediate(resolve));
    }
    answers[1]?.(new Response('', {status: 404}));
    await assert.rejects(install, /404/);
  });
}

await test("a release's summary is the bold lead-ins of its notes, not its downloads", () => {
  const notes = [
    'Trivium 0.17.0 gives the side panel browser-style tabs.',
    '',
    "- **Side panel:** tabs look and behave like a browser's.",
    '- **Launch.** One pill.',
    '- Plain item.',
    '',
    '### Downloads',
    '',
    '- **Windows x64:** download the ZIP.',
  ].join('\n');
  assert.equal(headlines(notes), 'Side panel · Launch');
  assert.equal(headlines('Notes'), '');
});

await test('with betas on, the check offers the newest release, a prerelease too, and the feed fallback does the same', async () => {
  const beta = {...published('0.20.0-beta.1'), prerelease: true};
  const draft = {...published('0.21.0'), draft: true};
  const list = [published('0.19.0'), draft, beta];
  const requests: string[] = [];
  const fetch: UpdaterOptions['fetch'] = url => {
    requests.push(url);
    return Promise.resolve(new Response(JSON.stringify(list)));
  };

  const on = await updater(null, {
    version: '0.19.0',
    betas: () => true,
    fetch,
  }).updater.check();
  assert.equal(on.state === 'available' && on.release.version, '0.20.0-beta.1');
  assert.deepEqual(requests, [
    'https://api.github.com/repos/SkarnerV/Trivium/releases?per_page=30',
  ]);

  const stable = await updater(published('0.19.0'), {
    version: '0.20.0-beta.1',
    betas: () => true,
    fetch: () =>
      Promise.resolve(
        new Response(JSON.stringify([published('0.20.0'), beta])),
      ),
  }).updater.check();
  assert.equal(
    stable.state === 'available' && stable.release.version,
    '0.20.0',
  );

  assert.equal(
    (await updater(beta, {version: '0.19.0'}).updater.check()).state,
    'current',
  );

  const feed = rateLimited('v0.3.0-beta.1');
  const fromFeed = await updater(null, {
    betas: () => true,
    fetch: feed.fetch,
  }).updater.check();
  assert.equal(
    fromFeed.state === 'available' && fromFeed.release.version,
    '0.3.0-beta.1',
  );
  assert.equal(
    (
      await updater(null, {
        fetch: rateLimited('v0.3.0-beta.1').fetch,
      }).updater.check()
    ).state,
    'error',
  );
});
