import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {getShellConfig} from '@earendil-works/pi-coding-agent';
import {
  groupProcesses,
  MARKER,
  markerScript,
  OutputTail,
  parseLsof,
  parseMarkerLines,
  parseNetstat,
  parsePs,
  parseWindowsProcesses,
  type ProcessProbe,
  type ProcessRow,
  rootsOf,
  serviceUrl,
  ServiceTracker,
  splitByRoot,
  startsDetached,
  systemProbe,
} from '../src/main/services.ts';
import type {ServiceInfo} from '../src/shared/protocol.ts';

/**
 * The tracker may still be saving services.json, so a file can appear in the folder while it goes. Each retry of `rm`
 * clears the folder again; in Node 22 those of `rmSync` only try the empty folder again, and fail until they run out.
 */
const removeFolder = (dir: string) =>
  rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});

const row = (
  pid: number,
  ppid: number,
  extra: Partial<ProcessRow> = {},
): ProcessRow => ({pid, ppid, name: `p${pid}`, ...extra});

test('a service is the processes carrying its id, and their children', () => {
  const rows = [
    row(1, 0),
    row(10, 1, {marker: 'a', created: 5000}),
    row(11, 10, {created: 5100}),
    row(12, 11, {created: 5200}),
    row(20, 1, {marker: 'b', created: 6000}),
    row(30, 1),
  ];
  const groups = groupProcesses(rows, [
    {id: 'a', startedAt: 5000},
    {id: 'b', startedAt: 6000},
    {id: 'gone', startedAt: 6000},
  ]);
  assert.deepEqual(
    groups.get('a')?.map(r => r.pid),
    [10, 11, 12],
  );
  assert.deepEqual(
    groups.get('b')?.map(r => r.pid),
    [20],
  );
  assert.equal(groups.has('gone'), false);
});

test('a child older than the service is a reused process id, not its child', () => {
  const rows = [
    row(10, 1, {marker: 'a', created: 5000}),
    row(11, 10, {created: 1000}),
  ];
  assert.deepEqual(
    groupProcesses(rows, [{id: 'a', startedAt: 5000}])
      .get('a')
      ?.map(r => r.pid),
    [10],
  );
});

test("on macOS and Linux the shell's process group counts even without the id", () => {
  const rows = [
    row(50, 1, {pgid: 40}),
    row(51, 50, {pgid: 40}),
    row(60, 1, {pgid: 60}),
  ];
  assert.deepEqual(
    groupProcesses(rows, [{id: 'a', startedAt: 0, shellPid: 40}])
      .get('a')
      ?.map(r => r.pid),
    [50, 51],
  );
});

void test("a program that took its shell's place counts, and a shell still running does not", () => {
  const service = {
    id: 'a',
    startedAt: 0,
    shellPid: 40,
    shellLine: '/bin/bash -c',
  };
  const found = (...lines: string[]) =>
    groupProcesses(parsePs(lines.join('\n')), [service])
      .get('a')
      ?.map(r => r.pid);
  const child = '41 40 40 sleep 60';
  // bash becomes a command that is one program, and stays to run one that is more.
  assert.deepEqual(found(`40 ${process.pid} 40 sleep 60`), [40]);
  const shell = `40 ${process.pid} 40 /bin/bash -c sleep 60; true`;
  assert.deepEqual(found(shell, child), [41]);
  assert.equal(found(shell), undefined);
  // A script is one program, though the shell that runs it has the same name.
  const script = `40 ${process.pid} 40 /bin/bash ./wait.sh`;
  assert.deepEqual(found(script, child), [40, 41]);
  // Once the shell has exited, a process Trivium did not start may get its id.
  assert.equal(found('40 1 40 /Applications/Notes'), undefined);
});

