import {type ReactNode, useEffect, useMemo, useRef, useState} from 'react';
import type {
  AppLaunchInfo,
  InfraInfo,
  ServiceInfo,
  SessionView,
} from '../../shared/protocol.ts';
import {baseName, relativeTime} from '../format.ts';
import {
  Chevron,
  CopyIcon,
  EyeIcon,
  PlayIcon,
  ServerIcon,
  StopIcon,
} from '../icons.tsx';
import {
  attempt,
  checkInfra,
  dismissLaunch,
  openWebPreview,
  prepareLaunch,
  stopInfra,
  stopService,
  trivium,
  useStore,
} from '../store.ts';
import {t, tx} from '../i18n.tsx';

const NONE: ServiceInfo[] = [];

/** A session's running services, for the header and the panel. */
export function useServices(path: string): ServiceInfo[] {
  return useStore(s => s.services[path] ?? NONE);
}

/** The Compose projects a session's launches hold. */
export function useSessionInfra(path: string): InfraInfo[] {
  const all = useStore(s => s.launch.infra);
  return useMemo(
    () => all.filter(info => info.holders.includes(path)),
    [all, path],
  );
}

/** A session's launched apps on their way up, or that ended in a way to tell. */
function useLaunchApps(path: string): AppLaunchInfo[] {
  const all = useStore(s => s.launch.apps);
  return useMemo(
    () =>
      all.filter(app => app.sessionPath === path && app.state !== 'running'),
    [all, path],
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
  if (service.launch) return service.launch;
  const main =
    service.processes.find(
      process => !/^(bash|sh|conhost|cmd)$/i.test(process.name),
    ) ?? service.processes[0];
  return main?.name || t('Process');
}

function startedText(startedAt: number): string {
  return Date.now() - startedAt < 60_000
    ? t('just now')
    : t('{time} ago', {time: relativeTime(startedAt)});
}

/**
 * The Code panel's Services view: what this session launched, then what its commands left running, each a row to
 * open or stop. Nothing running offers the last launch again.
 */
export function ServicesBody({view}: {view: SessionView}) {
  const services = useServices(view.path);
  const infra = useSessionInfra(view.path);
  const apps = useLaunchApps(view.path);
  const last = useStore(s => s.lastLaunch[view.path]);
  const launched = services.filter(service => service.launch);
  const left = services.filter(service => !service.launch);
  if (!services.length && !infra.length && !apps.length) {
    return (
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
        {last && (
          <button
            type="button"
            className="launch-again"
            onClick={() => void prepareLaunch(view.path, last)}
          >
            <PlayIcon size={11} />
            {t('Launch {name}', {name: last})}
          </button>
        )}
      </div>
    );
  }
  const mine = launched.length + apps.length + infra.length;
  // Headings only when both kinds are here; one kind needs no label.
  const both = mine > 0 && left.length > 0;
  return (
    <div className="services">
      {both && <div className="services-heading">{t('Launched')}</div>}
      {launched.map(service => (
        <ServiceRow key={service.id} path={view.path} service={service} />
      ))}
      {apps.map(app => (
        <LaunchRow key={app.label} app={app} />
      ))}
      {infra.map(info => (
        <InfraRow key={info.project} path={view.path} info={info} />
      ))}
      {both && (
        <div className="services-heading split">
          {t('Left running by commands')}
        </div>
      )}
      {left.map(service => (
        <ServiceRow key={service.id} path={view.path} service={service} />
      ))}
      <p className="services-note">
        {t(
          infra.length
            ? 'Quitting Trivium stops these. Saved data is kept.'
            : 'Quitting Trivium stops these. Stop one here to free its port sooner.',
        )}
      </p>
    </div>
  );
}

/** One row's first line: what it is, how it is doing, and its actions at the end. */
function RowHead({
  mark,
  name,
  status,
  tone,
  actions,
}: {
  mark: ReactNode;
  name: string;
  status?: ReactNode;
  tone?: 'ok' | 'bad' | 'busy' | 'warn';
  actions?: ReactNode;
}) {
  return (
    <div className="service-head">
      <span className="service-mark">{mark}</span>
      <span className="service-name ellipsis">{name}</span>
      {status && (
        <span className={`service-state${tone ? ` ${tone}` : ''}`}>
          {status}
        </span>
      )}
      {actions && <span className="service-acts">{actions}</span>}
    </div>
  );
}

/** A Compose project an app launched with: its state, and what went wrong when it did not come up. */
function InfraRow({path, info}: {path: string; info: InfraInfo}) {
  const [show, setShow] = useState<'output' | 'logs' | undefined>(
    info.state === 'failed' ? 'output' : undefined,
  );
  useEffect(() => {
    if (info.state === 'failed') setShow('output');
  }, [info.state]);
  const shared = info.holders.length - 1;
  const state = {
    starting: t('waiting until healthy'),
    running: t('healthy'),
    failed: t('failed'),
    unknown: t('state unknown'),
    stopping: t('stopping…'),
  }[info.state];
  const tone = (
    {
      starting: 'busy',
      running: 'ok',
      failed: 'bad',
      unknown: 'warn',
      stopping: undefined,
    } as const
  )[info.state];
  const targets = (info.services ?? info.profiles ?? []).join(', ');
  const moving = info.state === 'starting' || info.state === 'stopping';
  return (
    <section className={`service infra ${info.state}`} aria-label={info.label}>
      <RowHead
        mark={
          moving ? (
            <span className="launch-spin" aria-hidden="true" />
          ) : (
            <span
              className={`service-dot${info.state === 'failed' ? ' bad' : info.state === 'unknown' ? ' warn' : ''}`}
              aria-hidden="true"
            />
          )
        }
        name={info.label}
        status={<>Docker · {state}</>}
        tone={tone}
        actions={
          info.state === 'unknown' ? (
            <button
              type="button"
              className="service-action"
              onClick={() => void checkInfra(info.project)}
            >
              {t('Check again')}
            </button>
          ) : info.state === 'failed' ? (
            <button
              type="button"
              className="service-action muted"
              title={t('Stops its containers. Data in its volumes is kept.')}
              onClick={() => void stopInfra(info, path)}
            >
              {t('Clean up')}
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn service-stop"
              disabled={info.state === 'stopping'}
              aria-label={t('Stop {name}', {name: info.label})}
              title={t('Stops its containers. Data in its volumes is kept.')}
              onClick={() => void stopInfra(info, path)}
            >
              <StopIcon />
            </button>
          )
        }
      />
      <div className="service-meta">
        {targets && <span className="mono">{targets}</span>}
        {targets && ' · '}
        {shared > 0
          ? t(
              shared === 1 ? 'Shared by 2 sessions' : 'Shared by {n} sessions',
              {n: shared + 1},
            )
          : t('Started {when}', {when: startedText(info.startedAt)})}
      </div>
      {info.error && info.state !== 'starting' && (
        <div
          className={`service-error${info.state === 'unknown' ? ' soft' : ''}`}
        >
          {info.error}
        </div>
      )}
      {(info.output.trim() || info.logs.trim()) && (
        <>
          <div className="service-tabs" role="tablist" aria-label={t('Output')}>
            {info.output.trim() && (
              <button
                type="button"
                role="tab"
                aria-selected={show === 'output'}
                onClick={() =>
                  setShow(show === 'output' ? undefined : 'output')
                }
              >
                {t('Startup output')}
              </button>
            )}
            {info.logs.trim() && (
              <button
                type="button"
                role="tab"
                aria-selected={show === 'logs'}
                onClick={() => setShow(show === 'logs' ? undefined : 'logs')}
              >
                {t('Container logs')}
              </button>
            )}
          </div>
          {show && (
            <Output text={show === 'output' ? info.output : info.logs} />
          )}
        </>
      )}
    </section>
  );
}

/** A launched app on its way up, or one that exited on its own or never started. */
function LaunchRow({app}: {app: AppLaunchInfo}) {
  const waiting = app.state === 'waiting' || app.state === 'starting';
  const status =
    app.state === 'waiting'
      ? t('waits for its infrastructure')
      : app.state === 'starting'
        ? t('starting…')
        : app.state === 'not_started'
          ? t("didn't start")
          : app.exitCode === null || app.exitCode === undefined
            ? t("couldn't start")
            : t('exited with code {code}', {code: app.exitCode});
  return (
    <section
      className={`service${waiting ? '' : ' failed'}`}
      aria-label={app.label}
    >
      <RowHead
        mark={
          app.state === 'waiting' ? (
            <span className="service-pending" aria-hidden="true" />
          ) : waiting ? (
            <span className="launch-spin" aria-hidden="true" />
          ) : (
            <span className="service-dot bad" aria-hidden="true" />
          )
        }
        name={app.label}
        status={status}
        tone={waiting ? undefined : 'bad'}
        actions={
          !waiting && (
            <>
              <button
                type="button"
                className="service-action"
                onClick={() => void prepareLaunch(app.sessionPath, app.label)}
              >
                {t('Launch again')}
              </button>
              <button
                type="button"
                className="service-action muted"
                onClick={() => void dismissLaunch(app.sessionPath, app.label)}
              >
                {t('Dismiss')}
              </button>
            </>
          )
        }
      />
      {app.reason && <div className="service-error">{app.reason}</div>}
      {app.tail?.trim() && <Output text={app.tail} />}
    </section>
  );
}

function Output({text}: {text: string}) {
  const output = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const element = output.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [text]);
  return (
    <pre ref={output} className="service-output mono">
      {text.trimEnd()}
    </pre>
  );
}

