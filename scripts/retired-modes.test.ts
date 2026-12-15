import assert from 'node:assert/strict';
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
import test, {after} from 'node:test';
import {DialogBroker} from '../src/main/dialogs.ts';
import {ServiceTracker} from '../src/main/services.ts';
import {SettingsStore} from '../src/main/settings.ts';

/** Research and Write are gone. What their sessions and settings left on this computer stays as it was. */

const home = mkdtempSync(join(tmpdir(), 'trivium-retired-'));
Object.assign(process.env, {
  PI_CODING_AGENT_DIR: join(home, 'agent'),
  TRIVIUM_HOME: join(home, 'trivium'),
  PI_OFFLINE: '1',
});
mkdirSync(join(home, 'trivium'), {recursive: true});

// Reads the agent folder and Trivium's home when it loads, so it comes after they are set.
const {SessionHost} = await import('../src/main/host.ts');

function writeSession(id: string): string {
  const dir = join(home, 'agent', 'sessions', '--project--');
  mkdirSync(dir, {recursive: true});
  const path = join(dir, `${id}.jsonl`);
  const timestamp = new Date().toISOString();
  const lines = [
    {type: 'session', version: 3, id, timestamp, cwd: join(home, 'project')},
    {
      type: 'message',
      id: `${id}-1`,
      parentId: null,
      timestamp,
      message: {role: 'user', content: `Hello from ${id}`, timestamp: 1},
    },
  ];
  writeFileSync(
    path,
    lines.map(line => JSON.stringify(line)).join('\n') + '\n',
  );
  return path;
}

after(() => rmSync(home, {recursive: true, force: true}));

void test('Research and Write sessions stay on disk and in the index, but Trivium leaves them out', async () => {
  const code = writeSession('coded');
  writeSession('from-the-cli');
  const research = writeSession('researched');
  const write = writeSession('written');
  const index = join(home, 'trivium', 'session-apps.json');
  writeFileSync(
    index,
    JSON.stringify({coded: 'code', researched: 'research', written: 'write'}),
  );
  const services = new ServiceTracker({
    file: join(home, 'trivium', 'services.json'),
    emit: () => {},
  });
  const host = new SessionHost({
    emit: () => {},
    broker: new DialogBroker(() => {}),
    indexFile: index,
    settings: new SettingsStore(join(home, 'trivium', 'settings.json')),
    onDone: () => {},
    services,
  });
  await host.init();
  try {
    const listed = await host.listSessions();
    assert.deepEqual(listed.map(session => session.id).sort(), [
      'coded',
      'from-the-cli',
    ]);
    assert.ok(listed.every(session => session.app === 'code'));
    await assert.rejects(host.openSession(research), /no longer exists/);
    await assert.rejects(host.openSession(write), /no longer exists/);

    // Saving the index again, here by deleting a Code session, keeps their tags.
    await host.deleteSessions([code], path => rm(path));
    assert.deepEqual(JSON.parse(readFileSync(index, 'utf8')), {
      researched: 'research',
      written: 'write',
    });
    assert.ok(existsSync(research));
    assert.ok(existsSync(write));
  } finally {
    host.dispose();
    services.dispose();
  }
});

void test("Research and Write's settings stay in the file when Code's are saved", async () => {
  const file = join(home, 'trivium', 'old-settings.json');
  const research = {
    model: 'provider/fast',
    disabled: [],
    added: [],
    removed: [],
    disabledSkills: [],
  };
  writeFileSync(file, JSON.stringify({apps: {research}}));
  const settings = new SettingsStore(file);
  assert.deepEqual(settings.app('code').disabled, []);
  await settings.update({
    apps: {code: {...settings.app('code'), model: 'provider/strong'}},
  });
  const saved = Object.fromEntries(
    Object.entries(new SettingsStore(file).get().apps),
  );
  assert.deepEqual(saved.research, research);
  assert.equal(saved.code?.model, 'provider/strong');
});