test("a detached command's programs count once their launcher has exited", () => {
  const command =
    'powershell.exe -Command \'Start-Process -FilePath "uv" -ArgumentList "run","app"; Start-Process -FilePath "npm.cmd" -ArgumentList "run","dev"\'';
  const rows = [
    row(1, 0),
    // Started by the command's PowerShell, which has exited.
    row(10, 99, {name: 'uv', created: 5100}),
    row(11, 10, {name: 'python', created: 5200}),
    row(20, 99, {name: 'cmd', created: 5150}),
    row(21, 20, {name: 'node', created: 5300}),
    // An orphan the command does not name, one from before it, and a named one whose parent lives.
    row(30, 98, {name: 'updater', created: 5100}),
    row(40, 97, {name: 'uv', created: 1000}),
    row(50, 1, {name: 'uv', created: 5100}),
  ];
  const groups = groupProcesses(rows, [
    {id: 'a', startedAt: 5000, detached: {command, endedAt: 6000}},
  ]);
  assert.deepEqual(
    groups.get('a')?.map(r => r.pid),
    [10, 11, 20, 21],
  );
  // Without the detached launch, the same processes are not the command's.
  assert.equal(
    groupProcesses(rows, [{id: 'a', startedAt: 5000}]).has('a'),
    false,
  );
});

test('a shim a detached command starts by its bare name runs in cmd, and counts', () => {
  const command =
    'powershell -Command \'Start-Process npm -ArgumentList "run","dev" -WindowStyle Hidden\'';
  const rows = [
    row(20, 99, {name: 'cmd', created: 5150}),
    row(21, 20, {name: 'node', created: 5300}),
    row(30, 98, {name: 'updater', created: 5100}),
  ];
  assert.deepEqual(
    groupProcesses(rows, [
      {id: 'a', startedAt: 5000, detached: {command, endedAt: 6000}},
    ])
      .get('a')
      ?.map(r => r.pid),
    [20, 21],
  );
});

test("Start-Process and cmd's start launch detached; npm start does not", () => {
  assert.equal(
    startsDetached('powershell -Command "Start-Process node server.js"'),
    true,
  );
  assert.equal(startsDetached('cmd /c start /b node server.js'), true);
  assert.equal(startsDetached('cd app && start node server.js'), true);
  assert.equal(startsDetached('npm run dev'), false);
  assert.equal(startsDetached('npm start -- --port 3000'), false);
});

test("a command's processes split into one program per root, each with everything under it", () => {
  const parts = splitByRoot([
    row(10, 1),
    row(11, 10),
    row(12, 11),
    row(20, 2),
    row(21, 20),
  ]);
  assert.deepEqual(
    parts.map(part => part.map(r => r.pid)),
    [
      [10, 11, 12],
      [20, 21],
    ],
  );
  assert.deepEqual(splitByRoot([]), []);
});

test('the roots are the processes whose parent is not in the group', () => {
  assert.deepEqual(
    rootsOf([row(10, 1), row(11, 10), row(20, 7)]).map(r => r.pid),
    [10, 20],
  );
});

test("Windows' process list reads one process or many", () => {
  assert.deepEqual(
    parseWindowsProcesses(
      '{"ProcessId":4,"ParentProcessId":0,"Name":"System","Created":null}',
    ),
    [{pid: 4, ppid: 0, name: 'System', created: undefined}],
  );
  const rows = parseWindowsProcesses(
    '[{"ProcessId":10,"ParentProcessId":4,"Name":"node.exe","Created":1700000000000},{"ProcessId":11,"ParentProcessId":10,"Name":"cmd.exe","Created":1700000000100}]',
  );
  assert.deepEqual(
    rows.map(r => [r.pid, r.ppid, r.name, r.created]),
    [
      [10, 4, 'node', 1700000000000],
      [11, 10, 'cmd', 1700000000100],
    ],
  );
  assert.deepEqual(parseWindowsProcesses(''), []);
});

test("Git Bash's marker lines map Windows process ids to command ids", () => {
  const markers = parseMarkerLines(
    '36592\tabc123\r\n20216\tdef456\nnot a line\n\n',
  );
  assert.deepEqual(
    [...markers],
    [
      [36592, 'abc123'],
      [20216, 'def456'],
    ],
  );
});

