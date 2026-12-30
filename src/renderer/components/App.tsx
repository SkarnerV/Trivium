import {useEffect, useLayoutEffect, useRef, useState} from 'react';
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
  openSession,
  dismissNotice,
  getState,
  holdNotice,
  isCodeSection,
  notify,
  openSettings,
  reopenPanelTab,
  setState,
  type ShownNotice,
  showPanelView,
  toggleSplit,
  trivium,
  useStore,
} from '../store.ts';
import {sectionTheme, themeVars} from '../theme.ts';
import {styleVars} from '../ui/style-vars.ts';
import {panelOpen} from '../panels.ts';
import {commandKey, IS_MAC, IS_WINDOWS} from '../platform.ts';
import {asksInThread} from '../grouping.ts';
import {installModalFocus} from '../modal-focus.ts';
import {installSelectAll} from '../select-area.ts';
import {t} from '../i18n.tsx';
import {ChangesPanel} from './ChangesPanel.tsx';
import {focusTerminal} from './TerminalPanel.tsx';
import {ImageLightbox} from './ImageTile.tsx';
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
import {PeekPanel, Rail, Sidebar, SidebarToggle} from './Sidebar.tsx';
import {WhatsNew} from './WhatsNew.tsx';

function WindowTitleBar() {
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
        <TriviumIcon size={18} />
      </span>
      <span>Trivium</span>
      <SidebarToggle />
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
function Toast({notice}: {notice: ShownNotice}) {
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
              className="min-h-7 rounded-lg border-0 bg-transparent px-2 font-medium text-accent-text hover:bg-soft"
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
      {notice.action && (
        <button
          type="button"
          className="min-h-7 flex-none rounded-md border-0 bg-transparent px-2 font-medium text-accent-text hover:bg-soft"
          onClick={() => {
            dismissNotice(notice.id);
            notice.action?.run();
          }}
        >
          {notice.action.label}
        </button>
      )}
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

/** The session on screen, which has a tabbed panel once it is loaded. */
function panelSession(state: ReturnType<typeof getState>): string | undefined {
  const path = state.selected[state.app];
  return path && state.views[path] ? path : undefined;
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
            ? panelSession(state)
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
      const panel = panelSession(state);
      if (event.code === 'Backslash' && event.shiftKey) {
        toggleSplit();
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
        panel
      ) {
        reopenPanelTab(panel);
      } else if (
        (event.key === 't' || event.key === 'p') &&
        !event.shiftKey &&
        !state.overlay &&
        panel
      ) {
        goToNewTab(panel);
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
      // A session that is still starting asks in StartingSessionDialog instead.
      if (
        dialog.sessionPath === selected[app] ||
        split[app]?.includes(dialog.sessionPath) ||
        !asksInThread(dialog.sessionPath, sessions, views)
      ) {
        continue;
      }
      const session = sessions.find(s => s.path === dialog.sessionPath);
      notify(
        session
          ? t('“{title}” is waiting for your answer', {title: session.title})
          : t('A session is waiting for your answer'),
        'warning',
        {
          action: {
            label: t('Open session'),
            run: () => {
              setState({page: 'main'});
              void openSession(dialog.sessionPath);
            },
          },
        },
      );
    }
  }, [dialogs.length]);
}

export function App() {
  // Read so that every component renders again when the language, or its word for a session, changes.
  useStore(s => s.locale);
  useStore(s => s.settings?.threadInbox);
  const app = useStore(s => s.app);
  const folded = useStore(s => s.folded);
  const peek = useStore(s => s.peek);
  const overlay = useStore(s => s.overlay);
  const path = useStore(s => s.selected[s.app]);
  const view = useStore(s => (path ? s.views[path] : undefined));
  const hidden = useStore(s => (path ? s.changesHidden[path] : undefined));
  // A subagent's session opens where the panel would be, beside the thread; the panel comes back when it closes.
  const drawer = useStore(s => Boolean(view && s.subagentShown[view.path]));
  const open = view && !drawer ? panelOpen(view, hidden) : false;
  const page = useStore(s => s.page);
  const section = useStore(s => s.settingsSection);
  const colors = useStore(s => s.palette);
  useShortcuts();
  useEffect(() => installSelectAll(IS_MAC), []);
  useEffect(installModalFocus, []);
  useDialogAlerts();
  const sidebarWidth = useStore(s => s.sidebarWidth);
  const panelWidth = useStore(s => s.panelWidth);
  const splitWidth = useStore(s => s.splitWidth);
  // Theme shows what it edits, so it is in Code's colors like the conversation.
  const inCode =
    page !== 'settings' || section === 'theme' || isCodeSection(section);
  const vars = themeVars(
    inCode
      ? colors.themes[app]
      : // Limits and Usage are two sides of one subject, so they share a color.
        sectionTheme(section === 'limits' ? 'usage' : section, colors),
  );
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
    document.body.style.background = vars['--chrome']!;
    if (document.documentElement.classList.contains('windows')) {
      void trivium.setWindowChrome(vars['--chrome']).catch(console.error);
    }
  }, [vars['--chrome']]);
  if (page === 'memory') {
    return (
      <div className="shell" style={styleVars(themeVars(colors.neutral))}>
        <WindowTitleBar />
        <MemoryPage />
        <ConfirmDialog />
        <Toasts />
      </div>
    );
  }
  if (page === 'settings') {
    return (
      <div className="shell" style={vars}>
        <WindowTitleBar />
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
      <WindowTitleBar />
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
              {open && <ChangesPanel view={view} />}
            </>
          )}
          <Toasts />
        </div>
      </div>
      {overlay === 'search' && <SearchOverlay />}
      {overlay === 'archived' && <ArchivedPanel />}
      <ConfirmDialog />
      <ImageLightbox />
      <TrustDialog />
      <StartingSessionDialog />
      <WhatsNew />
    </div>
  );
}
