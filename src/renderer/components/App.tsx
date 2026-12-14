import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {appIconFilename} from '../../shared/branding.ts';
import type {AppId, Notice} from '../../shared/protocol.ts';
import {APP_IDS} from '../../shared/protocol.ts';
import {
  AlertIcon,
  Chevron,
  CloseIcon,
  InfoIcon,
  MaximizeIcon,
  MinusIcon,
  RestoreIcon,
  TriviumIcon,
  WarnIcon,
} from '../icons.tsx';
import {
  attempt,
  closeSettings,
  openNewSession,
  openNewTab,
  dismissNotice,
  getState,
  holdNotice,
  notify,
  openSettings,
  reopenPanelTab,
  setState,
  showPanelView,
  switchApp,
  toggleSplit,
  trivium,
  useStore,
} from '../store.ts';
import {NEUTRAL, sectionTheme, themeVars} from '../theme.ts';
import {panelFor, panelOpen} from '../panels.ts';
import {commandKey, IS_MAC, IS_WINDOWS} from '../platform.ts';
import {installSelectAll} from '../select-area.ts';
import {t} from '../i18n.tsx';
import {ChangesPanel} from './ChangesPanel.tsx';
import {focusTerminal} from './TerminalPanel.tsx';
import {EmptyPanel} from './EmptyPanel.tsx';
import {ImageLightbox} from './ImageTile.tsx';
import {NotePanel} from './NotePanel.tsx';
import {LaunchConfirm} from './Launch.tsx';
import {
  ArchivedPanel,
  ConfirmDialog,
  SearchOverlay,
  StartingSessionDialog,
  TrustDialog,
} from './Overlays.tsx';
import {NewSessionPane} from './NewSession.tsx';
import {Panes} from './Panes.tsx';
import {MemoryPage} from './Memory.tsx';
import {SettingsPage} from './Settings.tsx';
import {AppSwitcher, PeekPanel, Rail, Sidebar} from './Sidebar.tsx';

function WindowTitleBar({
  app,
  showAppSwitcher = false,
}: {
  app: AppId;
  showAppSwitcher?: boolean;
}) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!IS_WINDOWS) {
      return;
    }
    void trivium.windowIsMaximized().then(setMaximized);
    return trivium.onWindowMaximized(setMaximized);
  }, []);
  return (
    <header className="window-titlebar drag" aria-label={t('Trivium window')}>
      <span className="window-mark" aria-hidden="true">
        <TriviumIcon app={app} size={18} />
      </span>
      <span>Trivium</span>
      {IS_WINDOWS && showAppSwitcher && (
        <div className="window-app-switcher">
          <AppSwitcher />
        </div>
      )}
      {IS_WINDOWS && (
        <div className="window-controls">
          <button
            type="button"
            aria-label={t('Minimize')}
            title={t('Minimize')}
            onClick={() => void trivium.windowMinimize()}
          >
            <MinusIcon size={13} />
          </button>
          <button
            type="button"
            aria-label={t(maximized ? 'Restore' : 'Maximize')}
            title={t(maximized ? 'Restore' : 'Maximize')}
            onClick={() => void trivium.windowToggleMaximize()}
          >
            {maximized ? <RestoreIcon size={12} /> : <MaximizeIcon size={12} />}
          </button>
          <button
            type="button"
            className="close"
            aria-label={t('Close')}
            title={t('Close')}
            onClick={() => void trivium.windowClose()}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}
    </header>
  );
}

/** One line high, so a long error doesn't cover the thread; the user can expand it to read the rest. */
function Toast({notice}: {notice: Notice}) {
  const text = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const element = text.current;
    if (element && !expanded) {
      setClipped(
        element.scrollHeight > element.clientHeight + 1 ||
          element.scrollWidth > element.clientWidth + 1,
      );
    }
  }, [notice.message, expanded]);
  return (
    <div
      className={`toast ${notice.level}${expanded ? ' expanded' : ''}`}
      role={notice.level === 'error' ? 'alert' : 'status'}
    >
      <span className="toast-icon">
        {notice.level === 'error' ? (
          <AlertIcon size={14} />
        ) : notice.level === 'warning' ? (
          <WarnIcon size={13} width={2} />
        ) : (
          <InfoIcon size={14} />
        )}
      </span>
      <div className="toast-body">
        <p
          className="toast-text"
          ref={text}
          title={clipped && !expanded ? notice.message : undefined}
        >
          {notice.message}
        </p>
        {notice.copy && (
          <div className="toast-copy">
            <code className="mono">{notice.copy}</code>
            <button
              type="button"
              className="launch-link"
              onClick={() =>
                void attempt(() => trivium.copyText(notice.copy!)).then(() =>
                  notify(t('Copied'), 'info'),
                )
              }
            >
              {t('Copy')}
            </button>
          </div>
        )}
      </div>
      {(clipped || expanded) && (
        <button
          type="button"
          className="mini-btn"
          aria-expanded={expanded}
          aria-label={t(expanded ? 'Show less' : 'Show full message')}
          title={t(expanded ? 'Show less' : 'Show full message')}
          onClick={() => {
            holdNotice(notice.id);
            setExpanded(!expanded);
          }}
        >
          <Chevron open={expanded} down size={12} />
        </button>
      )}
      <button
        type="button"
        className="mini-btn"
        aria-label={t('Dismiss')}
        title={t('Dismiss')}
        onClick={() => dismissNotice(notice.id)}
      >
        <CloseIcon size={12} />
      </button>
    </div>
  );
}

