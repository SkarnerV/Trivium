import {useEffect} from 'react';
import type {SessionView} from '../../shared/protocol.ts';
import {baseName} from '../format.ts';
import {useMenu} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {PlayIcon} from '../icons.tsx';
import {runningCount} from '../service-rows.ts';
import {loadLaunchTasks, showService, useStore} from '../store.ts';
import {
  editTasks,
  FailedMark,
  rowName,
  ServiceButton,
  serviceCount,
  useServiceRows,
} from './ServicesPanel.tsx';

/**
 * Starts and stops a session's services from its header: the apps in the project's .vscode/tasks.json, the Docker
 * Compose projects they depend on, and what commands left running. Blue while nothing runs and green while something
 * does. Its menu has a row for each service, with one button; a service's name opens its command and log in the
 * Services tab. `tasks` is false outside a Code project, which has no tasks to offer.
 */
export function LaunchButton({
  view,
  tasks,
}: {
  view: SessionView;
  tasks: boolean;
}) {
  const {open, setOpen, root} = useMenu();
  const list = useStore(s => s.launchTasks[view.path]);
  const rows = useServiceRows(view.path);
  // Load again whenever the agent finishes a turn, which is when it may have set launching up, and when the window
  // comes back, after the file may have been edited elsewhere.
  useEffect(() => {
    if (tasks && !view.running) {
      void loadLaunchTasks(view.path);
    }
  }, [tasks, view.path, view.running]);
  useEffect(() => {
    if (!tasks) {
      return;
    }
    const onFocus = () => void loadLaunchTasks(view.path);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [tasks, view.path]);

  // Nothing to launch and nothing running: no button. A setup with a mistake keeps it, so the mistake can be found.
  if (!rows.length && !list?.error) {
    return null;
  }
  const running = runningCount(rows);
  const label = running
    ? `${t('Launch')} · ${t('{services} running', {services: serviceCount(running)})}`
    : t('Launch');
  return (
    <div
      className="launch"
      ref={root}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className={`grid size-7.5 place-items-center rounded-lg border-0 hover:brightness-95 aria-expanded:brightness-95 ${running ? 'bg-add-bg text-add' : 'bg-soft text-accent-text'}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open && tasks) {
            void loadLaunchTasks(view.path);
          }
          setOpen(!open);
        }}
      >
        <PlayIcon size={13} />
      </button>
      {open && (
        <div
          className="launch-menu w-50"
          role="dialog"
          aria-label={t('Launch')}
        >
          {list?.error && (
            <button
              type="button"
              className="block w-full rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-medium text-del hover:bg-tab"
              title={list.error.message}
              onClick={() => {
                setOpen(false);
                editTasks(view, list);
              }}
            >
              {t('{file} has a mistake', {file: baseName(list.file)})}
            </button>
          )}
          {rows.map(row => (
            <div
              key={row.key}
              className="flex min-h-10 items-center gap-2.5 pr-1.5 pl-2.5"
            >
              <button
                type="button"
                className="flex h-10 min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left font-medium text-ink hover:text-accent-text"
                title={t('Show command and log')}
                onClick={() => {
                  setOpen(false);
                  showService(view.path, row.key);
                }}
              >
                <span className="ellipsis">{rowName(row)}</span>
                {row.state === 'failed' && <FailedMark />}
              </button>
              <ServiceButton path={view.path} row={row} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