test(
  'a process whose environment crashes grep loses only itself',
  {skip: !hasShell() && 'no bash'},
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-markers-'));
    try {
      const shell = getShellConfig().shell;
      const unix = (path: string) =>
        process.platform === 'win32'
          ? execFileSync(shell, ['-c', `cygpath -u '${path}'`], {
              encoding: 'utf8',
            }).trim()
          : path;
      const proc = (pid: number, winpid: number, marker?: string) => {
        mkdirSync(join(dir, 'proc', String(pid)), {recursive: true});
        writeFileSync(
          join(dir, 'proc', String(pid), 'environ'),
          `A=1\0${marker ? `${MARKER}=${marker}\0` : ''}B=2\0`,
        );
        writeFileSync(join(dir, 'proc', String(pid), 'winpid'), `${winpid}\n`);
      };
      proc(111, 5001, 'first');
      proc(222, 5002);
      proc(333, 5003, 'second');
      proc(999, 5009, 'poison');
      // As Git Bash's grep does for some processes: dies by a signal, whatever else it was given.
      const realGrep = execFileSync(shell, ['-c', 'command -v grep'], {
        encoding: 'utf8',
      }).trim();
      mkdirSync(join(dir, 'bin'));
      writeFileSync(
        join(dir, 'bin', 'grep'),
        `#!/bin/sh\nfor arg; do case "$arg" in */999/environ) kill -HUP $$;; esac; done\nexec ${realGrep} "$@"\n`,
      );
      chmodSync(join(dir, 'bin', 'grep'), 0o755);
      const output = execFileSync(
        shell,
        [
          '-c',
          `PATH="${unix(join(dir, 'bin'))}:$PATH"; ${markerScript(unix(join(dir, 'proc')))}`,
        ],
        {encoding: 'utf8'},
      );
      assert.deepEqual(
        [...parseMarkerLines(output)],
        [
          [5001, 'first'],
          [5003, 'second'],
        ],
      );
    } finally {
      await removeFolder(dir);
    }
  },
);

