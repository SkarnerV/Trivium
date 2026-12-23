import {useCallback, useEffect, useRef, useState} from 'react';
import type {LaunchTaskList, SessionView} from '../../shared/protocol.ts';
import {baseName} from '../format.ts';
import {CheckIcon, PlayIcon, ReloadIcon} from '../icons.tsx';
import {
  attempt,
  cancelLaunch,
  confirmLaunch,
  errorText,
  prepareLaunch,
  showPanelView,
  trivium,
  useStore,
} from '../store.ts';
import {t, tx} from '../i18n.tsx';
import {useServices} from './ServicesPanel.tsx';

const Caret = () => (
  <svg
    width="11"
    height="11"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 6l4 4 4-4" />
  </svg>
);

/**
 * Starts an app from the project's .vscode/tasks.json, with the Docker Compose infrastructure it depends on. The
 * main half repeats the last task, or the only one, and says how it is doing: starting, running on its port, or
 * how it ended. The caret lists them all. Every launch is confirmed first. Only in Code sessions with a project folder.
 */
export function LaunchButton({view}: {view: SessionView}) {
  const last = useStore(s => s.lastLaunch[view.path]);
  const apps = useStore(s => s.launch.apps);
  const shuttingDown = useStore(s => s.launch.shuttingDown);
  const services = useServices(view.path);
  const [list, setList] = useState<LaunchTaskList>();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    try {
      setList(await trivium.launchTasks(view.path));
    } catch (error) {
      setList({
        file: '.vscode/tasks.json',
        tasks: [],
        hidden: 0,
        error: {message: errorText(error)},
      });
    }
  }, [view.path]);
  // Load again whenever the agent finishes a turn, which is when it may have set launching up, and when the window
  // comes back, after the file may have been edited elsewhere.
  useEffect(() => {
    if (!view.running) void load();
  }, [load, view.running]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const ready = list?.tasks.filter(task => !task.error) ?? [];
  const known = (label: string | undefined) =>
    label !== undefined && ready.some(task => task.label === label);
  // The last task, unless another launched one is the one running: the button shows what runs.
  const up =
    services.find(entry => entry.launch === last) ??
    services.find(entry => entry.launch && known(entry.launch));
  const current =
    up?.launch ??
    (known(last)
      ? last
      : list?.tasks.length === 1 && ready.length === 1
        ? ready[0]!.label
        : undefined);
  const app = current
    ? apps.find(
        entry => entry.sessionPath === view.path && entry.label === current,
      )
    : undefined;
  const service = current
    ? services.find(entry => entry.launch === current)
    : undefined;
  const running = !!service;
  const busy =
    !running && (app?.state === 'waiting' || app?.state === 'starting');
  const failed =
    !running &&
    !busy &&
    (app?.state === 'exited' || app?.state === 'not_started');
  const blocked = shuttingDown ? t('Trivium is quitting.') : list?.blocked;
  // What else is running gets a count beside the app's name, so one control says it all.
  const others = services.filter(entry => !entry.launch).length;

  const toggle = () => {
    if (!open) void load();
    setOpen(!open);
  };
  const launch = (label: string) => {
    setOpen(false);
    if (services.some(entry => entry.launch === label))
      showPanelView(view.path, 'services');
    else void prepareLaunch(view.path, label);
  };
  const main = () => {
    if (running || failed) showPanelView(view.path, 'services');
    else if (current) launch(current);
    else toggle();
  };

  const tone = running ? ' running' : failed ? ' failed' : '';
  // Nothing set up to launch: no button at all, unless something it launched is still around. A setup with a
  // mistake keeps the button, so the mistake can be found.
  const active =
    services.some(entry => entry.launch) ||
    apps.some(entry => entry.sessionPath === view.path);
  if (!list || (!list.error && !list.tasks.length && !active)) return null;
  const fileOf = (line?: number) => () => {
    setOpen(false);
    void attempt(() =>
      trivium.openInEditor(
        `${view.cwd}/${list?.file ?? '.vscode/tasks.json'}`,
        line,
      ),
    );
  };
  // The port it listens on, or the one in the address it printed, before the port shows up.
  const port =
    service?.ports[0] ??
    (service?.url
      ? Number(/:(\d+)/.exec(service.url.replace(/^\w+:\/\//, ''))?.[1]) ||
        undefined
      : undefined);

  return (
    <div className="launch" ref={box}>
      <div
        className={`launch-split${tone}`}
        aria-disabled={blocked ? true : undefined}
        title={blocked}
      >
        <button
          type="button"
          className="launch-main"
          disabled={busy || !!blocked}
          title={
            blocked ??
            (running
              ? t('Show it in Services')
              : failed
                ? t('Show what happened in Services')
                : current
                  ? t('Launch {name} again', {name: current})
                  : t('Choose what to launch'))
          }
          onClick={main}
        >
          {busy ? (
            <span className="launch-spin" aria-hidden="true" />
          ) : running || failed ? (
            <span className="launch-dot" aria-hidden="true" />
          ) : (
            <PlayIcon size={11} />
          )}
          <span>{current ?? t('Launch')}</span>
          {busy && <span className="launch-note">{t('starting')}</span>}
          {running && port !== undefined && (
            <span className="launch-note mono">:{port}</span>
          )}
          {running && others > 0 && (
            <span className="launch-note">+{others}</span>
          )}
          {failed && (
            <span className="launch-note">
              {app?.state === 'not_started'
                ? t("didn't start")
                : t('exited {code}', {code: String(app?.exitCode ?? '?')})}
            </span>
          )}
        </button>
        <button
          type="button"
          className="launch-caret"
          disabled={!!blocked}
          aria-label={t('Choose a task to launch')}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={toggle}
        >
          <Caret />
        </button>
      </div>
      {open && list && (
        <div
          className="launch-menu"
          role="menu"
          aria-label={t('Launch a task')}
        >
          {list.error ? (
            <div className="launch-state">
              <span className="launch-state-title bad">
                {t('{file} has a mistake', {file: baseName(list.file)})}
              </span>
              <p className="launch-state-code mono">{list.error.message}</p>
              <div className="launch-links">
                <button
                  type="button"
                  className="launch-link"
                  onClick={fileOf(list.error.line)}
                >
                  {t('Show it')}
                </button>
                <button
                  type="button"
                  className="launch-link"
                  onClick={() => void load()}
                >
                  {t('Reload')}
                </button>
              </div>
            </div>
          ) : !list.tasks.length ? (
            <div className="launch-state">
              <span className="launch-state-title">
                {t('Nothing to launch yet')}
              </span>
              <p className="launch-state-text">
                {t(
                  'Ask in the chat to set up launching, such as “set up Launch for the app and its database”.',
                )}
              </p>
            </div>
          ) : (
            list.tasks.map(task => {
              const isRunning = services.some(
                entry => entry.launch === task.label,
              );
              return (
                <button
                  key={task.label}
                  type="button"
                  role="menuitem"
                  className="launch-item"
                  disabled={!!task.error}
                  onClick={() => launch(task.label)}
                >
                  {task.error ? <span /> : <PlayIcon size={10} />}
                  <span className="launch-item-name ellipsis">
                    {task.label}
                  </span>
                  {isRunning ? (
                    <span className="launch-item-ok">{t('Running')}</span>
                  ) : task.label === last ? (
                    <span className="launch-item-note">{t('Last used')}</span>
                  ) : (
                    <span />
                  )}
                  {task.error ? (
                    <span className="launch-item-error" title={task.error}>
                      {t(
                        "Can't launch: its setup uses something Trivium doesn't support.",
                      )}
                    </span>
                  ) : (
                    <span
                      className="launch-item-cmd ellipsis"
                      title={task.command}
                    >
                      <span className="mono">{task.command}</span>
                      {task.dependsOn && (
                        <> · {t('after {name}', {name: task.dependsOn})}</>
                      )}
                    </span>
                  )}
                </button>
              );
            })
          )}
          <div className="launch-menu-foot">
            {!list.missing && !list.error && (
              <button type="button" className="launch-link" onClick={fileOf()}>
                {t('Edit {file}', {file: baseName(list.file)})}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Reload')}
              title={t('Reload')}
              onClick={() => void load()}
            >
              <ReloadIcon size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Shows everything a launch will run before it runs, as steps in the order they run: the infrastructure's Compose
 * files, env file, services or profiles and build, then the app's command, shell, folder and the names of the
 * environment variables it adds. Asked every time, in trusted projects too, and remembers nothing.
 */
export function LaunchConfirm() {
  const plan = useStore(s => s.launchPlan);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => confirm.current?.focus(), [plan]);
  if (!plan) return null;
  const infra = plan.infra;
  const mono = (text: string) => <span className="mono">{text}</span>;
  const list = (items: string[]) =>
    items.map((item, index) => (
      <span key={item}>
        {index ? ', ' : ''}
        {mono(item)}
      </span>
    ));
  const sub = infra ? t('Two steps, in order.') : undefined;
  return (
    <div
      className="scrim top"
      onMouseDown={event =>
        event.target === event.currentTarget && cancelLaunch()
      }
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelLaunch();
        }
      }}
    >
      <div
        className="modal launch-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="launch-title"
      >
        <div className="launch-confirm-head">
          <h2 id="launch-title">
            {t(plan.restart ? 'Restart {name}?' : 'Launch {name}?', {
              name: plan.label,
            })}
          </h2>
          {sub && <p className="launch-confirm-sub">{sub}</p>}
        </div>
        <ol className="launch-steps">
          {infra && (
            <li className="launch-step">
              <span className="launch-step-rail">
                {infra.running ? (
                  <span
                    className="launch-step-no done"
                    title={t('Already running')}
                  >
                    <CheckIcon size={11} width={2.6} />
                  </span>
                ) : (
                  <span className="launch-step-no">1</span>
                )}
                <span className="launch-step-line" aria-hidden="true" />
              </span>
              <div className="launch-step-body">
                <span>
                  <b>{infra.label}</b>{' '}
                  <span className="launch-none">· Docker Compose</span>
                </span>
                {infra.running ? (
                  <span className="launch-ok">
                    {t(
                      'Already running. Trivium checks it is healthy and reuses it.',
                    )}
                  </span>
                ) : (
                  <>
                    <span className="launch-step-what">
                      {infra.services?.length
                        ? list(infra.services)
                        : infra.profiles?.length
                          ? tx('Profiles {names}', {
                              names: list(infra.profiles),
                            })
                          : t('All services in the files')}
                    </span>
                    <span className="launch-step-meta">
                      {infra.envFile
                        ? tx('From {files} with {env}', {
                            files: list(infra.files),
                            env: mono(infra.envFile),
                          })
                        : tx('From {files}', {files: list(infra.files)})}
                      {' · '}
                      {t(infra.build ? 'images rebuilt' : 'images not rebuilt')}
                    </span>
                  </>
                )}
                {infra.sharedWith.length > 0 && (
                  <span className="launch-warn">
                    {t(
                      'Shared with {sessions}. Stopping it in any of them stops it for all.',
                      {sessions: infra.sharedWith.join(', ')},
                    )}
                  </span>
                )}
              </div>
            </li>
          )}
          <li className="launch-step">
            <span className="launch-step-rail">
              <span className="launch-step-no">{infra ? 2 : 1}</span>
            </span>
            <div className="launch-step-body">
              <b>{plan.label}</b>
              <code className="launch-cmd mono">{plan.command}</code>
              <span className="launch-step-meta">
                {plan.cwd === '.'
                  ? tx('{shell} in the project folder', {shell: plan.shell})
                  : tx('{shell} in {folder}', {
                      shell: plan.shell,
                      folder: mono(plan.cwd),
                    })}
                {' · '}
                {plan.envNames.length
                  ? tx('adds {names} (values hidden)', {
                      names: list(plan.envNames),
                    })
                  : t('nothing added to the environment')}
              </span>
            </div>
          </li>
        </ol>
        <div className="launch-confirm-foot">
          <span>{t('Asked before every launch.')}</span>
          <button type="button" className="btn ghost" onClick={cancelLaunch}>
            {t('Cancel')}
          </button>
          <button
            ref={confirm}
            type="button"
            className="btn primary text-(--on-accent)"
            onClick={() => void confirmLaunch()}
          >
            {t(plan.restart ? 'Restart' : 'Launch')}
            <span className="launch-key mono" aria-hidden="true">
              ↵
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
