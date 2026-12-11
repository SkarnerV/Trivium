import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, win32} from 'node:path';
import test from 'node:test';
import type {IPty, IPtyForkOptions} from 'node-pty';
import {
  TerminalBuffer,
  TerminalManager,
  terminalEnv,
  terminalShell,
} from '../src/main/terminals.ts';
import type {TerminalEvent} from '../src/shared/protocol.ts';

test('Windows opens PowerShell 7 when it is on PATH, and Windows PowerShell otherwise', () => {
  const env = {
    PATH: 'C:\\bin;C:\\Program Files\\PowerShell\\7',
    SystemRoot: 'C:\\Windows',
  };
  const pwsh = terminalShell(
    'win32',
    env,
    path => path === win32.join('C:\\Program Files\\PowerShell\\7', 'pwsh.exe'),
  );
  assert.equal(pwsh.name, 'pwsh');
  assert.deepEqual(pwsh.args, ['-NoLogo']);
  const powershell = terminalShell('win32', env, path =>
    path.endsWith('powershell.exe'),
  );
  assert.equal(powershell.name, 'powershell');
  assert.equal(
    powershell.file,
    win32.join(
      'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
  );
});

test("macOS and Linux open the user's shell as a login shell", () => {
  assert.deepEqual(terminalShell('darwin', {SHELL: '/opt/homebrew/bin/fish'}), {
    file: '/opt/homebrew/bin/fish',
    args: ['-l'],
    name: 'fish',
  });
  assert.equal(terminalShell('darwin', {}).file, '/bin/zsh');
  assert.equal(terminalShell('linux', {}).file, '/bin/bash');
});

test("the shell is told it runs in a color terminal, and not that it is Electron's helper", () => {
  const env = terminalEnv({
    PATH: '/bin',
    ELECTRON_RUN_AS_NODE: '1',
    TERM: 'dumb',
  });
  assert.equal(env.PATH, '/bin');
  assert.equal(env.TERM, 'xterm-256color');
  assert.equal(env.COLORTERM, 'truecolor');
  assert.equal('ELECTRON_RUN_AS_NODE' in env, false);
});

test('the buffer keeps the latest output from the start of a line, and counts all of it', () => {
  const buffer = new TerminalBuffer(100);
  for (let i = 0; i < 50; i++) {
    buffer.append(`line ${String(i).padStart(2, '0')}\n`);
  }
  assert.equal(buffer.end, 50 * 8);
  assert.ok(buffer.kept.length <= 125);
  assert.ok(buffer.kept.startsWith('line '));
  assert.ok(buffer.kept.endsWith('line 49\n'));
});

/** A shell that echoes what is typed, and exits on "exit". */
function fakePty(options: IPtyForkOptions) {
  const data: ((text: string) => void)[] = [];
  const exits: ((end: {exitCode: number}) => void)[] = [];
  return {
    cols: options.cols ?? 80,
    rows: options.rows ?? 24,
    killed: false,
    written: [] as string[],
    onData: (listener: (text: string) => void) => data.push(listener),
    onExit: (listener: (end: {exitCode: number}) => void) =>
      exits.push(listener),
    write(text: string) {
      this.written.push(text);
      if (text === 'exit\r') {
        for (const listener of exits) {
          listener({exitCode: 3});
        }
      } else {
        for (const listener of data) {
          listener(text);
        }
      }
    },
    resize(cols: number, rows: number) {
      this.cols = cols;
      this.rows = rows;
    },
    kill() {
      this.killed = true;
    },
  };
}

test('one terminal per session: opening it again finds it, with its output so far', async () => {
  const events: TerminalEvent[] = [];
  const ptys: ReturnType<typeof fakePty>[] = [];
  const cwd = mkdtempSync(join(tmpdir(), 'trivium-term-'));
  try {
    const manager = new TerminalManager({
      send: event => events.push(event),
      spawn: (_file, _args, options) => {
        const pty = fakePty(options);
        ptys.push(pty);
        return pty as unknown as IPty;
      },
    });
    const first = manager.open('s1', cwd, 100, 30);
    assert.equal(first.text, '');
    manager.write('s1', 'hello');
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.deepEqual(events, [
      {type: 'data', id: first.id, session: 's1', at: 0, data: 'hello'},
    ]);

    const again = manager.open('s1', cwd, 120, 40);
    assert.equal(again.id, first.id);
    assert.equal(again.text, 'hello');
    assert.equal(again.end, 5);
    assert.equal(ptys.length, 1);
    assert.deepEqual([ptys[0].cols, ptys[0].rows], [120, 40]);

    // Once the shell exits, it stays exited until a restart is asked for.
    manager.write('s1', 'exit\r');
    assert.deepEqual(events.at(-1), {
      type: 'exit',
      id: first.id,
      session: 's1',
      code: 3,
    });
    assert.equal(manager.open('s1', cwd, 80, 24).exit, 3);
    const restarted = manager.open('s1', cwd, 80, 24, true);
    assert.notEqual(restarted.id, first.id);
    assert.equal(restarted.text, '');
    assert.equal(ptys.length, 2);

    manager.kill('s1');
    assert.equal(ptys[1].killed, true);
    manager.write('s1', 'ignored');
    assert.deepEqual(ptys[1].written, []);
    assert.throws(
      () => manager.open('s2', join(cwd, 'missing'), 80, 24),
      /doesn't exist/,
    );
  } finally {
    await rm(cwd, {recursive: true, force: true});
  }
});

test(
  'a real shell starts in the folder and runs what is typed',
  {skip: process.platform !== 'win32' && process.platform !== 'darwin'},
  async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'trivium-term-'));
    const events: TerminalEvent[] = [];
    const manager = new TerminalManager({send: event => events.push(event)});
    const output = () =>
      events
        .filter(event => event.type === 'data')
        .map(event => event.data)
        .join('');
    try {
      manager.open('real', cwd, 120, 30);
      // The sum is worked out by the shell, so the echo of what was typed doesn't count as the answer.
      manager.write(
        'real',
        process.platform === 'win32'
          ? 'echo trivium-$(6*7)\r'
          : 'echo trivium-$((6*7))\r',
      );
      const deadline = Date.now() + 20_000;
      while (!output().includes('trivium-42') && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.match(output(), /trivium-42/);
    } finally {
      manager.dispose();
      await new Promise(resolve => setTimeout(resolve, 500));
      await rm(cwd, {recursive: true, force: true}).catch(() => {});
    }
  },
);