test('ps lines give the process group and the id from the environment after the command', () => {
  const rows = parsePs(
    [
      '    1     0     1 /sbin/launchd',
      `  812     1   790 /usr/local/bin/node /app/node_modules/.bin/vite PATH=/usr/bin HOME=/Users/me ${MARKER}=9f3e2a`,
      `  813   812   790 /usr/local/bin/esbuild --service ${MARKER}=9f3e2a`,
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    rows.map(r => [r.pid, r.ppid, r.pgid, r.name, r.marker]),
    [
      [1, 0, 1, 'launchd', undefined],
      [812, 1, 790, 'node', '9f3e2a'],
      [813, 812, 790, 'esbuild', '9f3e2a'],
    ],
  );
});

test("netstat's listening sockets have no remote end, whatever language the state is in", () => {
  const ports = parseNetstat(
    [
      'Active Connections',
      '',
      '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    0.0.0.0:5173           0.0.0.0:0              LISTENING       4120',
      '  TCP    127.0.0.1:9229         0.0.0.0:0              ABHÖREN         4120',
      '  TCP    [::]:5173              [::]:0                 LISTENING       4120',
      '  TCP    127.0.0.1:5173         127.0.0.1:50122        ESTABLISHED     4120',
      '  TCP    [::1]:8080             [::]:0                 LISTENING       77',
      '  UDP    0.0.0.0:5353           *:*                                    900',
    ].join('\r\n'),
  );
  assert.deepEqual(
    [...ports],
    [
      [4120, [5173, 9229]],
      [77, [8080]],
    ],
  );
});

test("lsof's field output gives each process's listening ports", () => {
  const ports = parseLsof(
    [
      'p812',
      'f23',
      'n*:5173',
      'f24',
      'n[::1]:5173',
      'p900',
      'f5',
      'n127.0.0.1:3000',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    [...ports],
    [
      [812, [5173]],
      [900, [3000]],
    ],
  );
});

test("a service's address is one it printed on a port it listens on", () => {
  const vite =
    '\x1b[32m  VITE v5.0.0\x1b[39m  ready in 300 ms\n\n  ➜  Local:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[39m\n  ➜  Network: use --host to expose\n';
  assert.equal(serviceUrl(vite, [5173]), 'http://localhost:5173/');
  assert.equal(
    serviceUrl(
      'Serving HTTP on 0.0.0.0 port 8000 (http://0.0.0.0:8000/) ...',
      [8000],
    ),
    'http://localhost:8000/',
  );
  assert.equal(
    serviceUrl(
      'Debugger listening on ws://127.0.0.1:9229/abc\nServer at http://127.0.0.1:3000.',
      [3000, 9229],
    ),
    'http://127.0.0.1:3000',
  );
  assert.equal(
    serviceUrl('no address printed', [4000, 4001]),
    'http://localhost:4000',
  );
  assert.equal(
    serviceUrl('see http://localhost:8080/docs', []),
    'http://localhost:8080/docs',
  );
  assert.equal(serviceUrl('see https://example.com:8443/', []), undefined);
  assert.equal(serviceUrl('', []), undefined);
});

test('the output tail keeps the end, without colors, with redrawn lines at their latest', () => {
  const tail = new OutputTail(20);
  tail.append('first line that falls off\n');
  tail.append('\x1b[1mbuild 10%\rbuild 100%\x1b[0m\r\nok\n');
  assert.equal(tail.read(), 'build 100%\nok\n');
});

/** A process table the test edits, standing in for the system's. */
function fakeProbe() {
  const probe = {
    rows: [] as ProcessRow[],
    ports: new Map<number, number[]>(),
    killed: [] as number[][],
    async list(): Promise<ProcessRow[]> {
      return probe.rows;
    },
    async listening(): Promise<Map<number, number[]>> {
      return probe.ports;
    },
    async kill(rows: ProcessRow[]): Promise<void> {
      probe.killed.push(rows.map(r => r.pid));
      const gone = new Set(rows.map(r => r.pid));
      probe.rows = probe.rows.filter(
        r => !gone.has(r.pid) && !gone.has(r.ppid),
      );
    },
    killSync(rows: ProcessRow[]) {
      probe.killed.push(rows.map(r => r.pid));
    },
  } satisfies ProcessProbe & Record<string, unknown>;
  return probe;
}

test('a failed read of the process list leaves what it was checking to be checked again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
  const file = join(dir, 'services.json');
  writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'a',
        sessionPath: 's',
        command: 'npm run dev',
        cwd: dir,
        startedAt: 5000,
      },
    ]),
  );
  const probe = fakeProbe();
  probe.rows = [row(500, 1, {marker: 'a', name: 'node', created: 5100})];
  let fail = true;
  probe.list = async () => {
    if (fail) {
      fail = false;
      throw new Error('timed out');
    }
    return probe.rows;
  };
  const tracker = new ServiceTracker({
    file,
    emit: () => {},
    probe,
    pollMs: 60_000,
  });
  try {
    await tracker.init();
    assert.equal(tracker.count(), 0, 'the first read failed');
    assert.deepEqual(
      (JSON.parse(readFileSync(file, 'utf8')) as {id: string}[]).map(
        entry => entry.id,
      ),
      ['a'],
      'the saved list keeps it',
    );
    await tracker.refresh();
    assert.deepEqual(
      tracker
        .list()
        .s?.map(service => [service.id, service.processes.map(p => p.pid)]),
      [['a', [500]]],
    );
  } finally {
    tracker.dispose();
    await removeFolder(dir);
  }
});

