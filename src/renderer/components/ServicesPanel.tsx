import {type ReactNode, useEffect, useMemo, useRef} from 'react';
import type {
  LaunchTaskList,
  ServiceInfo,
  SessionView,
} from '../../shared/protocol.ts';
import {baseName} from '../format.ts';
import {t} from '../i18n.tsx';
import {
  AlertIcon,
  Chevron,
  PlayIcon,
  ReloadIcon,
  ServerIcon,
  StopIcon,
} from '../icons.tsx';
import {programName, type ServiceRow, serviceRows} from '../service-rows.ts';
import {
  attempt,
  checkInfra,
  dismissLaunch,
  launchTask,
  openWebPreview,
  stopInfra,
  stopService,
  toggleService,
  trivium,
  useStore,
} from '../store.ts';

const NONE: ServiceInfo[] = [];
const NO_KEYS: string[] = [];

/** A session's running services, for the header and the panel. */
export function useServices(path: string): ServiceInfo[] {
  return useStore(s => s.services[path] ?? NONE);
}

/** A session's services as the control center and the Services tab list them, running or not. */
export function useServiceRows(path: string): ServiceRow[] {
  const list = useStore(s => s.launchTasks[path]);
  const launch = useStore(s => s.launch);
  const services = useServices(path);
  return useMemo(
    () => serviceRows(path, list, services, launch),
    [path, list, services, launch],
  );
}

/** For the Services tab's dot: something failed, something runs, or nothing to say. */
export function useServicesTone(path: string): 'bad' | 'ok' | undefined {
  return useStore(s => {
    const infra = s.launch.infra.filter(info => info.holders.includes(path));
    const apps = s.launch.apps.filter(app => app.sessionPath === path);
    if (
      infra.some(info => info.state === 'failed') ||
      apps.some(app => app.state === 'exited' || app.state === 'not_started')
    )
      return 'bad';
    return (s.services[path]?.length ?? 0) > 0 ||
      infra.some(info => info.state === 'running')
      ? 'ok'
      : undefined;
  });
}

export function serviceCount(count: number): string {
  return t(count === 1 ? '1 service' : '{n} services', {n: count});
}

/** What the service is, in a word or two: its task's label, or its main program. */
export function serviceName(service: ServiceInfo): string {
  return service.launch ?? (programName(service) || t('Process'));
}

export const rowName = (row: ServiceRow): string => row.name || t('Process');

/** Opens tasks.json in the user's editor, at its mistake when it has one. */
export function editTasks(view: SessionView, list: LaunchTaskList): void {
  void attempt(() =>
    trivium.openInEditor(`${view.cwd}/${list.file}`, list.error?.line),
  );
}

export const FailedMark = () => (
  <span
    className="grid flex-none text-del"
    role="img"
    aria-label={t('Failed')}
    title={t('Failed')}
  >
    <AlertIcon size={13} />
  </span>
);

const RUN = 'bg-soft text-accent-text hover:bg-accent hover:text-(--on-accent)';
const STOP = 'bg-add-bg text-add hover:bg-del-bg hover:text-del';
const QUIET = 'bg-transparent text-muted';

/** What a row's button does now, or nothing while the service starts or stops, or can't be launched. */
function rowAction(path: string, row: ServiceRow, quitting: boolean) {
  const {infra, serviceId, state, task} = row;
  if (state === 'starting' || state === 'stopping') {
    return undefined;
  }
  if (infra) {
    return state === 'unknown'
      ? () => void checkInfra(infra.project)
      : () => void stopInfra(infra, path);
  }
  if (serviceId) {
    return () => void stopService(serviceId);
  }
  return task && !quitting ? () => void launchTask(path, task) : undefined;
}

/**
 * The one button of a service's row: runs it, or stops it while it runs. It stays the same element through every
 * state, never `disabled`, so the keyboard keeps its place.
 */
export function ServiceButton({path, row}: {path: string; row: ServiceRow}) {
  const quitting = useStore(s => s.launch.shuttingDown);
  const act = rowAction(path, row, quitting);
  const name = rowName(row);
  const busy = row.state === 'starting' || row.state === 'stopping';
  const stops = Boolean(row.infra ?? row.serviceId);
  let icon: ReactNode = <PlayIcon size={12} />;
  let label = t('Launch {name}', {name});
  let look = RUN;
  if (busy) {
    icon = <span className="launch-spin" aria-hidden="true" />;
    label =
      row.state === 'starting' ? t('Starting {name}…', {name}) : t('Stopping…');
    look = QUIET;
  } else if (row.state === 'unknown') {
    icon = <ReloadIcon size={13} />;
    label = t('Check again');
    look = QUIET;
  } else if (stops) {
    icon = <StopIcon />;
    label = t('Stop {name}', {name});
    look = STOP;
  }
  return (
    <button
      type="button"
      className={`grid size-7 flex-none place-items-center rounded-lg border-0 p-0 aria-disabled:cursor-default ${act || busy ? look : 'bg-transparent text-ink-4'}`}
      aria-label={label}
      title={
        row.infra && look === STOP
          ? t('Stops its containers. Data in its volumes is kept.')
          : label
      }
      aria-disabled={!act}
      onClick={act}
    >
      {icon}
    </button>
  );
}

