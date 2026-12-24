import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import test, {after, afterEach} from 'node:test';
import {builtInPackages} from '../src/shared/recommended.ts';
import type {
  DialogAnswer,
  DialogRequest,
  HostEvent,
} from '../src/shared/protocol.ts';
import {ModelServer, messageText} from './real/model-server.ts';

/**
 * The design tool, from the drafts it writes to the answer the model hears, with the real pi SDK on throwaway folders
 * and a scripted model. The folders go in the environment before anything reads it.
 */

const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'trivium-design-')));
const folders = {
  agent: join(dir, 'agent'),
  home: join(dir, 'trivium'),
  project: join(dir, 'project'),
};
for (const folder of Object.values(folders)) {
  mkdirSync(folder, {recursive: true});
}
Object.assign(process.env, {
  PI_CODING_AGENT_DIR: folders.agent,
  TRIVIUM_HOME: folders.home,
  PI_OFFLINE: '1',
});
delete process.env.TRIVIUM_DEV_FAUX;

const model = new ModelServer();
writeFileSync(
  join(folders.agent, 'models.json'),
  JSON.stringify({
    providers: {
      scripted: {
        baseUrl: await model.start(),
        api: 'openai-completions',
        apiKey: 'none',
        models: [{id: 'scripted', contextWindow: 200_000, maxTokens: 8000}],
      },
    },
  }),
);
writeFileSync(
  join(folders.agent, 'settings.json'),
  JSON.stringify({defaultProvider: 'scripted', defaultModel: 'scripted'}),
);
writeFileSync(
  join(folders.home, 'settings.json'),
  JSON.stringify({
    apps: {
      code: {
        disabled: [],
        added: [],
        removed: builtInPackages('code'),
        disabledSkills: [],
      },
    },
  }),
);
const childGate = join(folders.home, 'child-permissions.mjs');
writeFileSync(childGate, 'export default () => {};\n');

const {SessionHost} = await import('../src/main/host.ts');
const {SettingsStore} = await import('../src/main/settings.ts');
const {DialogBroker} = await import('../src/main/dialogs.ts');
const {ServiceTracker} = await import('../src/main/services.ts');
const {ReaderStore} = await import('../src/main/reader.ts');
const {designsDir, MAX_BOARDS, saveDesign, sessionDesigns} =
  await import('../src/main/designs.ts');
const {parseCanvas} = await import('../src/main/canvas.ts');
const {profileFor} = await import('../src/main/apps.ts');

let events: HostEvent[] = [];
const emit = (event: HostEvent) => void events.push(event);
const broker = new DialogBroker(emit);
const services = new ServiceTracker({
  file: join(folders.home, 'services.json'),
  emit: () => {},
});
const host = new SessionHost({
  emit,
  broker,
  indexFile: join(folders.home, 'session-apps.json'),
  settings: new SettingsStore(join(folders.home, 'settings.json')),
  onDone: () => {},
  services,
  childGate,
});
await host.init();

afterEach(() => {
  events = [];
  model.scripts.clear();
});

