import {
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {SessionView} from '../../shared/protocol.ts';
import {listOf} from '../agents.ts';
import {baseName} from '../format.ts';
import {useMenu} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {
  BotIcon,
  BranchIcon,
  Chevron,
  FolderIcon,
  SearchIcon,
  ServerIcon,
  ViewsIcon,
} from '../icons.tsx';
import {type PanelView, panelOpen, panelViews, shownView} from '../panels.ts';
import {keyCombo} from '../platform.ts';
import {runningCount, type ServiceRow} from '../service-rows.ts';
import {type SessionSubagent, sessionSubagents} from '../session-subagents.ts';
import {
  loadLaunchTasks,
  showPanelView,
  showService,
  useStore,
} from '../store.ts';
import {transition} from '../transition.ts';
import {applyStyleVars} from '../ui/style-vars.ts';
import {AgentTile} from './PageParts.tsx';
import {
  editTasks,
  rowName,
  ServiceButton,
  serviceCount,
  useServiceRows,
} from './ServicesPanel.tsx';
import {changedCount} from './SourceControl.tsx';
import {
  firstLine,
  StatusMark,
  statusWord,
  type SubagentOpener,
  SubagentOpenerContext,
  useOwnAgent,
  useSubagentRow,
} from './Subagents.tsx';

const LINE =
  'flex min-h-8 w-full items-center gap-2 rounded-lg border-0 bg-transparent px-2 text-left text-base hover:bg-tab';

function Heading({children}: {children: ReactNode}) {
  return (
    <div className="px-2 pt-2 pb-0.5 text-sm font-medium text-muted">
      {children}
    </div>
  );
}

const Rule = () => <div className="mx-2 my-1.25 h-px bg-line" />;

/** A service: its name opens its command and log in the Services tab, and its button launches or stops it. */
function ServiceLine({
  path,
  row,
  onPicked,
}: {
  path: string;
  row: ServiceRow;
  onPicked: () => void;
}) {
  const note =
    row.state === 'starting'
      ? t('Starting…')
      : row.state === 'stopping'
        ? t('Stopping…')
        : '';
  return (
    <div className="flex min-h-9 items-center gap-2 pr-1 pl-2">
      <span className="flex flex-none text-ink-2">
        <ServerIcon size={16} />
      </span>
      <button
        type="button"
        className="flex min-h-8 min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left text-base font-medium text-ink hover:text-accent-text"
        title={t('Show command and log')}
        onClick={() => {
          onPicked();
          showService(path, row.key);
        }}
      >
        <span className="truncate">{rowName(row)}</span>
        {row.state === 'failed' && (
          <span className="flex-none text-sm font-normal text-del">
            {t('Failed')}
          </span>
        )}
      </button>
      {note ? (
        <span className="flex-none text-sm text-ink-3">{note}</span>
      ) : (
        Boolean(row.ports?.length) && (
          <span className="flex-none font-mono text-sm text-ink-3">
            {row.ports?.map(port => `:${port}`).join(' ')}
          </span>
        )
      )}
      <ServiceButton path={path} row={row} />
    </div>
  );
}

/** A subagent in one line: its name, what it is doing or found, for how long, and how it is doing. */
function SubagentLine({
  child: reported,
  background,
}: Omit<SessionSubagent, 'key'>) {
  const {child, target, opener, text, asCode, warn, status, time} =
    useSubagentRow(reported, background);
  const task = firstLine(child.task);
  const own = useOwnAgent(child.agent);
  const tone =
    status === 'error' ? 'text-del' : warn ? 'text-warn' : 'text-ink-3';
  const content = (
    <>
      <span className="flex flex-none text-ink-2">
        {own ? (
          <AgentTile agent={own} className="size-4" />
        ) : (
          <BotIcon size={16} />
        )}
      </span>
      <span className="max-w-1/2 min-w-18 flex-none truncate font-medium">
        {child.label ?? (task || child.agent)}
      </span>
      <span
        className={`min-w-0 flex-1 truncate ${tone} ${asCode ? 'font-mono text-sm' : ''}`}
      >
        {text}
      </span>
      {time && (
        <span className="flex-none font-mono text-sm text-ink-3">{time}</span>
      )}
      <StatusMark status={status} />
    </>
  );
  if (!target || !opener) {
    return (
      <div className="flex min-h-8 items-center gap-2 px-2 text-base text-ink">
        {content}
      </div>
    );
  }
  const name = [child.agent, child.label].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      className={`${LINE} text-ink aria-current:bg-soft`}
      aria-current={opener.current === target.file}
      aria-label={listOf([
        t("Open {agent}'s session", {agent: name}),
        statusWord(status),
      ])}
      title={task}
      onClick={event => opener.open(target, event.shiftKey)}
    >
      {content}
    </button>
  );
}

