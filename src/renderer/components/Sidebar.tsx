import {agentCounts} from '../agents.ts';
import {OrchestrateIcon} from '../icons.tsx';
import {type MouseEvent, useCallback, useEffect, useState} from 'react';
import type {
  AppId,
  SessionSummary,
  UpdateStatus,
} from '../../shared/protocol.ts';
import {APP_IDS} from '../../shared/protocol.ts';
import {duration, relativeTime} from '../format.ts';
import {byWorkspace, type WorkspaceGroup} from '../grouping.ts';
import {
  AppIcon,
  ArchiveIcon,
  ChatIcon,
  CopyIcon,
  DownloadIcon,
  FolderIcon,
  FolderOpenIcon,
  GearIcon,
  MemoryIcon,
  PanelIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SearchIcon,
  SplitIcon,
  TrashIcon,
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
  openNewSession,
  switchApp,
  togglePin,
  trivium,
  useStore,
} from '../store.ts';
import {SESSION_DRAG_TYPE, type Split} from '../split.ts';
import {THEMES} from '../theme.ts';
import {t} from '../i18n.tsx';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';
import {Resizer} from './Resizer.tsx';
import {serviceCount} from './ServicesPanel.tsx';

interface ProjectGroup extends WorkspaceGroup {
  pinned: boolean;
}

/** Sessions a project shows before the rest fold behind a "Show more" row. */
const PER_PROJECT = 8;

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

