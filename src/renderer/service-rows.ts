import type {
  InfraInfo,
  LaunchState,
  LaunchTaskList,
  ServiceInfo,
} from '../shared/protocol.ts';

export type ServiceRowState =
  'idle' | 'starting' | 'running' | 'stopping' | 'failed' | 'unknown';

/**
 * One service as the control center and the Services tab list it: a task from tasks.json, whether it runs or not, a
 * Compose project a task brought up, or a process a command left running.
 */
export interface ServiceRow {
  /** Stays the same while the service starts, runs and stops. */
  key: string;
  /** Empty for a process that has no name. */
  name: string;
  state: ServiceRowState;
  /** What it runs. */
  command: string;
  /** The end of what it printed. */
  output: string;
  /** The containers' own log, after Compose failed. */
  logs?: string;
  /** Why it failed, or why it can't be launched. */
  error?: string;
  /** Where it serves pages. */
  url?: string;
  /** What it listens on, while it runs. */
  ports?: number[];
  /** The Compose task that starts before it. */
  after?: string;
  /** The task its button launches. */
  task?: string;
  /** The service its button stops. */
  serviceId?: string;
  /** The Compose project its button stops or checks. */
  infra?: InfraInfo;
}

/** A process's main program, past the shell that started it. */
export function programName(service: ServiceInfo): string {
  const main =
    service.processes.find(
      process => !/^(bash|sh|conhost|cmd)$/i.test(process.name),
    ) ?? service.processes[0];
  return main?.name ?? '';
}

function serviceRow(service: ServiceInfo): ServiceRow {
  return {
    key: service.launch ? `task:${service.launch}` : `service:${service.id}`,
    name: service.launch ?? programName(service),
    state: service.stopping ? 'stopping' : 'running',
    command: service.command,
    output: service.output,
    url: service.url,
    ports: service.ports,
    serviceId: service.id,
  };
}

function infraRow(info: InfraInfo): ServiceRow {
  return {
    key: `infra:${info.project}`,
    name: info.label,
    state: info.state,
    command: [
      info.files.map(file => file.replace(/^.*[\\/]/, '')).join(', '),
      (info.services ?? info.profiles ?? []).join(', '),
    ]
      .filter(Boolean)
      .join(' · '),
    output: info.output,
    logs: info.logs,
    error: info.state === 'starting' ? undefined : info.error,
    infra: info,
  };
}

/**
 * Every service of a session: the tasks in the file's order, then launched apps whose task is gone from it, Compose
 * projects, and what commands left running.
 */
export function serviceRows(
  path: string,
  list: LaunchTaskList | undefined,
  services: readonly ServiceInfo[],
  launch: LaunchState,
): ServiceRow[] {
  const apps = launch.apps.filter(app => app.sessionPath === path);
  const tasks = list?.tasks ?? [];
  const labels = new Set([
    ...tasks.map(task => task.label),
    ...services.flatMap(service => service.launch ?? []),
    ...apps.map(app => app.label),
  ]);
  const taskRows = [...labels].map((label): ServiceRow => {
    const task = tasks.find(each => each.label === label);
    const service = services.find(each => each.launch === label);
    if (service) {
      return {...serviceRow(service), after: task?.dependsOn};
    }
    const app = apps.find(each => each.label === label);
    const failed = app?.state === 'exited' || app?.state === 'not_started';
    return {
      key: `task:${label}`,
      name: label,
      state: failed ? 'failed' : app ? 'starting' : 'idle',
      command: task?.command ?? '',
      output: (failed && app.tail) || '',
      error: task?.error ?? (failed ? app.reason : undefined),
      after: task?.dependsOn,
      task: task && !task.error ? label : undefined,
    };
  });
  return [
    ...taskRows,
    ...launch.infra.filter(info => info.holders.includes(path)).map(infraRow),
    ...services.filter(service => !service.launch).map(serviceRow),
  ];
}

/** How many of the rows are up, which puts a green dot on the control center's button. */
export const runningCount = (rows: readonly ServiceRow[]): number =>
  rows.filter(row => row.state === 'running' || row.state === 'stopping')
    .length;
