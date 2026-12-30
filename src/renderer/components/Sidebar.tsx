import {agentCounts} from '../agents.ts';
import {OrchestrateIcon} from '../icons.tsx';
import {
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  AppId,
  SessionSummary,
  UpdateStatus,
} from '../../shared/protocol.ts';
import {duration, relativeTime} from '../format.ts';
import {byWorkspace, type WorkspaceGroup, workspaceName} from '../grouping.ts';
import {
  AlertIcon,
  ArchiveIcon,
  ChatIcon,
  CheckIcon,
  ComposeIcon,
  CopyIcon,
  DownloadIcon,
  FolderIcon,
  FolderOpenIcon,
  GearIcon,
  MemoryIcon,
  PanelIcon,
  PenIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  SplitIcon,
  TrashIcon,
  UndoIcon,
} from '../icons.tsx';
import {useNow} from '../hooks.ts';
import {commandKey, IS_MAC, IS_WINDOWS, keyName} from '../platform.ts';
import {
  archiveSessions,
  askConfirm,
  attempt,
  deleteSessions,
  getState,
  installUpdate,
  notify,
  openInSplit,
  openMemory,
  openSession,
  openSettings,
  setState,
  settleSession,
  openNewSession,
  togglePin,
  trivium,
  unsettleSession,
  useStore,
} from '../store.ts';
import {MODAL} from '../modal-focus.ts';
import {SESSION_DRAG_TYPE, type Split} from '../split.ts';
import {THEMES} from '../theme.ts';
import {askingPaths, canSettle, threadList} from '../threads.ts';
import {t} from '../i18n.tsx';
import {ContextMenu, type MenuEntry, type MenuItem} from './ContextMenu.tsx';
import {QuotaButton} from './Quota.tsx';
import {RailStatus} from './RailStatus.tsx';
import {Resizer} from './Resizer.tsx';
import {serviceCount} from './ServicesPanel.tsx';
import {SessionName} from './SessionName.tsx';
import {StatusMark} from './Subagents.tsx';

interface ProjectGroup extends WorkspaceGroup {
  pinned: boolean;
}

/** Sessions a project shows before the rest fold behind a "Show more" row. */
const PER_PROJECT = 8;

/** Settled sessions the thread inbox shows at first, and how many more each time it is asked. */
const SETTLED_PAGE = 10;

const pinnedFirst = <T,>(items: T[], pinned: (item: T) => boolean): T[] => [
  ...items.filter(pinned),
  ...items.filter(item => !pinned(item)),
];

/** Pinned projects come first, and pinned sessions first within each project; otherwise the order is kept. */
function groupByProject(
  sessions: SessionSummary[],
  app: AppId,
  pinnedProjects: Record<string, boolean>,
  pinnedSessions: Record<string, boolean>,
): ProjectGroup[] {
  const groups = byWorkspace(
    sessions.filter(session => session.app === app && !session.archived),
  ).map(group => ({
    ...group,
    pinned: !!pinnedProjects[`${app}:${group.cwd}`],
  }));
  return pinnedFirst(groups, group => group.pinned).map(group => ({
    ...group,
    sessions: pinnedFirst(
      group.sessions,
      session => !!pinnedSessions[session.path],
    ),
  }));
}

/** Where a right-click menu opens: at the pointer, or under the element when the keyboard's menu key opened it. */
function menuPoint(event: MouseEvent<HTMLElement>): {x: number; y: number} {
  event.preventDefault();
  const rect = event.currentTarget.getBoundingClientRect();
  const fromKeyboard = event.clientX === 0 && event.clientY === 0;
  return fromKeyboard
    ? {x: rect.left + 12, y: rect.bottom}
    : {x: event.clientX, y: event.clientY};
}