function Toasts() {
  const notices = useStore(s => s.notices);
  return (
    <div className="toasts" aria-live="polite">
      {notices.map(notice => (
        <Toast key={notice.id} notice={notice} />
      ))}
    </div>
  );
}

/** The session on screen, when it is in one of these apps and so has a tabbed panel. */
function panelSession(
  state: ReturnType<typeof getState>,
  apps: AppId[],
): string | undefined {
  const path = state.selected[state.app];
  const view = path ? state.views[path] : undefined;
  return view && apps.includes(view.app) ? path : undefined;
}

/** Goes to the session's New tab and its search box, opening it if it isn't the tab showing. */
function goToNewTab(path: string): void {
  const input = document.querySelector<HTMLInputElement>(
    `.newtab-go input[data-path="${CSS.escape(path)}"]`,
  );
  if (input) {
    input.focus();
    input.select();
  } else {
    openNewTab(path);
  }
}

/**
 * Ctrl+` goes to the session's terminal, on macOS too, where ⌘` cycles windows; it, opens its tab if it isn't the one
 * showing. From the terminal, it goes back to the message box.
 */
function toggleTerminal(path: string): void {
  const pane = document.activeElement?.closest('.terminal');
  if (pane) {
    document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus();
    return;
  }
  const state = getState();
  const showing =
    state.panelTab[path] === 'terminal' && !state.changesHidden[path];
  showPanelView(path, 'terminal');
  if (showing) {
    focusTerminal(path);
  }
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const state = getState();
      if (
        event.code === 'Backquote' &&
        event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        const path =
          state.page === 'main' && !state.overlay
            ? panelSession(state, ['code'])
            : undefined;
        if (!path) {
          return;
        }
        event.preventDefault();
        toggleTerminal(path);
        return;
      }
      if (!commandKey(event) || event.altKey) {
        return;
      }
      if (event.key === ',') {
        event.preventDefault();
        if (state.page === 'settings') {
          closeSettings();
        } else {
          openSettings();
        }
        return;
      }
      if (state.page !== 'main') {
        return;
      }
      if (event.code === 'Backslash' && event.shiftKey) {
        toggleSplit();
      } else if (/^[1-3]$/.test(event.key) && !state.overlay) {
        switchApp(APP_IDS[Number(event.key) - 1]);
      } else if (event.key === 'n') {
        openNewSession();
      } else if (event.key === 'k') {
        setState({overlay: state.overlay === 'search' ? null : 'search'});
      } else if (event.key === '\\') {
        setState({folded: !state.folded, peek: false});
      } else if (
        event.key.toLowerCase() === 't' &&
        event.shiftKey &&
        !state.overlay &&
        panelSession(state, ['code', 'write'])
      ) {
        reopenPanelTab(panelSession(state, ['code', 'write'])!);
      } else if (
        (event.key === 't' || event.key === 'p') &&
        !event.shiftKey &&
        !state.overlay &&
        panelSession(state, ['code'])
      ) {
        goToNewTab(panelSession(state, ['code'])!);
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Tells the user when a session they are not looking at needs an answer. */
function useDialogAlerts() {
  const dialogs = useStore(s => s.dialogs);
  useEffect(() => {
    const {selected, split, app, sessions, views} = getState();
    for (const dialog of dialogs) {
      // A session not on screen yet asks in StartingSessionDialog instead.
      if (
        dialog.sessionPath === selected[app] ||
        split[app]?.includes(dialog.sessionPath) ||
        !views[dialog.sessionPath]
      ) {
        continue;
      }
      const session = sessions.find(s => s.path === dialog.sessionPath);
      notify(
        session
          ? t('“{title}” is waiting for your answer', {title: session.title})
          : t('A session is waiting for your answer'),
        'warning',
      );
    }
  }, [dialogs.length]);
}

export function App() {
  // Read so that every component renders again, in the new language, when it changes.
  useStore(s => s.locale);
  const app = useStore(s => s.app);
  const folded = useStore(s => s.folded);
  const peek = useStore(s => s.peek);
  const overlay = useStore(s => s.overlay);
  const path = useStore(s => s.selected[s.app]);
  const view = useStore(s => (path ? s.views[path] : undefined));
  const hidden = useStore(s => (path ? s.changesHidden[path] : undefined));
  // A subagent's session opens where the panel would be, beside the thread; the panel comes back when it closes.
  const drawer = useStore(s => Boolean(view && s.subagentShown[view.path]));
  const open = view && !drawer ? panelOpen(app, view, hidden) : false;
  const panel = view && open ? panelFor(app, view) : undefined;
  const page = useStore(s => s.page);
  const section = useStore(s => s.settingsSection);
  useShortcuts();
  useEffect(() => installSelectAll(IS_MAC), []);
  useDialogAlerts();
  const sectionApp =
    section === 'code' || section === 'research' || section === 'write'
      ? section
      : undefined;
  const iconApp = page === 'settings' ? (sectionApp ?? 'code') : app;
  const sidebarWidth = useStore(s => s.sidebarWidth);
  const panelWidth = useStore(s => s.panelWidth);
  const splitWidth = useStore(s => s.splitWidth);
  const vars =
    page === 'settings'
      ? themeVars(sectionApp ?? sectionTheme(section))
      : themeVars(app);
  const conversationWidth = useStore(s => s.settings?.conversationWidth);
  const widths: Record<string, string> = {};
  if (conversationWidth !== undefined) {
    widths['--conversation-width'] = conversationWidth
      ? `${conversationWidth}px`
      : 'none';
  }
  // The thread's padding falls inside the width it shares with the message box, which insets its text from the box's
  // edges. At full width the two are as wide as the pane allows, so the thread needs twice the padding for the same inset.
  if (conversationWidth === 0) {
    widths['--thread-gutter'] = '48px';
  }
  if (sidebarWidth) {
    widths['--sidebar-width'] = `${sidebarWidth}px`;
  }
  if (panelWidth) {
    widths['--panel-width'] = `${panelWidth}px`;
  }
  if (splitWidth) {
    widths['--split-width'] = `${splitWidth}px`;
  }
  useEffect(() => {
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) {
      favicon.href = appIconFilename(iconApp);
    }
    void trivium.setWindowIcon(iconApp).catch(console.error);
  }, [iconApp]);
  useEffect(() => {
    document.body.style.background = vars['--chrome']!;
    if (document.documentElement.classList.contains('windows')) {
      void trivium.setWindowChrome(vars['--chrome']).catch(console.error);
    }
  }, [vars['--chrome']]);
  if (page === 'memory') {
    return (
      <div className="shell" style={themeVars(NEUTRAL)}>
        <WindowTitleBar app={iconApp} />
        <MemoryPage />
        <ConfirmDialog />
        <Toasts />
      </div>
    );
  }
  if (page === 'settings') {
    return (
      <div className="shell" style={vars}>
        <WindowTitleBar app={iconApp} />
        <SettingsPage />
        <ConfirmDialog />
        <Toasts />
      </div>
    );
  }
  return (
    <div
      className={`shell${folded ? ' folded' : ''}`}
      style={{...vars, ...widths}}
    >
      <WindowTitleBar app={iconApp} showAppSwitcher />
      {folded ? <Rail /> : <Sidebar />}
      <div className="workspace">
        <div className="card">
          {folded && peek && <PeekPanel />}
          {/* With no session to show, the card is where one starts. */}
          {overlay === 'new' || !view ? (
            <NewSessionPane key={app} closable={Boolean(view)} />
          ) : (
            <>
              <Panes view={view} />
              {/* The tabbed panel has its own empty states: the repository's changes in Code, a file to pick in Write. */}
              {open && app !== 'research' && <ChangesPanel view={view} />}
              {panel === 'note' && <NotePanel view={view} />}
              {open && !panel && app === 'research' && (
                <EmptyPanel view={view} kind="note" />
              )}
            </>
          )}
          <Toasts />
        </div>
      </div>
      {overlay === 'search' && <SearchOverlay />}
      {overlay === 'archived' && <ArchivedPanel />}
      <LaunchConfirm />
      <ConfirmDialog />
      <ImageLightbox />
      <TrustDialog />
      <StartingSessionDialog />
    </div>
  );
}