/** A tracker whose reads of the process list each wait for the test to pass or fail them, until it lets them all through. */
async function withHeldReads(
  run: (held: {
    tracker: ServiceTracker;
    file: string;
    probe: ReturnType<typeof fakeProbe>;
    reads: Array<{pass: () => void; fail: () => void}>;
    /** Passes every read from now on. */
    letThrough: () => void;
    /** Runs a command that leaves a process with this id running, in the given session. */
    leave: (session: string, pid: number) => Promise<void>;
  }) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
  const file = join(dir, 'services.json');
  const probe = fakeProbe();
  const reads: Array<{pass: () => void; fail: () => void}> = [];
  let holding = true;
  probe.list = async () => {
    // What a read sees is what ran when it began.
    const rows = probe.rows;
    if (holding) {
      await new Promise<void>((resolve, reject) =>
        reads.push({
          pass: resolve,
          fail: () => reject(new Error('timed out')),
        }),
      );
    }
    return rows;
  };
  const letThrough = () => {
    holding = false;
    for (const read of reads) {
      read.pass();
    }
  };
  const tracker = new ServiceTracker({
    file,
    emit: () => {},
    probe,
    pollMs: 50,
  });
  try {
    await run({
      tracker,
      file,
      probe,
      reads,
      letThrough,
      leave: async (session, pid) => {
        let output = '';
        await tracker
          .bashOperations(() => session)
          .exec(`echo "id=$${MARKER}"`, dir, {
            onData: data => {
              output += String(data);
              const id = /id=(\w+)/.exec(output)?.[1];
              if (id && !probe.rows.some(entry => entry.pid === pid)) {
                probe.rows = [...probe.rows, row(pid, 1, {marker: id})];
              }
            },
          });
      },
    });
  } finally {
    letThrough();
    tracker.dispose();
    await removeFolder(dir);
  }
}

void test(
  'deleting a session stops what a command left before any read has found it',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, probe, reads, letThrough, leave}) => {
      // The first read begins before the second command ends, so only the read after it can find that one.
      await leave('other', 400);
      await leave('s', 500);
      assert.equal(reads.length, 1);
      let stopped = false;
      const stopping = tracker.stopSession('s').then(() => (stopped = true));
      reads[0].pass();
      await until(() => reads[1], 5000);
      assert.equal(stopped, false, 'it waits for a read that looks for it');
      assert.deepEqual(probe.killed, []);
      letThrough();
      await stopping;
      assert.deepEqual(probe.killed, [[500]]);
      assert.deepEqual(Object.keys(tracker.list()), ['other']);
    });
  },
);

void test(
  'deleting a session stops what the read under way is looking for',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, probe, letThrough, leave}) => {
      await leave('s', 500);
      const stopping = tracker.stopSession('s');
      letThrough();
      await stopping;
      assert.deepEqual(probe.killed, [[500]]);
      assert.equal(tracker.count(), 0);
    });
  },
);

void test(
  'deleting a session that left nothing to look for does not wait for a read',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, reads, leave}) => {
      await leave('other', 400);
      await tracker.stopSession('s');
      assert.equal(reads.length, 1, 'the read is still under way');
    });
  },
);

void test(
  'a session is deleted though reads fail, and what it left ends once one works',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, probe, reads, letThrough, leave}) => {
      await leave('s', 500);
      const stopping = tracker.stopSession('s');
      reads[0].fail();
      await until(() => reads[1], 5000);
      reads[1].fail();
      await stopping;
      assert.deepEqual(probe.killed, []);
      letThrough();
      await until(() => probe.killed[0], 5000);
      assert.deepEqual(probe.killed, [[500]]);
    });
  },
);

void test(
  'quitting waits for a read to look for every command, then counts what they left',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, reads, letThrough, leave}) => {
      assert.equal(tracker.unsettled(), false);
      await leave('a', 400);
      await leave('b', 500);
      assert.equal(tracker.count(), 0);
      assert.equal(tracker.unsettled(), true);
      const settled = tracker.settle(20_000);
      reads[0].pass();
      await until(() => reads[1], 5000);
      assert.equal(tracker.unsettled(), true, 'the second is still to be read');
      letThrough();
      await settled;
      assert.equal(tracker.unsettled(), false);
      assert.equal(tracker.count(), 2);
    });
  },
);