export function confirmDelete(sessions: SessionSummary[], what: string): void {
  const running = sessions.filter(session => session.running);
  if (running.length) {
    notify(
      t('Stop “{title}” before deleting it.', {title: running[0].title}),
      'warning',
    );
    return;
  }
  // Deleting drops the undo point for changes nobody kept or reverted yet.
  const views = getState().views;
  const pending = sessions.reduce(
    (sum, session) => sum + (views[session.path]?.changes.length ?? 0),
    0,
  );
  const changesNote = pending
    ? ` ${t(
        pending === 1
          ? '1 changed file stays as it is, but can no longer be reverted from Trivium.'
          : '{n} changed files stay as they are, but can no longer be reverted from Trivium.',
        {n: pending},
      )}`
    : '';
  const services = sessions.reduce(
    (sum, session) => sum + (getState().services[session.path]?.length ?? 0),
    0,
  );
  const servicesNote = services
    ? ` ${t(services === 1 ? '{services} left running stops too.' : '{services} left running stop too.', {services: serviceCount(services)})}`
    : '';
  void askConfirm({
    title:
      sessions.length === 1
        ? t('Delete this session?')
        : t('Delete {n} sessions?', {n: sessions.length}),
    message: `${t('{what} moves to the Trash, so you can still restore it from there. Files in the project folder are not touched.', {what})}${changesNote}${servicesNote}`,
    confirmLabel:
      sessions.length === 1
        ? t('Delete session')
        : t('Delete {n} sessions', {n: sessions.length}),
  }).then(ok => {
    if (ok) {
      void deleteSessions(sessions.map(session => session.path));
    }
  });
}

async function exportSession(session: SessionSummary): Promise<void> {
  const saved = await attempt(() => trivium.exportSession(session.path));
  if (saved) {
    notify(t('Exported to {path}', {path: saved}), 'info');
  }
}

async function copySessionId(session: SessionSummary): Promise<void> {
  const copied = await attempt(async () => {
    await trivium.copyText(session.id);
    return true;
  });
  if (copied) {
    notify(t('Session ID copied'), 'info');
  }
}

/** Where a row stands in the thread inbox. */
interface ThreadRow {
  /** Since when it is settled; unset while it is active. */
  settledAt?: number;
}

function settleItem(session: SessionSummary, thread: ThreadRow): MenuItem {
  return thread.settledAt === undefined
    ? {
        label: t('Settle session'),
        icon: <CheckIcon size={14} />,
        disabled: !canSettle(session),
        title: session.running
          ? t('Stop the session before settling it')
          : undefined,
        onSelect: () => settleSession(session.path),
      }
    : {
        label: t('Un-settle session'),
        icon: <UndoIcon size={14} />,
        onSelect: () => unsettleSession(session.path),
      };
}

function sessionMenu(
  session: SessionSummary,
  pinned: boolean,
  active: boolean,
  thread: ThreadRow | undefined,
  rename: () => void,
): MenuEntry[] {
  return [
    {
      label: t('Rename session'),
      icon: <PenIcon size={14} />,
      hint: 'F2',
      onSelect: rename,
    },
    {
      label: t(pinned ? 'Unpin session' : 'Pin session'),
      icon: pinned ? <PinOffIcon size={14} /> : <PinIcon size={14} />,
      onSelect: () => togglePin('pinnedSessions', session.path),
    },
    {
      label: t('Open in split view'),
      icon: <SplitIcon size={14} />,
      hint: `${keyName('⌘')} ${t('click')}`,
      // The session on screen has nothing to pair with but itself.
      disabled: active,
      onSelect: () => void openInSplit(session.path),
    },
    'separator',
    {
      label: t('Export messages…'),
      icon: <DownloadIcon size={14} />,
      onSelect: () => void exportSession(session),
    },
    {
      label: t('Copy session ID'),
      icon: <CopyIcon size={14} />,
      hint: session.id.slice(0, 8),
      onSelect: () => void copySessionId(session),
    },
    'separator',
    ...(thread ? [settleItem(session, thread)] : []),
    {
      label: t('Archive session'),
      icon: <ArchiveIcon size={14} />,
      disabled: session.running,
      title: session.running
        ? t('Stop the session before archiving it')
        : undefined,
      onSelect: () => void archiveSessions([session.path], true),
    },
    {
      label: t('Delete session'),
      icon: <TrashIcon size={14} />,
      danger: true,
      disabled: session.running,
      title: session.running
        ? t('Stop the session before deleting it')
        : undefined,
      onSelect: () =>
        confirmDelete([session], t('“{title}”', {title: session.title})),
    },
  ];
}