after(async () => {
  host.dispose();
  services.dispose();
  await model.stop();
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

const board = (title: string, html = `<h1>${title}</h1>`) => ({
  title,
  html,
  width: 1280,
  height: 800,
});
const drafts = join(dir, 'drafts');
const canvasOf = (file: string) => {
  const canvas = parseCanvas(readFileSync(file, 'utf8'));
  assert.ok(!('problem' in canvas));
  return canvas;
};

void test('boards are laid out to show large in a tall panel: pages stacked, phones side by side', async () => {
  const places = async (name: string, width: number, count: number) => {
    const saved = await saveDesign(drafts, {
      name,
      boards: Array.from({length: count}, (_, n) => ({
        ...board(`Screen ${n}`),
        width,
      })),
    });
    assert.equal(basename(saved.file), `${name}.canvas.json`);
    const canvas = canvasOf(saved.file);
    assert.equal(canvas.title, name);
    return canvas.boards.map(({x, y}) => [x, y]);
  };
  assert.deepEqual(await places('one', 1280, 1), [[0, 0]]);
  assert.deepEqual(await places('pages', 1280, 3), [
    [0, 0],
    [0, 960],
    [0, 1920],
  ]);
  assert.deepEqual(await places('grid', 1280, 4), [
    [0, 0],
    [1360, 0],
    [0, 960],
    [1360, 960],
  ]);
  assert.deepEqual(await places('phones', 390, 3), [
    [0, 0],
    [470, 0],
    [940, 0],
  ]);
});

void test('a later call replaces the boards it names, where they are, and keeps the others', async () => {
  const first = await saveDesign(drafts, {
    name: 'Inbox',
    css: 'h1 { color: red }',
    boards: [board('List'), board('Table')],
  });
  const folder = dirname(first.file);
  const old = new Date(Date.now() - 60_000);
  utimesSync(join(folder, 'table.html'), old, old);
  const second = await saveDesign(drafts, {
    name: 'inbox',
    boards: [{...board('list', '<h1>Denser</h1>'), width: 390}, board('Split')],
  });
  assert.equal(second.file, first.file);
  assert.deepEqual(
    second.boards.map(({title}) => title),
    ['list', 'Table', 'Split'],
  );
  assert.match(readFileSync(join(folder, 'list.html'), 'utf8'), /Denser/);
  assert.equal(canvasOf(second.file).boards[1].x, 390 + 80);
  assert.equal(
    readFileSync(join(folder, 'styles.css'), 'utf8'),
    'h1 { color: red }',
    'the styles stay when a call sends none',
  );
  const before = statSync(join(folder, 'table.html')).mtimeMs;
  assert.equal(Math.round(before), old.getTime(), 'a kept board is untouched');
  await saveDesign(drafts, {
    name: 'Inbox',
    css: 'h1 { color: blue }',
    boards: [board('List')],
  });
  assert.ok(
    statSync(join(folder, 'table.html')).mtimeMs > before,
    'new styles make every board reload',
  );
});

void test("a board's page loads the shared styles ahead of its own", async () => {
  const saved = await saveDesign(drafts, {
    name: 'Pages',
    boards: [
      board('Part', '<header>Hi</header>'),
      board(
        'Whole',
        '<!DOCTYPE html><html lang="en"><head><style>h1{}</style></head><body><header>$&</header></body></html>',
      ),
      board('Headless', '<html><body><header>Hi</header></body></html>'),
    ],
  });
  const read = (name: string) =>
    readFileSync(join(dirname(saved.file), name), 'utf8');
  const link = '<link rel="stylesheet" href="styles.css">';
  assert.match(read('part.html'), /<title>Part<\/title>/);
  assert.ok(
    read('part.html').indexOf(link) < read('part.html').indexOf('<header>'),
  );
  assert.match(
    read('whole.html'),
    /<head>\n<link rel="stylesheet" href="styles\.css">\n<style>/,
  );
  assert.match(read('whole.html'), /\$&/);
  assert.match(read('headless.html'), /^<html>\n<link /);
});

void test('names in any language make files, and ones that clash or say nothing are refused', async () => {
  const saved = await saveDesign(drafts, {
    name: '通知设置',
    boards: [board('一覧／表'), board('CON'), board('../../Escape')],
  });
  assert.equal(basename(saved.file), '通知设置.canvas.json');
  assert.deepEqual(
    saved.boards.map(({file}) => file),
    ['一覧-表.html', 'con-.html', 'escape.html'],
  );
  const refused = (name: string, titles: string[]) =>
    saveDesign(drafts, {name, boards: titles.map(title => board(title))});
  await assert.rejects(refused('Clash', ['A/B', 'a b']), /title of its own/);
  await assert.rejects(refused('../..', ['A']), /plain words/);
  await assert.rejects(
    refused(
      'Many',
      Array.from({length: MAX_BOARDS + 1}, (_, n) => `Screen ${n}`),
    ),
    /up to 12 boards/,
  );
  assert.ok(!existsSync(join(drafts, 'many')), 'and nothing is written');
});

void test("a session's designs stay in a folder of its own", () => {
  assert.equal(sessionDesigns('0199-ab'), join(designsDir, '0199-ab'));
  for (const id of ['', '.', '..', '../x', 'a/b', 'a\\b', 'C:', 'a. ']) {
    assert.throws(() => sessionDesigns(id), /isn't a session's id/, id);
  }
});

void test('when to draw is in the tool, not the system prompt', () => {
  assert.doesNotMatch(
    profileFor('code').appendSystemPrompt ?? '',
    /canvas|mockup/i,
  );
});

type Question = Extract<DialogRequest, {kind: 'design'}>;

async function until<T>(what: string, read: () => T | undefined): Promise<T> {
  const end = Date.now() + 15_000;
  for (;;) {
    const value = read();
    if (value) {
      return value;
    }
    if (Date.now() > end) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await new Promise(done => setTimeout(done, 5));
  }
}

const question = () =>
  until('the question', () =>
    events
      .flatMap(event =>
        event.type === 'dialog' && event.request.kind === 'design'
          ? [event.request]
          : [],
      )
      .at(-1),
  );
const settled = (path: string) =>
  until(
    'the run to end',
    () =>
      events
        .flatMap(event =>
          event.type === 'status' && event.path === path ? [event] : [],
        )
        .at(-1)?.running === false,
  );

/** Has the model call the tool with `input`, and gives what it heard back. */
async function draw(
  input: Record<string, unknown>,
  respond?: (question: Question, path: string) => DialogAnswer | undefined,
) {
  let heard = '';
  events = [];
  model.scripts.set('draw', [
    () => ({tools: [{name: 'design', input}]}),
    messages => {
      heard = messages.slice(-1).map(messageText).join('');
      return {text: 'Done.'};
    },
  ]);
  const {path, id} = await host.newSession({
    app: 'code',
    cwd: folders.project,
  });
  await host.send(path, '@@draw@@', 'prompt');
  if (respond) {
    const asked = await question();
    const answer = respond(asked, path);
    if (answer) {
      broker.answer(asked.id, answer);
    }
  }
  await until('the reply', () => heard);
  await settled(path);
  return {path, id, heard};
}

const SETTINGS = {
  name: 'Notification settings',
  boards: [board('One list'), board('Table by channel')],
};
const ASKED = {...SETTINGS, question: 'Which layout should I build?'};

void test('the run waits for a pick, and the model hears which board to build', async () => {
  const {path, heard} = await draw(ASKED, (asked, session) => {
    assert.equal(asked.title, 'Which layout should I build?');
    assert.equal(asked.sessionPath, session);
    assert.deepEqual(asked.boards, [
      {file: 'one-list.html', title: 'One list'},
      {file: 'table-by-channel.html', title: 'Table by channel'},
    ]);
    const shows = events.findIndex(event => event.type === 'canvas_show');
    const asks = events.findIndex(event => event.type === 'dialog');
    assert.ok(shows >= 0 && shows < asks, 'the canvas is up before it asks');
    return {board: 'table-by-channel.html'};
  });
  assert.match(heard, /picked "Table by channel"/);
  assert.match(heard, /table-by-channel\.html/);
  const step = events
    .flatMap(event => (event.type === 'run' ? event.run.steps : []))
    .findLast(step => step.tool === 'design');
  assert.equal(step?.target, 'Notification settings');
  assert.equal(step?.meta, 'Table by channel');
  assert.ok(step?.canvas);
  // Preview opens the draft, outside the project, with only the design's own folder to load from.
  const target = await host.previewTarget(path, step.canvas);
  assert.equal(target.file, step.canvas);
  assert.equal(target.root, dirname(step.canvas));
});

void test('a chat previews files in the folder chats share, and none outside it', async () => {
  const {path, cwd} = await host.newSession({app: 'code'});
  writeFileSync(join(cwd, 'deck.pptx'), 'deck');
  writeFileSync(join(folders.home, 'private.txt'), 'private');
  assert.deepEqual(await host.previewTarget(path, './deck.pptx'), {
    file: join(cwd, 'deck.pptx'),
    root: cwd,
    rel: 'deck.pptx',
  });
  for (const outside of [
    '../private.txt',
    join(folders.home, 'private.txt'),
    join(folders.home, 'settings.json'),
  ]) {
    await assert.rejects(host.previewTarget(path, outside), /can be previewed/);
  }
});

void test('a change, or leaving it to the agent, is what the model hears', async () => {
  const change = await draw(ASKED, () => ({change: 'Make the rows denser'}));
  assert.match(change.heard, /Make the rows denser/);
  assert.match(change.heard, /again with the name "Notification settings"/);
  const left = await draw(ASKED, () => ({youPick: true}));
  assert.match(left.heard, /leaves the choice to you/);
  for (const answer of [{cancelled: true}, {board: 'gone.html'}] as const) {
    const closed = await draw(ASKED, () => answer);
    assert.match(closed.heard, /Don't build any of these yet/);
  }
});

void test('without a question the canvas shows and the run carries on', async () => {
  const {heard} = await draw(SETTINGS);
  assert.match(heard, /on screen in the Preview panel, with 2 boards/);
  assert.ok(events.some(event => event.type === 'canvas_show'));
  assert.ok(!events.some(event => event.type === 'dialog'));
});

void test('a call that does not fit is refused before anything is drawn', async () => {
  const {heard} = await draw({name: 'Empty', boards: []});
  assert.match(heard, /boards/);
  assert.ok(!events.some(event => event.type === 'canvas_show'));
});

void test('stopping the run takes the question away', async () => {
  model.scripts.set('draw', [
    () => ({tools: [{name: 'design', input: ASKED}]}),
  ]);
  const {path} = await host.newSession({app: 'code', cwd: folders.project});
  await host.send(path, '@@draw@@', 'prompt');
  const asked = await question();
  assert.ok(broker.hasPending(path));
  await host.abort(path);
  assert.ok(!broker.hasPending(path));
  assert.ok(
    events.some(
      event => event.type === 'dialog_closed' && event.id === asked.id,
    ),
  );
});

void test("deleting a session deletes its designs, also one that is open in Preview, and no other session's", async () => {
  const kept = await draw(SETTINGS);
  const gone = await draw(SETTINGS);
  const [keptDir, goneDir] = [sessionDesigns(kept.id), sessionDesigns(gone.id)];
  assert.ok(existsSync(keptDir) && existsSync(goneDir));
  const reader = new ReaderStore(() => {});
  try {
    const canvas = join(
      goneDir,
      'notification-settings',
      'notification-settings.canvas.json',
    );
    const opened = await reader.open(canvas, dirname(canvas), canvas);
    assert.equal(opened.canvas?.boards.length, 2);
    await host.deleteSessions([gone.path], path => rm(path));
    assert.ok(!existsSync(goneDir));
    assert.ok(existsSync(keptDir));
  } finally {
    reader.dispose();
  }
});