void test(
  'quitting does not wait for a read that hangs, and the next start finds what was left',
  {skip: !hasShell() && 'no bash', timeout: 30_000},
  async () => {
    await withHeldReads(async ({tracker, file, probe, letThrough, leave}) => {
      await leave('s', 500);
      await tracker.settle(50);
      assert.equal(tracker.unsettled(), true);
      const next = new ServiceTracker({
        file,
        emit: () => {},
        probe: {...fakeProbe(), list: () => Promise.resolve(probe.rows)},
        pollMs: 60_000,
      });
      await next.init();
      assert.deepEqual(
        next.list().s.map(service => service.processes.map(p => p.pid)),
        [[500]],
      );
      next.dispose();
      letThrough();
    });
  },
);

function hasShell(): boolean {
  try {
    getShellConfig();
    return true;
  } catch {
    return false;
  }
}

test(
  'a command that leaves a process running becomes a service until it is stopped',
  {skip: !hasShell() && 'no bash'},
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
    const probe = fakeProbe();
    const emitted: Record<string, ServiceInfo[]>[] = [];
    const tracker = new ServiceTracker({
      file: join(dir, 'services.json'),
      emit: list => emitted.push(list),
      probe,
      pollMs: 60_000,
    });
    try {
      let output = '';
      // The command prints its own id, so the fake table can list a process carrying it.
      const result = await tracker
        .bashOperations(() => '/sessions/a.jsonl')
        .exec(`echo "id=$${MARKER}"`, dir, {onData: data => (output += data)});
      assert.equal(result.exitCode, 0);
      const id = /id=(\w+)/.exec(output)?.[1];
      assert.ok(id, output);
      await tracker.refresh();
      assert.equal(tracker.count(), 0, 'nothing was left running yet');

      // The same again, now with a process left carrying the id.
      output = '';
      const run = tracker
        .bashOperations(() => '/sessions/a.jsonl')
        .exec(
          `echo "id=$${MARKER}"; echo "Local: http://localhost:5173/"`,
          dir,
          {
            onData: data => {
              output += data;
              const next = /id=(\w+)/.exec(output)?.[1];
              if (next && !probe.rows.length) {
                probe.rows = [
                  row(500, 1, {marker: next, name: 'node'}),
                  row(501, 500, {name: 'esbuild'}),
                ];
                probe.ports.set(500, [5173]);
              }
            },
          },
        );
      await run;
      await tracker.refresh();
      const [service] = tracker.list()['/sessions/a.jsonl'] ?? [];
      assert.ok(service, 'the service is listed under its session');
      assert.match(service.command, /^echo "id=\$TRIVIUM_COMMAND_ID"/);
      assert.deepEqual(service.processes, [
        {pid: 500, name: 'node'},
        {pid: 501, name: 'esbuild'},
      ]);
      assert.deepEqual(service.ports, [5173]);
      assert.equal(service.url, 'http://localhost:5173/');
      assert.ok(
        emitted.at(-1)?.['/sessions/a.jsonl']?.length,
        'the window heard about it',
      );

      // A restart after a crash finds it again from the saved list.
      const again = new ServiceTracker({
        file: join(dir, 'services.json'),
        emit: () => {},
        probe,
        pollMs: 60_000,
      });
      await again.init();
      assert.equal(again.list()['/sessions/a.jsonl']?.[0]?.id, service.id);
      again.dispose();
      probe.killed.length = 0;

      await tracker.stop(service.id);
      assert.deepEqual(probe.killed[0], [500, 501]);
      assert.equal(tracker.count(), 0);
      assert.deepEqual(emitted.at(-1), {});
    } finally {
      tracker.dispose();
      await removeFolder(dir);
    }
  },
);