/**
 * The Code panel's Services view: every service of the session, running or not, each a name and a button to launch
 * or stop it. A name opens its command and log.
 */
export function ServicesBody({view}: {view: SessionView}) {
  const rows = useServiceRows(view.path);
  const list = useStore(s => s.launchTasks[view.path]);
  const open = useStore(s => s.openServices[view.path] ?? NO_KEYS);
  const file = list && !list.missing && !list.blocked ? list : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {rows.length || file?.error ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4.5">
          {file?.error && (
            <div className="flex flex-col gap-1 py-2.5">
              <span className="font-medium text-del">
                {t('{file} has a mistake', {file: baseName(file.file)})}
              </span>
              <span className="text-sm wrap-anywhere text-ink-3">
                {file.error.message}
              </span>
            </div>
          )}
          {rows.map(row => (
            <Service
              key={row.key}
              path={view.path}
              row={row}
              open={open.includes(row.key)}
            />
          ))}
        </div>
      ) : (
        <div className="side-body panel-empty">
          <span className="panel-empty-icon">
            <ServerIcon size={18} />
          </span>
          <h3>{t('Nothing running')}</h3>
          <p>
            {t(
              "Tasks you launch, and dev servers and watchers this session's commands leave running, show up here, to open or stop.",
            )}
          </p>
        </div>
      )}
      {file && (
        <div className="flex flex-none justify-center p-2">
          <button
            type="button"
            className="min-h-8 rounded-lg border-0 bg-transparent px-2.5 text-ink-2 underline underline-offset-3 hover:bg-tab"
            onClick={() => editTasks(view, file)}
          >
            {t('Edit {file}', {file: baseName(file.file)})}
          </button>
        </div>
      )}
    </div>
  );
}

function Service({
  path,
  row,
  open,
}: {
  path: string;
  row: ServiceRow;
  open: boolean;
}) {
  const name = rowName(row);
  return (
    <section aria-label={name}>
      <div className="flex min-h-11 items-center gap-3">
        <button
          type="button"
          className="flex h-11 min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left font-medium text-ink"
          aria-expanded={open}
          title={t(open ? 'Hide command and log' : 'Show command and log')}
          onClick={() => toggleService(path, row.key)}
        >
          <span className="flex-none text-muted">
            <Chevron open={open} size={11} />
          </span>
          <span className="ellipsis">{name}</span>
          {row.state === 'failed' && <FailedMark />}
        </button>
        <ServiceButton path={path} row={row} />
      </div>
      {open && <ServiceDetails path={path} row={row} />}
    </section>
  );
}

const LINK =
  'border-0 bg-transparent p-0 text-sm text-accent-text hover:underline';

/** What a service runs, what went wrong, the end of what it printed, and its page to open. */
function ServiceDetails({path, row}: {path: string; row: ServiceRow}) {
  const {url} = row;
  const output = row.output.trim();
  const logs = row.logs?.trim();
  return (
    <div className="mb-2.5 ml-5 flex flex-col items-start gap-2 rounded-lg bg-tray px-3 py-2.5 text-ink-2">
      {row.command && (
        <code className="font-mono text-xs wrap-anywhere text-ink">
          {row.command}
        </code>
      )}
      {row.after && !row.serviceId && (
        <span className="text-sm text-ink-3">
          {t('Starts {name} first', {name: row.after})}
        </span>
      )}
      {row.error && (
        <span
          className={`text-sm wrap-anywhere ${row.state === 'failed' ? 'text-del' : 'text-warn'}`}
        >
          {row.error}
        </span>
      )}
      {output && <Output text={output} />}
      {logs && (
        <>
          <span className="text-sm text-ink-3">{t('Container logs')}</span>
          <Output text={logs} />
        </>
      )}
      {row.serviceId && !output && (
        <span className="text-sm text-ink-3">
          {t(
            row.key.startsWith('task:')
              ? 'No output yet.'
              : 'No output to show. It may write to a log file instead.',
          )}
        </span>
      )}
      {url && (
        <button
          type="button"
          className={LINK}
          title={t('Open in Preview')}
          onClick={() => openWebPreview(path, url)}
        >
          {t('Open {address}', {
            address: url.replace(/^https?:\/\//, '').replace(/\/$/, ''),
          })}
        </button>
      )}
      {row.state === 'failed' && !row.infra && (
        <button
          type="button"
          className={LINK}
          onClick={() => void dismissLaunch(path, row.name)}
        >
          {t('Dismiss')}
        </button>
      )}
    </div>
  );
}

/** Follows its end as more is printed. */
function Output({text}: {text: string}) {
  const output = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const element = output.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [text]);
  return (
    <pre
      ref={output}
      className="m-0 max-h-50 w-full overflow-auto font-mono text-xs/relaxed wrap-anywhere whitespace-pre-wrap"
    >
      {text}
    </pre>
  );
}
