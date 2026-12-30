import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runningCount, serviceRows} from '../src/renderer/service-rows.ts';
import type {
  InfraInfo,
  LaunchState,
  LaunchTaskList,
  ServiceInfo,
} from '../src/shared/protocol.ts';

const list: LaunchTaskList = {
  file: '.vscode/tasks.json',
  hidden: 0,
  tasks: [
    {label: 'web', command: 'npm run dev', dependsOn: 'Database'},
    {label: 'storybook', command: 'npm run storybook'},
    {label: 'broken', command: '', error: 'Unsupported field.'},
  ],
};
const idle: LaunchState = {infra: [], apps: [], shuttingDown: false};

const service = (changes: Partial<ServiceInfo>): ServiceInfo => ({
  id: 'svc',
  command: 'npm run dev',
  cwd: '/shop',
  startedAt: 0,
  processes: [
    {pid: 1, name: 'bash'},
    {pid: 2, name: 'node'},
  ],
  ports: [],
  output: '',
  stopping: false,
  ...changes,
});

const database: InfraInfo = {
  project: 'trivium-shop',
  label: 'Database',
  files: ['/shop/compose.yaml'],
  services: ['db'],
  holders: ['s1'],
  state: 'running',
  output: '',
  logs: '',
  startedAt: 0,
  downCommand: '',
};

const states = (rows: ReturnType<typeof serviceRows>) =>
  rows.map(row => `${row.name}: ${row.state}`);

void test('tasks list in order before anything runs, and one that is not supported has nothing to launch', () => {
  const rows = serviceRows('s1', list, [], idle);
  assert.deepEqual(states(rows), [
    'web: idle',
    'storybook: idle',
    'broken: idle',
  ]);
  assert.deepEqual(
    rows.map(row => row.task),
    ['web', 'storybook', undefined],
  );
  assert.equal(rows[2]?.error, 'Unsupported field.');
  assert.equal(runningCount(rows), 0);
});

void test('a task keeps its row and key while it starts, runs and stops', () => {
  const starting = serviceRows('s1', list, [], {
    ...idle,
    apps: [{sessionPath: 's1', label: 'web', state: 'waiting'}],
  });
  const running = serviceRows(
    's1',
    list,
    [service({launch: 'web', ports: [5173]})],
    idle,
  );
  const stopping = serviceRows(
    's1',
    list,
    [service({launch: 'web', stopping: true})],
    idle,
  );
  assert.deepEqual(
    [starting, running, stopping].map(rows => rows[0]?.state),
    ['starting', 'running', 'stopping'],
  );
  assert.deepEqual(
    [starting, running, stopping].map(rows => rows[0]?.key),
    ['task:web', 'task:web', 'task:web'],
  );
  assert.equal(running[0]?.serviceId, 'svc');
  assert.deepEqual(running[0]?.ports, [5173]);
  assert.equal(runningCount(starting), 0);
  assert.equal(runningCount(running), 1);
});

void test('a failed app keeps its reason and output, and can be launched again', () => {
  const [row] = serviceRows('s1', list, [], {
    ...idle,
    apps: [
      {
        sessionPath: 's1',
        label: 'web',
        state: 'exited',
        exitCode: 1,
        tail: 'Port in use',
      },
    ],
  });
  assert.equal(row?.state, 'failed');
  assert.equal(row?.output, 'Port in use');
  assert.equal(row?.task, 'web');
});

void test("Compose projects and commands left running follow the tasks; other sessions' do not show", () => {
  const rows = serviceRows(
    's1',
    list,
    [service({id: 'left'}), service({launch: 'gone'})],
    {
      infra: [database, {...database, project: 'other', holders: ['s2']}],
      apps: [{sessionPath: 's2', label: 'web', state: 'waiting'}],
      shuttingDown: false,
    },
  );
  assert.deepEqual(states(rows), [
    'web: idle',
    'storybook: idle',
    'broken: idle',
    'gone: running',
    'Database: running',
    'node: running',
  ]);
  assert.equal(rows[4]?.command, 'compose.yaml · db');
  assert.equal(rows[5]?.key, 'service:left');
  assert.equal(runningCount(rows), 3);
});