/** The session's subagents, those of earlier turns folded into one line. Opening one closes the control center. */
function SubagentList({
  now,
  earlier,
  onPicked,
}: {
  now: SessionSubagent[];
  earlier: SessionSubagent[];
  onPicked: () => void;
}) {
  const [past, setPast] = useState(false);
  const parent = useContext(SubagentOpenerContext);
  const opener = useMemo<SubagentOpener | null>(
    () =>
      parent && {
        ...parent,
        open: (target, newWindow) => {
          onPicked();
          parent.open(target, newWindow);
        },
      },
    [parent, onPicked],
  );
  const lines = (entries: SessionSubagent[]) =>
    entries.map(({key, child, background}) => (
      <SubagentLine key={key} child={child} background={background} />
    ));
  return (
    <SubagentOpenerContext.Provider value={opener}>
      <Heading>{t('Subagents')}</Heading>
      <div className="max-h-64 overflow-y-auto">
        {lines(now)}
        {earlier.length > 0 && (
          <button
            type="button"
            className="flex min-h-8 w-full items-center gap-1.5 rounded-lg border-0 bg-transparent pr-2 pl-8 text-left text-base text-ink-3 hover:bg-tab"
            aria-expanded={past}
            onClick={() => setPast(!past)}
          >
            {t('{n} earlier', {n: earlier.length})}
            <Chevron open={past} size={11} />
          </button>
        )}
        {past && lines(earlier)}
      </div>
    </SubagentOpenerContext.Provider>
  );
}

/** Opens a view in the panel, or something else of the session, with a word on what is there. */
function PlainLine({
  icon,
  value,
  current,
  onClick,
  children,
}: {
  icon: ReactNode;
  value?: string;
  current?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`${LINE} text-ink aria-current:text-accent-text`}
      aria-current={current}
      onClick={onClick}
    >
      <span className="flex flex-none text-ink-2">{icon}</span>
      <span className="flex-none">{children}</span>
      <span className="min-w-0 flex-1 truncate text-right text-sm text-ink-3">
        {value}
      </span>
    </button>
  );
}