/** The button over a hovered row's time: Settle or Un-settle in the thread inbox, and Archive in a project's list. */
function RowAction({
  session,
  thread,
}: {
  session: SessionSummary;
  thread?: ThreadRow;
}) {
  const {path, title} = session;
  const settled = thread?.settledAt !== undefined;
  const button = (
    label: string,
    hint: string,
    icon: ReactNode,
    onClick: () => void,
  ) => (
    <button
      type="button"
      className={
        thread && !settled
          ? 'row-action top-auto bottom-0.5 transform-none'
          : 'row-action'
      }
      aria-label={label}
      title={hint}
      onClick={onClick}
    >
      {icon}
    </button>
  );
  if (settled) {
    return button(
      t('Un-settle {title}', {title}),
      t('Un-settle session'),
      <UndoIcon size={13} />,
      () => unsettleSession(path),
    );
  }
  if (thread) {
    return canSettle(session)
      ? button(
          t('Settle {title}', {title}),
          t('Settle session'),
          <CheckIcon size={14} />,
          () => settleSession(path),
        )
      : null;
  }
  return session.running
    ? null
    : button(
        t('Archive {title}', {title}),
        t('Archive session'),
        <ArchiveIcon size={13} />,
        () => void archiveSessions([path], true),
      );
}

/** What an unread session in the thread inbox says of its last run, with the mark a subagent that ended so has. */
const ENDED = {
  done: {word: 'Finished', mark: 'done', tone: 'text-add'},
  error: {word: 'Failed', mark: 'error', tone: 'text-del'},
  aborted: {word: 'Stopped', mark: 'stopped', tone: 'text-muted'},
} as const;

function EndedWord({ended}: {ended: keyof typeof ENDED}) {
  const {word, mark, tone} = ENDED[ended];
  return (
    <span className={`flex items-center gap-1 text-sm font-medium ${tone}`}>
      <StatusMark status={mark} />
      {t(word)}
    </span>
  );
}

