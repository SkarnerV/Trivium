import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test, {after} from 'node:test';
import {gzipSync} from 'node:zlib';
import {AcpRegistry, readRegistry} from '../src/main/acp-registry.ts';
import type {Fetch} from '../src/main/download.ts';

const root = realpathSync.native(
  mkdtempSync(join(tmpdir(), 'trivium-acp-registry-')),
);
after(() => rm(root, {recursive: true, force: true}));
let folders = 0;
const newDir = () => join(root, `agents-${++folders}`);

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"/>';
const platform = `${{darwin: 'darwin', win32: 'windows'}[process.platform as string] ?? 'linux'}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`;

const agent = (id: string, distribution: object, more: object = {}) => ({
  id,
  name: `Agent ${id}`,
  version: '1.2.3',
  description: `What ${id} does`,
  icon: `https://cdn.test/${id}.svg`,
  distribution,
  ...more,
});
const build = (more: object = {}) => ({
  binary: {
    [platform]: {
      archive: 'https://cdn.test/agent.tar.gz',
      cmd: './bin/agent',
      ...more,
    },
  },
});

/** Answers from a map of addresses to bodies, and counts what was asked. */
function web(pages: Record<string, string | Buffer>) {
  const asked: string[] = [];
  const fetch: Fetch = url => {
    asked.push(url);
    const page = pages[url];
    return Promise.resolve(
      page === undefined
        ? new Response('', {status: 404})
        : new Response(typeof page === 'string' ? page : new Uint8Array(page)),
    );
  };
  return {fetch, asked, pages};
}
const REGISTRY =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';

interface Packed {
  path: string;
  text?: string;
  /** Where a link points, for a link. */
  link?: string;
}