/** A running service: its address to open, its command, and its output, shown from the start for a launched app. */
function ServiceRow({path, service}: {path: string; service: ServiceInfo}) {
  const [showOutput, setShowOutput] = useState(!!service.launch);
  const pids = service.processes.map(process => process.pid).join(', ');
  const name = serviceName(service);
  const address = service.url?.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <section className="service" aria-label={name}>
      <RowHead
        mark={
          <span
            className={`service-dot${service.stopping ? ' stopping' : ''}`}
            aria-hidden="true"
          />
        }
        name={name}
        status={
          address ? (
            <a
              className="service-url mono ellipsis"
              href={service.url}
              target="_blank"
              rel="noreferrer"
              title={t('Open in browser')}
            >
              {address}
            </a>
          ) : service.ports.length ? (
            <span className="mono">
              {service.ports.map(port => `:${port}`).join(' ')}
            </span>
          ) : undefined
        }
        actions={
          <>
            {service.url && (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Open in Preview')}
                  title={t('Open in Preview')}
                  onClick={() => openWebPreview(path, service.url!)}
                >
                  <EyeIcon size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Copy address')}
                  title={t('Copy address')}
                  onClick={() =>
                    void attempt(() => trivium.copyText(service.url!))
                  }
                >
                  <CopyIcon size={13} />
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-btn service-stop"
              disabled={service.stopping}
              aria-label={t('Stop {name}', {name})}
              title={t(
                service.stopping
                  ? 'Stopping…'
                  : 'Stop it and everything it started',
              )}
              onClick={() => void stopService(service.id)}
            >
              <StopIcon />
            </button>
          </>
        }
      />
      <div className="service-meta">
        <span className="mono service-cmd" title={service.command}>
          {service.command}
        </span>
        {' · '}
        {tx('started {when} in {folder}', {
          when: startedText(service.startedAt),
          folder: <span title={service.cwd}>{baseName(service.cwd)}</span>,
        })}
        {!service.launch && (
          <>
            {' '}
            ·{' '}
            {t(
              service.processes.length === 1
                ? 'process {pids}'
                : 'processes {pids}',
              {pids},
            )}
          </>
        )}
      </div>
      {service.output.trim() ? (
        service.launch ? (
          <Output text={service.output} />
        ) : (
          <>
            <button
              type="button"
              className="service-output-toggle"
              aria-expanded={showOutput}
              onClick={() => setShowOutput(!showOutput)}
            >
              <Chevron open={showOutput} size={10} />
              {t('Output')}
            </button>
            {showOutput && <Output text={service.output} />}
          </>
        )
      ) : (
        <div className="service-meta">
          {t(
            service.launch
              ? 'No output yet.'
              : 'No output to show. It may write to a log file instead.',
          )}
        </div>
      )}
    </section>
  );
}