/** What git, or outside a repository the session's edits, has to say in a few words. */
function useChanges(view: SessionView): string {
  const git = useStore(s => s.git[view.path]);
  const files = (n: number) => t(n === 1 ? '1 file' : '{n} files', {n});
  if (!git) {
    return view.changes.length
      ? t('{files} this session', {files: files(view.changes.length)})
      : git === null
        ? t('No changes yet')
        : '';
  }
  const changed = changedCount(git);
  return [
    changed
      ? t('{files} changed', {files: files(changed)})
      : t('Nothing to commit'),
    git.ahead > 0 && t('{n} to push', {n: git.ahead}),
    git.behind > 0 && t('{n} to pull', {n: git.behind}),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Reads the project's tasks when the agent finishes a turn, which may have set launching up, and when the window comes back. */
function useLaunchTasks(view: SessionView, tasks: boolean) {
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
}

/**
 * The one button in a session's header, and the list it opens: the project's services to launch and stop, the
 * session's subagents, and the ways to its changes, its files and the find bar. The button says how many subagents
 * are at work, and has a green dot while a service runs. `tasks` is false outside a Code project, which has no tasks
 * to launch.
 *
 * `children` draws the header around the button. The list goes below it, not in it: the header moves the window when
 * dragged, and what is in it does too, so the list would lose its clicks.
 */
export function ControlCenter({
  view,
  tasks,
  onFind,
  children,
}: {
  view: SessionView;
  tasks: boolean;
  /** Opens the find bar; nothing while the conversation is empty. */
  onFind?: () => void;
  children: (button: ReactNode) => ReactNode;
}) {
  const {open, setOpen, root} = useMenu();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const rows = useServiceRows(view.path);
  const list = useStore(s => s.launchTasks[view.path]);
  const changes = useChanges(view);
  const showing = useStore(s =>
    panelOpen(view, s.changesHidden[view.path])
      ? shownView(panelViews(s.panelTabs[view.path]), s.panelTab[view.path])
      : undefined,
  );
  const {now, earlier, working} = useMemo(
    () => sessionSubagents(view.runs),
    [view.runs],
  );
  useLaunchTasks(view, tasks);

  const running = runningCount(rows);
  const close = () => setOpen(false);
  const show = (name: PanelView) => () => {
    close();
    transition('tab', () => showPanelView(view.path, name));
  };
  const words = working ? t('{n} working', {n: working}) : '';
  const label = listOf(
    [
      t('Control center'),
      words,
      running ? t('{services} running', {services: serviceCount(running)}) : '',
    ].filter(Boolean),
  );
  useLayoutEffect(() => {
    const box = panel.current;
    if (!open || !box) {
      return;
    }
    const fit = () => {
      const room = window.innerHeight - box.getBoundingClientRect().top - 24;
      applyStyleVars(box, {'--center-height': `${room}px`});
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);
  const button = (
    <button
      ref={trigger}
      type="button"
      className={`flex min-h-7 min-w-7 items-center justify-center gap-1.75 rounded-lg border-0 bg-transparent pr-1.5 text-base whitespace-nowrap text-ink-2 hover:bg-tab aria-expanded:bg-tab ${words ? 'pl-2' : 'pl-1.5'}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label}
      title={t('Launch, subagents, changes and files')}
      onClick={() => {
        if (!open && tasks) {
          void loadLaunchTasks(view.path);
        }
        setOpen(!open);
      }}
    >
      {words && (
        <>
          <StatusMark status="running" />
          {words}
        </>
      )}
      <span className="relative flex flex-none text-muted">
        <ViewsIcon size={16} />
        {running > 0 && (
          <span className="absolute -top-0.5 -right-0.75 size-1.75 rounded-full bg-add ring-2 ring-surface" />
        )}
      </span>
    </button>
  );
  return (
    <div ref={root} className="relative flex-none">
      {children(button)}
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={t('Control center')}
          className="absolute top-full right-4 z-dropdown max-h-(--center-height) w-100 max-w-11/12 overflow-y-auto rounded-xl border border-solid border-edge bg-surface p-1.5"
        >
          {(rows.length > 0 || list?.error) && (
            <>
              <Heading>{t('Launch')}</Heading>
              {list?.error && (
                <button
                  type="button"
                  className={`${LINE} font-medium text-del`}
                  title={list.error.message}
                  onClick={() => {
                    close();
                    editTasks(view, list);
                  }}
                >
                  {t('{file} has a mistake', {file: baseName(list.file)})}
                </button>
              )}
              {rows.map(row => (
                <ServiceLine
                  key={row.key}
                  path={view.path}
                  row={row}
                  onPicked={close}
                />
              ))}
              <Rule />
            </>
          )}
          {now.length + earlier.length > 0 && (
            <>
              <SubagentList now={now} earlier={earlier} onPicked={close} />
              <Rule />
            </>
          )}
          <PlainLine
            icon={<BranchIcon size={16} />}
            value={changes}
            current={showing === 'git'}
            onClick={show('git')}
          >
            {t('Source Control')}
          </PlainLine>
          {!view.chat && (
            <PlainLine
              icon={<FolderIcon size={16} />}
              current={showing === 'files'}
              onClick={show('files')}
            >
              {t('Files')}
            </PlainLine>
          )}
          {onFind && (
            <PlainLine
              icon={<SearchIcon size={16} />}
              value={keyCombo(['⌘', 'F'])}
              onClick={() => {
                close();
                // Closing the find bar gives the focus back to what had it.
                trigger.current?.focus();
                onFind();
              }}
            >
              {t('Find in conversation')}
            </PlainLine>
          )}
        </div>
      )}
    </div>
  );
}