function sessionMenu(
  session: SessionSummary,
  pinned: boolean,
  active: boolean,
): MenuEntry[] {
  return [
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
      label: t(pinned ? 'Unpin session' : 'Pin session'),
      icon: pinned ? <PinOffIcon size={14} /> : <PinIcon size={14} />,
      onSelect: () => togglePin('pinnedSessions', session.path),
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

function SessionRow({
  session,
  active,
  inSplit,
  pinned,
  startedAt,
}: {
  session: SessionSummary;
  active: boolean;
  /** On screen in the split view, beside the focused session. */
  inSplit: boolean;
  pinned: boolean;
  startedAt?: number;
}) {
  const now = useNow(session.running ? 1000 : 60_000);
  const services = useStore(s => s.services[session.path]?.length ?? 0);
  const view = useStore(s => s.views[session.path]);
  const needsYou = useStore(
    s =>
      session.app === 'code' &&
      s.dialogs.some(dialog => dialog.sessionPath === session.path),
  );
  const agents = view
    ? agentCounts(view.runs).running
    : (session.agents?.running ?? 0);
  const [menu, setMenu] = useState<{x: number; y: number}>();
  const closeMenu = useCallback(() => setMenu(undefined), []);
  return (
    <div
      className={`session-item${session.running ? ' running' : ''}${menu ? ' menu-open' : ''}${inSplit ? ' in-split' : ''}`}
    >
      <button
        type="button"
        className="session-row"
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
        title={session.title}
      >
        <span className="title ellipsis">{session.title}</span>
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
            className="service-dot"
            role="img"
            aria-label={serviceCount(services)}
            title={t('{services} running', {services: serviceCount(services)})}
          />
        )}
        {needsYou ? (
          <span className="running-meta attn">
            <span className="live-dot attn" />
            {t('Needs you')}
          </span>
        ) : session.running ? (
          <span className="running-meta">
            <span className="live-dot" />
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
        ) : (
          <>
            {session.unread && (
              <span className="unread-dot" aria-label={t('Unread')} />
            )}
            <span className="session-meta">
              {relativeTime(session.modified, now)}
            </span>
          </>
        )}
      </button>
      {!session.running && (
        <button
          type="button"
          className="row-action"
          aria-label={t('Archive {title}', {title: session.title})}
          title={t('Archive session')}
          onClick={() => void archiveSessions([session.path], true)}
        >
          <ArchiveIcon size={13} />
        </button>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={session.title}
          entries={sessionMenu(session, pinned, active)}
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

export function SessionGroups() {
  const app = useStore(s => s.app);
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

export function AppSwitcher() {
  const app = useStore(s => s.app);
  const sessions = useStore(s => s.sessions);
  const dialogs = useStore(s => s.dialogs);
  return (
    <nav className="switcher" aria-label={t('Modes')}>
      {APP_IDS.map(id => {
        const busy =
          id !== app &&
          sessions.some(session => session.app === id && session.running);
        const needsYou =
          id === 'code' &&
          dialogs.some(dialog =>
            sessions.some(
              session =>
                session.path === dialog.sessionPath && session.app === id,
            ),
          );
        return (
          <button
            key={id}
            type="button"
            aria-label={
              needsYou
                ? t('{mode} · a session needs you', {mode: t(THEMES[id].name)})
                : t(THEMES[id].name)
            }
            aria-current={id === app ? 'page' : undefined}
            title={t(THEMES[id].name)}
            onClick={() => switchApp(id)}
          >
            <AppIcon app={id} />
            {(busy || needsYou) && (
              <span
                className="busy-dot"
                style={{
                  background: needsYou ? 'var(--warn)' : THEMES[id].accent,
                }}
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

function SidebarToggle({rail = false}: {rail?: boolean}) {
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

/** The current mode's name, in the mode's accent. */
function ModeTitle({app}: {app: AppId}) {
  return <span className="app-name ellipsis">{t(THEMES[app].name)}</span>;
}

export function Sidebar() {
  const app = useStore(s => s.app);
  return (
    <nav className="sidebar" aria-label={t('Modes and sessions')}>
      <Resizer target="sidebar" />
      {/* On macOS the app switcher shares the title bar row with the window buttons. */}
      {IS_MAC && (
        <div className="sb-titlebar drag">
          <AppSwitcher />
        </div>
      )}
      <div className="sb-head drag">
        <ModeTitle app={app} />
        {!IS_MAC && !IS_WINDOWS && <AppSwitcher />}
        <SidebarToggle />
      </div>
      <div className="sb-rows">
        <button
          type="button"
          className="sb-row"
          onClick={() => setState({overlay: 'search'})}
        >
          <SearchIcon />
          <span className="label">{t('Search')}</span>
        </button>
        <button
          type="button"
          className="sb-row"
          onClick={() => openNewSession()}
        >
          <PlusIcon />
          <span className="label">{t('New session')}</span>
        </button>
        <button type="button" className="sb-row" onClick={openMemory}>
          <MemoryIcon />
          <span className="label">{t('Memory')}</span>
        </button>
        <button
          type="button"
          className="sb-row"
          onClick={() => setState({overlay: 'archived'})}
        >
          <ArchiveIcon />
          <span className="label">{t('Archived')}</span>
        </button>
      </div>
      <div className="sb-label" aria-hidden="true">
        {t('Projects')}
      </div>
      <div className="sb-sessions">
        <SessionGroups />
      </div>
      <UpdateRow />
      <button type="button" className="sb-row" onClick={() => openSettings()}>
        <GearIcon />
        <span className="label">{t('Settings')}</span>
      </button>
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
  const app = useStore(s => s.app);
  const sessions = useStore(s => s.sessions);
  const dialogs = useStore(s => s.dialogs);
  return (
    <nav
      className="rail drag"
      aria-label={t(IS_WINDOWS ? 'Tools' : 'Apps and tools')}
      onMouseLeave={schedulePeekClose}
    >
      <SidebarToggle rail />
      <span className="rail-sep" aria-hidden="true" />
      {!IS_WINDOWS && (
        <>
          {APP_IDS.map(id => {
            const busy =
              id !== app &&
              sessions.some(session => session.app === id && session.running);
            const needsYou =
              id === 'code' &&
              dialogs.some(dialog =>
                sessions.some(
                  session =>
                    session.path === dialog.sessionPath && session.app === id,
                ),
              );
            return (
              <button
                key={id}
                type="button"
                className="rail-btn app"
                aria-label={
                  needsYou
                    ? t('{mode} · a session needs you', {
                        mode: t(THEMES[id].name),
                      })
                    : t(THEMES[id].name)
                }
                aria-current={id === app ? 'page' : undefined}
                title={t(THEMES[id].name)}
                onClick={() => switchApp(id)}
              >
                <AppIcon app={id} size={16} />
                {(busy || needsYou) && (
                  <span
                    className="busy-dot"
                    style={{
                      background: needsYou ? 'var(--warn)' : THEMES[id].accent,
                      borderColor: 'var(--chrome)',
                    }}
                  />
                )}
              </button>
            );
          })}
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
        <PlusIcon size={17} />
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
      <span style={{flex: 1}} />
      <UpdateRailButton />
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
  const app = useStore(s => s.app);
  useEffect(() => () => cancelPeekClose(), []);
  return (
    <div
      className="peek"
      role="region"
      aria-label={t('Sessions')}
      onMouseEnter={cancelPeekClose}
      onMouseLeave={schedulePeekClose}
    >
      <div className="peek-title">
        <ModeTitle app={app} />
      </div>
      <SessionGroups />
    </div>
  );
}