/** A .tar.gz of these files, whatever their paths are. */
function tarball(files: Packed[]): Buffer {
  const blocks = files.flatMap(({path, text = '', link}) => {
    const header = Buffer.alloc(512);
    header.write(path, 0);
    header.write('0000755\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${text.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.write('        ', 148);
    header.write(link === undefined ? '0' : '2', 156);
    header.write(link ?? '', 157);
    header.write('ustar\x0000', 257);
    const sum = header.reduce((total, byte) => total + byte, 0);
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    const body = Buffer.alloc(Math.ceil(text.length / 512) * 512);
    body.write(text);
    return [header, body];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

const sha256 = (data: Buffer) =>
  createHash('sha256').update(data).digest('hex');

/** Installs the one agent a registry lists, from a download with these bytes. */
async function install(download: Buffer, more: object = {}) {
  const dir = newDir();
  const {fetch} = web({
    [REGISTRY]: JSON.stringify({agents: [agent('one', build(more))]}),
    'https://cdn.test/agent.tar.gz': download,
    'https://cdn.test/agent': download,
  });
  const registry = new AcpRegistry({dir, fetch});
  const [entry] = await registry.list();
  assert.ok(entry);
  return {dir, registry, started: registry.install(entry)};
}

void test('an agent runs from its build for this computer, else with npx, else with uvx', () => {
  const npx = {npx: {package: '@acme/agent@1.2.3', args: ['--acp']}};
  const uvx = {uvx: {package: 'agent==1.2.3', env: {ACP: '1'}}};
  const read = (distribution: object) =>
    readRegistry({agents: [agent('one', distribution)]})[0]?.distribution;
  assert.equal(read({...uvx, ...npx, ...build()})?.kind, 'binary');
  assert.deepEqual(read({...uvx, ...npx}), {
    kind: 'npx',
    package: '@acme/agent@1.2.3',
    args: ['--acp'],
    env: {},
  });
  assert.deepEqual(read(uvx), {
    kind: 'uvx',
    package: 'agent==1.2.3',
    args: [],
    env: {ACP: '1'},
  });
  // A build for other computers only: nothing here can run it.
  assert.equal(
    read({binary: {'plan9-mips': {archive: 'https://a.test/a', cmd: './a'}}}),
    undefined,
  );
});

void test('what a registry lists wrongly is left out', () => {
  const npx = (name: string) => ({npx: {package: name}});
  const good = npx('agent@1.0.0');
  const listed = [
    agent('../up', good),
    agent('a/b', good),
    agent('a.b', good),
    agent('version', good, {version: '../1'}),
    agent('nameless', good, {name: ' '}),
    agent('unpinned', npx('agent')),
    agent('option', npx('--yes@1.0.0')),
    agent('shell', npx('agent@1.0.0; rm -rf ~')),
    agent('args', {npx: {package: 'agent@1.0.0', args: [1]}}),
    agent('plain-http', build({archive: 'http://cdn.test/agent.tar.gz'})),
    agent('leaves', build({cmd: '../../bin/sh'})),
    agent('absolute', build({cmd: '/bin/sh'})),
    agent('drive', build({cmd: 'C:\\Windows\\cmd.exe'})),
    agent('installer', build({archive: 'https://cdn.test/agent.dmg'})),
    agent('checksum', build({sha256: 'abc'})),
    agent('none', {}),
    null,
    'text',
  ];
  assert.deepEqual(readRegistry({agents: listed}), []);
  assert.deepEqual(readRegistry({}), []);
  assert.deepEqual(readRegistry(undefined), []);
  // The same id twice is listed once.
  assert.equal(
    readRegistry({agents: [agent('one', good), agent('one', good)]}).length,
    1,
  );
});

void test('the list is asked for again after an hour, and the saved copy serves offline', async () => {
  const dir = newDir();
  const npx = {npx: {package: 'agent@1.0.0'}};
  const pages: Record<string, string> = {
    [REGISTRY]: JSON.stringify({agents: [agent('one', npx)]}),
    'https://cdn.test/one.svg': LOGO,
  };
  const {fetch, asked} = web(pages);
  const registry = new AcpRegistry({dir, fetch});
  assert.deepEqual(registry.entries(), []);
  const names = async (from: AcpRegistry, maxAge?: number) =>
    (await from.list(maxAge)).map(entry => entry.id);
  assert.deepEqual(await Promise.all([names(registry), names(registry)]), [
    ['one'],
    ['one'],
  ]);
  assert.equal(registry.logo('one'), LOGO);
  assert.equal(asked.length, 2, 'the list and one logo, asked for once');
  await names(registry);
  assert.equal(asked.length, 2, 'still fresh');

  // A new version, read by a new start; a logo that can't be had keeps the last one.
  pages[REGISTRY] = JSON.stringify({
    agents: [agent('one', npx), agent('two', npx)],
  });
  delete pages['https://cdn.test/one.svg'];
  const next = new AcpRegistry({dir, fetch});
  assert.deepEqual(
    next.entries().map(entry => entry.id),
    ['one'],
  );
  assert.deepEqual(await names(next, 0), ['one', 'two']);
  assert.equal(next.logo('one'), LOGO);
  assert.equal(next.logo('two'), undefined);

  // Offline, or answered by something that isn't the registry, the copy stays.
  delete pages[REGISTRY];
  assert.deepEqual(await names(next, 0), ['one', 'two']);
  pages[REGISTRY] = '<html>Sign in to this network</html>';
  assert.deepEqual(await names(next, 0), ['one', 'two']);
  pages[REGISTRY] = '{"agents": []}';
  assert.deepEqual(await names(next, 0), ['one', 'two']);
});

void test('without a saved copy, a registry that cannot be reached says so', async () => {
  const registry = new AcpRegistry({dir: newDir(), fetch: web({}).fetch});
  await assert.rejects(registry.list(), /can't be reached: HTTP 404/);
});

void test('a build is downloaded, unpacked and made runnable in a folder of its own', async () => {
  const archive = tarball([
    {path: './bin/agent', text: '#!/bin/sh\n'},
    {path: 'lib/data', text: 'x'},
  ]);
  const {dir, registry, started} = await install(archive, {
    sha256: sha256(archive).toUpperCase(),
    args: ['acp'],
  });
  const {command, args} = await started;
  assert.equal(command, join(dir, 'one', '1.2.3', 'bin', 'agent'));
  assert.deepEqual(args, ['acp']);
  assert.equal(readFileSync(command, 'utf8'), '#!/bin/sh\n');
  if (process.platform !== 'win32') {
    assert.equal(statSync(command).mode & 0o777, 0o755);
  }
  assert.deepEqual(readdirSync(join(dir, 'one')), ['1.2.3']);

  // Only the version in use is kept, then nothing.
  writeFileSync(join(dir, 'one', '1.0.0'), '');
  await registry.remove('one', '1.2.3');
  assert.deepEqual(readdirSync(join(dir, 'one')), ['1.2.3']);
  await registry.remove('one');
  assert.equal(existsSync(join(dir, 'one')), false);
});

void test('a download that is the program itself goes where the registry says', async () => {
  const {dir, started} = await install(Buffer.from('program'), {
    archive: 'https://cdn.test/agent',
  });
  assert.equal(readFileSync((await started).command, 'utf8'), 'program', dir);
});

void test('a download with the wrong checksum, an unsafe path or no program is refused, and nothing of it stays', async () => {
  const good = {path: 'bin/agent', text: 'x'};
  const cases: Array<[Packed[], object, RegExp]> = [
    [[good], {sha256: '0'.repeat(64)}, /doesn't match/],
    [[good, {path: '../../escaped', text: 'x'}], {}, /tar/],
    [[{path: 'bin/other', text: 'x'}], {}, /no bin\/agent/],
    [[{path: 'bin/agent', link: '/bin/sh'}], {}, /no bin\/agent|tar/],
  ];
  for (const [files, more, message] of cases) {
    const {dir, started} = await install(tarball(files), more);
    await assert.rejects(started, message);
    assert.deepEqual(readdirSync(join(dir, 'one')), []);
    assert.equal(existsSync(join(dir, 'escaped')), false);
  }
});

void test('an agent that comes as a package is left for npx or uvx to download', async () => {
  const registry = new AcpRegistry({dir: newDir(), fetch: web({}).fetch});
  const started = (distribution: object) => {
    const [entry] = readRegistry({agents: [agent('one', distribution)]});
    assert.ok(entry);
    return registry.install(entry);
  };
  assert.deepEqual(
    await started({npx: {package: '@acme/agent@1.2.3', args: ['--acp']}}),
    {command: 'npx', args: ['-y', '@acme/agent@1.2.3', '--acp']},
  );
  assert.deepEqual(await started({uvx: {package: 'agent==1.2.3'}}), {
    command: 'uvx',
    args: ['agent==1.2.3'],
  });
});