test(
  'a command that leaves two programs running lists two services, each stopped on its own',
  {skip: !hasShell() && 'no bash'},
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
    const probe = fakeProbe();
    const tracker = new ServiceTracker({
      file: join(dir, 'services.json'),
      emit: () => {},
      probe,
      pollMs: 60_000,
    });
    try {
      let output = '';
      let id = '';
      await tracker
        .bashOperations(() => 's')
        .exec(
          `echo "id=$${MARKER}"; echo "Local: http://localhost:5173/"`,
          dir,
          {
            onData: data => {
              output += data;
              id = /id=(\w+)/.exec(output)?.[1] ?? '';
              if (id && !probe.rows.length) {
                probe.rows = [
                  row(500, 1, {marker: id, name: 'node'}),
                  row(501, 500, {name: 'esbuild'}),
                  row(600, 1, {marker: id, name: 'uv'}),
                  row(601, 600, {name: 'python'}),
                ];
                probe.ports.set(500, [5173]);
                probe.ports.set(601, [8000]);
              }
            },
          },
        );
      await tracker.refresh();
      const services = tracker.list()['s'] ?? [];
      assert.deepEqual(
        services.map(service => [
          service.id,
          service.processes.map(p => p.pid),
          service.ports,
          service.url,
        ]),
        [
          [`${id}:500`, [500, 501], [5173], 'http://localhost:5173/'],
          [`${id}:600`, [600, 601], [8000], 'http://localhost:8000'],
        ],
      );
      assert.equal(tracker.count(), 2);

      await tracker.stop(`${id}:600`);
      assert.deepEqual(probe.killed[0], [600, 601]);
      // The frontend keeps running, now the command's only program.
      assert.deepEqual(
        (tracker.list()['s'] ?? []).map(service => [service.id, service.ports]),
        [[id, [5173]]],
      );
      assert.equal(tracker.count(), 1);
    } finally {
      tracker.dispose();
      await removeFolder(dir);
    }
  },
);

test(
  'a stopped command ends with everything it started',
  {skip: !hasShell() && 'no bash'},
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
    const tracker = new ServiceTracker({
      file: join(dir, 'services.json'),
      emit: () => {},
      probe: fakeProbe(),
      pollMs: 60_000,
    });
    try {
      const ops = tracker.bashOperations(() => 's');
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 300);
      await assert.rejects(
        ops.exec('sleep 30', dir, {
          onData: () => {},
          signal: controller.signal,
        }),
        /aborted/,
      );
      const failed = await ops.exec('exit 3', dir, {onData: () => {}});
      assert.equal(failed.exitCode, 3);
    } finally {
      tracker.dispose();
      await removeFolder(dir);
    }
  },
);

function portFree(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = createServer()
      .once('error', () => resolve(false))
      .listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function until<T>(
  read: () => T | undefined,
  ms: number,
): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const value = read();
    if (value !== undefined || Date.now() > end) {
      return value;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}

test(
  'a real server left running shows with its port, and Stop frees the port',
  {skip: !hasShell() && 'no bash', timeout: 60_000},
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trivium-services-'));
    const tracker = new ServiceTracker({
      file: join(dir, 'services.json'),
      emit: () => {},
      pollMs: 500,
    });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const node = process.execPath.replace(/\\/g, '/');
    const server = `require('http').createServer((q, s) => s.end('hi')).listen(${port}, '127.0.0.1', () => console.log('Listening on http://127.0.0.1:${port}/'))`;
    try {
      let output = '';
      await tracker
        .bashOperations(() => 'real')
        .exec(`"${node}" -e "${server}" &\nsleep 1`, dir, {
          onData: data => (output += data),
        });
      assert.match(output, /Listening on/);
      const service = await until(
        () => tracker.list().real?.find(entry => entry.ports.includes(port)),
        20_000,
      );
      assert.ok(
        service,
        `the server shows as a service: ${JSON.stringify(tracker.list())}`,
      );
      assert.equal(service.url, `http://127.0.0.1:${port}/`);
      assert.equal(await portFree(port), false);
      await tracker.stop(service.id);
      assert.equal(tracker.count(), 0);
      let free = false;
      for (let i = 0; i < 25 && !free; i++) {
        free = await portFree(port);
        if (!free) {
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      }
      assert.equal(free, true, 'the port is free again');
    } finally {
      // A server the tracker never found is still running, holding the folder and keeping this process alive.
      const listening = await systemProbe
        .listening()
        .catch(() => new Map<number, number[]>());
      await systemProbe.kill(
        [...listening]
          .filter(([, ports]) => ports.includes(port))
          .map(([pid]) => row(pid, 0)),
        true,
      );
      tracker.dispose();
      await removeFolder(dir);
    }
  },
);