function SessionRow({
  session,
  active,
  inSplit,
  pinned,
  startedAt,
  thread,
  onRenamed,
}: {
  session: SessionSummary;
  active: boolean;
  /** On screen in the split view, beside the focused session. */
  inSplit: boolean;
  pinned: boolean;
  startedAt?: number;
  /** Set in the thread inbox, where the row says which project it is in and settles instead of archiving. */
  thread?: ThreadRow;
  /** Set when it is to show with its name open to change; called once that is over. */
  onRenamed?: () => void;
}) {
  const now = useNow(session.running ? 1000 : 60_000);
  const services = useStore(s => s.services[session.path]?.length ?? 0);
  const view = useStore(s => s.views[session.path]);
  const needsYou = useStore(
    s =>
      session.app === 'code' &&
      (session.needsYou === true ||
        s.dialogs.some(dialog => dialog.sessionPath === session.path)),
  );
  const agents = view
    ? agentCounts(view.runs).running
    : (session.agents?.running ?? 0);
  const [menu, setMenu] = useState<{x: number; y: number}>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  const [renaming, setRenaming] = useState(onRenamed !== undefined);
  const row = useRef<HTMLButtonElement>(null);
  const settled = thread?.settledAt !== undefined;
  // Active in the thread inbox, its title has a line to itself, over its project, what the row marks and the time.
  const twoLines = thread !== undefined && !settled;
  // F2 renames the session whose row or menu has focus. If none takes the key, the one on screen hears it on the window.
  const onKey = useCallback(
    (event: KeyboardEvent) => {
      if (
        event.key !== 'F2' ||
        event.defaultPrevented ||
        document.querySelector(MODAL)
      ) {
        return;
      }
      event.preventDefault();
      closeMenu();
      setRenaming(true);
    },
    [closeMenu],
  );
  useEffect(() => {
    if (!active) {
      return;
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onKey]);
  if (renaming) {
    return (
      <SessionName
        session={session}
        indented={!twoLines}
        onDone={keyboard => {
          setRenaming(false);
          onRenamed?.();
          if (keyboard) {
            requestAnimationFrame(() => row.current?.focus());
          }
        }}
      />
    );
  }
  return (
    <div
      className={`session-item${session.running ? ' running' : ''}${menu ? ' menu-open' : ''}${inSplit ? ' in-split' : ''}`}
      role="presentation"
      onKeyDown={event => onKey(event.nativeEvent)}
    >
      <button
        ref={row}
        type="button"
        className={
          twoLines
            ? 'session-row min-h-11.5 flex-wrap content-center gap-y-0 pl-2.5'
            : 'session-row'
        }
        aria-current={active ? 'page' : undefined}
        aria-label={
          needsYou
            ? t('{title}, needs your answer', {title: session.title})
            : undefined
        }
        aria-haspopup="menu"
        draggable
        onDragStart={event => {
          event.dataTransfer.setData(SESSION_DRAG_TYPE, session.path);
          event.dataTransfer.effectAllowed = 'move';
        }}
        onClick={event =>
          void (commandKey(event)
            ? openInSplit(session.path)
            : openSession(session.path))
        }
        onContextMenu={event => setMenu(menuPoint(event))}
        title={
          settled
            ? `${session.title} · ${workspaceName(session)}`
            : session.title
        }
      >
        {twoLines ? (
          <>
            <span
              className={`w-full truncate ${needsYou || session.unread ? 'font-medium text-ink' : ''}`}
            >
              {session.title}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-muted">
              {workspaceName(session)}
            </span>
          </>
        ) : (
          <span className="title ellipsis">{session.title}</span>
        )}
        {inSplit && (
          <span
            className="split-mark"
            role="img"
            aria-label={t('In split view')}
            title={t('In split view')}
          >
            <SplitIcon size={12} />
          </span>
        )}
        {pinned && (
          <span className="pin-mark" aria-label={t('Pinned')}>
            <PinIcon size={11} />
          </span>
        )}
        {services > 0 && (
          <span
            className={thread ? 'flex flex-none text-add' : 'service-dot'}
            role="img"
            aria-label={serviceCount(services)}
            title={t('{services} running', {services: serviceCount(services)})}
          >
            {thread && <ServerIcon size={12} />}
          </span>
        )}
        {/* The thread inbox says in words what is the user's turn; a dot there would need its colour learned. */}
        {needsYou && thread ? (
          <span className="flex flex-none items-center gap-1.25 text-sm font-medium text-warn">
            <AlertIcon size={13} />
            {t('Needs you')}
          </span>
        ) : needsYou ? (
          <span className="running-meta attn">
            <span className="live-dot attn" />
            {t('Needs you')}
          </span>
        ) : session.running ? (
          <span className="running-meta">
            {!thread && <span className="live-dot" />}
            {agents > 0 && (
              <span
                className="agents-count"
                aria-label={t(
                  agents === 1 ? '1 agent working' : '{n} agents working',
                  {n: agents},
                )}
              >
                <OrchestrateIcon size={11} />
                {agents} ·{' '}
              </span>
            )}
            {startedAt ? duration(now - startedAt) : ''}
          </span>
        ) : twoLines && session.unread ? (
          // One element, which makes room for the button on a hovered row: Settle is a tick as well.
          <span className="session-meta flex items-center gap-1.75">
            <EndedWord ended={session.ended ?? 'done'} />
            {relativeTime(session.modified, now)}
          </span>
        ) : (
          <>
            {session.unread && (
              <span className="unread-dot" aria-label={t('Unread')} />
            )}
            <span className="session-meta">
              {relativeTime(thread?.settledAt ?? session.modified, now)}
            </span>
          </>
        )}
      </button>
      <RowAction session={session} thread={thread} />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={session.title}
          entries={sessionMenu(session, pinned, active, thread, () =>
            setRenaming(true),
          )}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}

function archiveProject(app: AppId, group: ProjectGroup): void {
  const running = group.sessions.find(session => session.running);
  if (running) {
    notify(
      t('Stop “{title}” before archiving it.', {title: running.title}),
      'warning',
    );
    return;
  }
  const mode = t(THEMES[app].name);
  const n = group.sessions.length;
  const what = t(
    n === 1
      ? 'The {mode} session in {project}'
      : 'Every {mode} session in {project} ({n})',
    {mode, project: group.name, n},
  );
  void askConfirm({
    title: t('Archive {project} in {mode}?', {project: group.name, mode}),
    message: t('{what} moves to Archived, so you can restore it from there.', {
      what,
    }),
    confirmLabel:
      n === 1 ? t('Archive session') : t('Archive {n} sessions', {n}),
    safe: true,
  }).then(ok => {
    if (ok) {
      void archiveSessions(
        group.sessions.map(session => session.path),
        true,
      );
    }
  });
}

function projectMenu(app: AppId, group: ProjectGroup): MenuEntry[] {
  return [
    {
      label: t(group.pinned ? 'Unpin project' : 'Pin project'),
      icon: group.pinned ? <PinOffIcon size={14} /> : <PinIcon size={14} />,
      onSelect: () => togglePin('pinnedProjects', `${app}:${group.cwd}`),
    },
    {
      label: t('New session'),
      icon: <PlusIcon size={14} />,
      onSelect: () => openNewSession(group.cwd),
    },
    'separator',
    {
      label: t('Archive all sessions'),
      icon: <ArchiveIcon size={14} />,
      onSelect: () => archiveProject(app, group),
    },
  ];
}

function ProjectSection({
  app,
  group,
  selected,
  split,
}: {
  app: AppId;
  group: ProjectGroup;
  selected?: string;
  split?: Split;
}) {
  const views = useStore(s => s.views);
  const pinnedSessions = useStore(s => s.pinnedSessions);
  const key = `${app}:${group.cwd}`;
  const folded = useStore(s => !!s.collapsed[key]);
  const [showAll, setShowAll] = useState(false);
  const [menu, setMenu] = useState<{x: number; y: number}>();
  const hidden = group.sessions.length - PER_PROJECT;
  const shown =
    showAll || hidden <= 0
      ? group.sessions
      : group.sessions.slice(0, PER_PROJECT);
  const closeMenu = useCallback(() => setMenu(undefined), []);
  return (
    <section className="project" aria-label={group.name}>
      <div
        className={`project-head${menu ? ' menu-open' : ''}`}
        title={group.cwd}
        onContextMenu={event => setMenu(menuPoint(event))}
      >
        <button
          type="button"
          className="project-toggle"
          aria-expanded={!folded}
          aria-haspopup="menu"
          onClick={() =>
            setState(s => ({
              collapsed: {...s.collapsed, [key]: !s.collapsed[key]},
            }))
          }
        >
          {group.chat ? (
            <ChatIcon size={15} />
          ) : folded ? (
            <FolderIcon size={15} />
          ) : (
            <FolderOpenIcon size={15} />
          )}
          <span className="ellipsis">{group.name}</span>
          {group.pinned && (
            <span className="pin-mark" aria-label={t('Pinned')}>
              <PinIcon size={11} />
            </span>
          )}
        </button>
        <span className="count">{group.sessions.length}</span>
        <button
          type="button"
          className="project-action"
          aria-label={t('Archive all {mode} sessions in {project}', {
            mode: t(THEMES[app].name),
            project: group.name,
          })}
          title={t('Archive all {mode} sessions in {project}', {
            mode: t(THEMES[app].name),
            project: group.name,
          })}
          onClick={() => archiveProject(app, group)}
        >
          <ArchiveIcon size={12} />
        </button>
        <button
          type="button"
          className="project-action"
          aria-label={t('New session in {project}', {project: group.name})}
          title={t('New session in {project}', {project: group.name})}
          onClick={() => openNewSession(group.cwd)}
        >
          <PlusIcon size={13} />
        </button>
      </div>
      {!folded &&
        shown.map(session => (
          <SessionRow
            key={session.path}
            session={session}
            active={session.path === selected}
            inSplit={
              session.path !== selected && !!split?.includes(session.path)
            }
            pinned={!!pinnedSessions[session.path]}
            startedAt={views[session.path]?.runs.at(-1)?.startedAt}
          />
        ))}
      {!folded && hidden > 0 && (
        <button
          type="button"
          className="show-more"
          aria-expanded={showAll}
          onClick={() => setShowAll(open => !open)}
        >
          {showAll ? t('Show less') : t('Show {n} more', {n: hidden})}
        </button>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={group.name}
          entries={projectMenu(app, group)}
          onClose={closeMenu}
        />
      )}
    </section>
  );
}

/** Sessions folded into one line at the bottom of the thread inbox, set like the Settings row it sits over. */
function ThreadFold({
  icon,
  name,
  count,
  open,
  onToggle,
  children,
}: {
  icon: ReactNode;
  name: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="flex max-h-1/2 flex-col gap-0.5" aria-label={name}>
      <div className="project-head">
        <button
          type="button"
          className="project-toggle gap-2.25 font-normal"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span className="grid size-4 flex-none place-items-center">
            {icon}
          </span>
          <span className="flex-1">{name}</span>
          <span className="text-xs text-muted tabular-nums">{count}</span>
        </button>
      </div>
      {open && (
        <div className="project -mr-1.5 min-h-0 overflow-y-auto pr-1.5">
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Every project's sessions as one list of those that are the user's turn. The ones at work and the settled ones are
 * folded at the bottom.
 */
function ThreadInbox({selected, split}: {selected?: string; split?: Split}) {
  const sessions = useStore(s => s.sessions);
  const marks = useStore(s => s.threadMarks);
  const pinnedSessions = useStore(s => s.pinnedSessions);
  const views = useStore(s => s.views);
  const dialogs = useStore(s => s.dialogs);
  // Not kept like a project's fold: the sidebar always opens on the sessions still to finish. One fold is open at a
  // time, which leaves that list at least half of the height.
  const [open, setOpen] = useState<'working' | 'settled'>();
  const toggle = (fold: 'working' | 'settled') => () =>
    setOpen(open === fold ? undefined : fold);
  const [renaming, setRenaming] = useState<string>();
  const [limit, setLimit] = useState(SETTLED_PAGE);
  const now = useNow(60_000);
  const {active, working, settled} = threadList(
    sessions,
    marks,
    pinnedSessions,
    askingPaths(dialogs),
    now,
  );
  // F2 renames the session on screen, whose row listens for it. Folded away at work it has none, so this shows it.
  const tucked =
    open !== 'working' && working.some(({path}) => path === selected);
  useEffect(() => {
    if (!tucked) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === 'F2' &&
        !event.defaultPrevented &&
        !document.querySelector(MODAL)
      ) {
        event.preventDefault();
        setOpen('working');
        setRenaming(selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tucked, selected]);
  const hidden = settled.length - limit;
  const row = (session: SessionSummary, thread: ThreadRow) => (
    <SessionRow
      key={session.path}
      session={session}
      active={session.path === selected}
      inSplit={session.path !== selected && !!split?.includes(session.path)}
      pinned={!!pinnedSessions[session.path]}
      startedAt={views[session.path]?.runs.at(-1)?.startedAt}
      thread={thread}
      onRenamed={
        session.path === renaming ? () => setRenaming(undefined) : undefined
      }
    />
  );
  return (
    <>
      <section
        className="project -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5"
        aria-label={t('Active sessions')}
      >
        {active.map(session => row(session, {}))}
        {!active.length && (
          <p className="sb-empty">
            {t(
              working.length ? 'Nothing needs you now.' : 'No active sessions.',
            )}
          </p>
        )}
      </section>
      {working.length > 0 && (
        <ThreadFold
          icon={<StatusMark status="running" />}
          name={t('Working')}
          count={working.length}
          open={open === 'working'}
          onToggle={toggle('working')}
        >
          {working.map(session => row(session, {}))}
        </ThreadFold>
      )}
      {settled.length > 0 && (
        <ThreadFold
          icon={<CheckIcon size={16} />}
          name={t('Settled')}
          count={settled.length}
          open={open === 'settled'}
          onToggle={toggle('settled')}
        >
          {settled
            .slice(0, limit)
            .map(({session, at}) => row(session, {settledAt: at}))}
          {hidden > 0 && (
            <button
              type="button"
              className="show-more"
              onClick={() => setLimit(limit + SETTLED_PAGE)}
            >
              {t('Show {n} more', {n: Math.min(hidden, SETTLED_PAGE)})}
            </button>
          )}
        </ThreadFold>
      )}
    </>
  );
}

/** The sidebar's sessions: by project, or as one inbox while that beta is on. */
export function SessionGroups() {
  const app = useStore(s => s.app);
  const threadInbox = useStore(s => s.settings?.threadInbox);
  const sessions = useStore(s => s.sessions);
  const selected = useStore(s => s.selected[s.app]);
  const split = useStore(s => s.split[s.app]);
  const pinnedProjects = useStore(s => s.pinnedProjects);
  const pinnedSessions = useStore(s => s.pinnedSessions);
  const groups = groupByProject(sessions, app, pinnedProjects, pinnedSessions);
  if (!groups.length) {
    return (
      <p className="sb-empty">
        {t('No {mode} sessions yet.', {mode: t(THEMES[app].name)})}
      </p>
    );
  }
  if (threadInbox) {
    return <ThreadInbox selected={selected} split={split} />;
  }
  return (
    <>
      {groups.map(group => (
        <ProjectSection
          key={group.cwd}
          app={app}
          group={group}
          selected={selected}
          split={split}
        />
      ))}
    </>
  );
}

/** Folds or unfolds the sidebar. On Windows it sits in the title bar beside the name, folded or not. */
export function SidebarToggle({rail = false}: {rail?: boolean}) {
  const folded = useStore(s => s.folded);
  return (
    <button
      type="button"
      className={rail ? 'rail-btn panel' : 'icon-btn sidebar-toggle'}
      aria-label={t(folded ? 'Expand sidebar' : 'Fold sidebar')}
      aria-expanded={!folded}
      title={t(folded ? 'Sessions · click to keep open' : 'Fold sidebar')}
      onMouseEnter={() => {
        if (!folded) {
          return;
        }
        cancelPeekClose();
        setState({peek: true});
      }}
      onMouseLeave={() => {
        if (folded) {
          schedulePeekClose();
        }
      }}
      onClick={() => {
        cancelPeekClose();
        setState(s => ({folded: !s.folded, peek: false}));
      }}
    >
      <PanelIcon size={rail ? 17 : 16} />
    </button>
  );
}

export function Sidebar() {
  const threadInbox = useStore(s => s.settings?.threadInbox);
  // In the thread inbox the other commands are icons at the end of Search's line, which leaves the height to the sessions.
  const command = (label: string, icon: ReactNode, onClick: () => void) => (
    <button
      type="button"
      className={threadInbox ? 'icon-btn' : 'sb-row'}
      title={threadInbox ? label : undefined}
      onClick={onClick}
    >
      {icon}
      <span className={threadInbox ? 'sr-only' : 'label'}>{label}</span>
    </button>
  );
  const newSession = command(
    t('New session'),
    threadInbox ? <ComposeIcon /> : <PlusIcon />,
    () => openNewSession(),
  );
  return (
    <nav className="sidebar" aria-label={t('Sessions')}>
      <Resizer target="sidebar" />
      {/* On Windows the toggle is in the title bar; on macOS it shares the window buttons' row. */}
      {IS_MAC && (
        <div className="sb-titlebar drag">
          <SidebarToggle />
        </div>
      )}
      {!IS_MAC && !IS_WINDOWS && (
        <div className="sb-head drag">
          <SidebarToggle />
        </div>
      )}
      <div className={threadInbox ? 'flex items-center pr-1' : 'sb-rows'}>
        <button
          type="button"
          className="sb-row"
          onClick={() => setState({overlay: 'search'})}
        >
          <SearchIcon />
          <span className="label">{t('Search')}</span>
        </button>
        {!threadInbox && newSession}
        {command(t('Memory'), <MemoryIcon />, openMemory)}
        {command(t('Archived'), <ArchiveIcon />, () =>
          setState({overlay: 'archived'}),
        )}
        {threadInbox && newSession}
      </div>
      <div className="sb-label" aria-hidden="true">
        {t(threadInbox ? 'Sessions' : 'Projects')}
      </div>
      <div className={threadInbox ? 'sb-sessions -mb-3' : 'sb-sessions'}>
        <SessionGroups />
      </div>
      <UpdateRow />
      <div className="relative flex items-center">
        <button
          type="button"
          className="sb-row min-w-0"
          onClick={() => openSettings()}
        >
          <GearIcon />
          <span className="label">{t('Settings')}</span>
        </button>
        <QuotaButton />
      </div>
    </nav>
  );
}

/** What the sidebar says about a newer Trivium, or nothing while there is none. */
function updateLabel(
  update: UpdateStatus,
):
  | {title: string; detail: string; progress?: number; busy: boolean}
  | undefined {
  switch (update.state) {
    case 'available':
      return {
        title: t('Update to {version}', {version: update.release.version}),
        detail: t(
          update.release.installable
            ? 'Downloads and restarts Trivium'
            : 'Opens the download page',
        ),
        busy: false,
      };
    case 'downloading': {
      const progress = update.total ? update.received / update.total : 0;
      return {
        title: t('Downloading {version}', {version: update.release.version}),
        detail: `${Math.floor(progress * 100)}%`,
        progress,
        busy: true,
      };
    }
    case 'installing':
      return {
        title: t('Installing {version}', {version: update.release.version}),
        detail: t("Trivium restarts when it's done"),
        busy: true,
      };
    case 'ready':
      return {
        title: t('Restart to update'),
        detail: t('{version} is ready', {version: update.release.version}),
        busy: false,
      };
    case 'error':
      return update.release
        ? {title: t('Update failed'), detail: t('Try again'), busy: false}
        : undefined;
    default:
      return undefined;
  }
}

function UpdateRow() {
  const update = useStore(s => s.update);
  const label = updateLabel(update);
  if (!label) {
    return null;
  }
  return (
    <button
      type="button"
      className={`sb-update${update.state === 'error' ? ' failed' : ''}`}
      disabled={label.busy}
      title={update.state === 'error' ? update.message : undefined}
      onClick={() => void installUpdate()}
    >
      <DownloadIcon size={15} />
      <span className="sb-update-text">
        <span className="sb-update-title">{label.title}</span>
        <span className="sb-update-detail">{label.detail}</span>
      </span>
      {label.progress !== undefined && (
        <span className="sb-update-bar" aria-hidden="true">
          <span style={{width: `${label.progress * 100}%`}} />
        </span>
      )}
    </button>
  );
}

function UpdateRailButton() {
  const update = useStore(s => s.update);
  const label = updateLabel(update);
  if (!label) {
    return null;
  }
  const text = label.busy ? `${label.title}, ${label.detail}` : label.title;
  return (
    <button
      type="button"
      className="rail-btn rail-update"
      aria-label={text}
      title={text}
      disabled={label.busy}
      onClick={() => void installUpdate()}
    >
      <DownloadIcon size={17} />
    </button>
  );
}

/** Closes the peek panel shortly after the pointer leaves both the rail button and the panel. */
const peekTimer: {current?: ReturnType<typeof setTimeout>} = {};
export const cancelPeekClose = () => clearTimeout(peekTimer.current);
export const schedulePeekClose = () => {
  clearTimeout(peekTimer.current);
  peekTimer.current = setTimeout(() => setState({peek: false}), 250);
};

export function Rail() {
  const threadInbox = useStore(s => s.settings?.threadInbox);
  return (
    <nav
      className="rail drag"
      aria-label={t('Tools')}
      onMouseLeave={schedulePeekClose}
    >
      {!IS_WINDOWS && (
        <>
          <SidebarToggle rail />
          <span className="rail-sep" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="rail-btn"
        aria-label={t('Search')}
        title={t('Search')}
        onClick={() => setState({overlay: 'search'})}
      >
        <SearchIcon size={17} />
      </button>
      <button
        type="button"
        className="rail-btn"
        aria-label={t('New session')}
        title={t('New session')}
        onClick={() => openNewSession()}
      >
        {threadInbox ? <ComposeIcon size={17} /> : <PlusIcon size={17} />}
      </button>
      <button
        type="button"
        className="rail-btn"
        aria-label={t('Memory')}
        title={t('Memory')}
        onClick={openMemory}
      >
        <MemoryIcon size={17} />
      </button>
      <button
        type="button"
        className="rail-btn"
        aria-label={t('Archived')}
        title={t('Archived')}
        onClick={() => setState({overlay: 'archived'})}
      >
        <ArchiveIcon size={17} />
      </button>
      <RailStatus />
      <span style={{flex: 1}} />
      <UpdateRailButton />
      <QuotaButton rail />
      <button
        type="button"
        className="rail-btn"
        aria-label={t('Settings')}
        title={t('Settings')}
        onClick={() => openSettings()}
      >
        <GearIcon size={17} />
      </button>
    </nav>
  );
}

export function PeekPanel() {
  useEffect(() => () => cancelPeekClose(), []);
  return (
    <div
      className="peek"
      role="region"
      aria-label={t('Sessions')}
      onMouseEnter={cancelPeekClose}
      onMouseLeave={schedulePeekClose}
    >
      <SessionGroups />
    </div>
  );
}
