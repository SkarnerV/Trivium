import {type ReactNode, useEffect, useRef} from 'react';
import type {SessionSummary} from '../../shared/protocol.ts';
import {baseName, duration} from '../format.ts';
import {activeSessions} from '../grouping.ts';
import {useMenu, useNow} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {openSession, useStore} from '../store.ts';

function SessionButton({
  session,
  onOpen,
  children,
}: {
  session: SessionSummary;
  onOpen: () => void;
  /** What it is up to. */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="flex min-h-11 w-full items-center gap-3 rounded-lg border-0 bg-transparent px-3 py-1 text-left hover:bg-tray focus-visible:bg-tray"
      title={session.title}
      onClick={() => {
        onOpen();
        void openSession(session.path);
      }}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-ink">{session.title}</span>
        <span className="truncate text-sm text-ink-3">
          {session.chat ? t('Chats') : baseName(session.cwd)}
        </span>
      </span>
      {children}
    </button>
  );
}

/** How long a session's run has been going, or that it is, when the window hasn't loaded the session. */
function RunningTime({session}: {session: SessionSummary}) {
  const now = useNow(1000);
  const startedAt = useStore(
    s => s.views[session.path]?.runs.at(-1)?.startedAt,
  );
  return (
    <span className="flex-none text-sm text-accent-text tabular-nums">
      {startedAt === undefined ? t('Running') : duration(now - startedAt)}
    </span>
  );
}

function StatusMenu({
  waiting,
  running,
}: {
  waiting: SessionSummary[];
  running: SessionSummary[];
}) {
  const {open, setOpen, root} = useMenu();
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        opener.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  const counts = [
    {
      n: waiting.length,
      dot: 'bg-warn',
      label: t(
        waiting.length === 1 ? '1 session needs you' : '{n} sessions need you',
        {n: waiting.length},
      ),
    },
    {
      n: running.length,
      dot: 'bg-accent',
      label: t(
        running.length === 1 ? '1 session running' : '{n} sessions running',
        {n: running.length},
      ),
    },
  ].filter(count => count.n > 0);
  return (
    <div ref={root} className="relative flex flex-col items-center gap-1">
      <span className="my-1.5 h-px w-5 bg-border" aria-hidden="true" />
      {counts.map(({n, dot, label}) => (
        <button
          key={dot}
          type="button"
          className="flex h-8 w-11 items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent text-sm font-medium text-secondary tabular-nums hover:bg-tab aria-expanded:bg-tab"
          aria-label={label}
          aria-expanded={open}
          title={label}
          onClick={event => {
            opener.current = event.currentTarget;
            setOpen(!open);
          }}
        >
          <span className={`size-1.5 rounded-full ${dot}`} />
          {n}
        </button>
      ))}
      {open && (
        <div
          role="region"
          aria-label={t('Active sessions')}
          className="absolute top-0 left-full z-dropdown ml-2 max-h-96 w-75 overflow-y-auto rounded-xl border border-solid border-edge bg-surface p-1.5"
        >
          {waiting.map(session => (
            <SessionButton key={session.path} session={session} onOpen={close}>
              <span className="flex-none text-sm text-warn">
                {t('Needs you')}
              </span>
            </SessionButton>
          ))}
          {waiting.length > 0 && running.length > 0 && (
            <div className="mx-3 my-1 h-px bg-line" />
          )}
          {running.map(session => (
            <SessionButton key={session.path} session={session} onOpen={close}>
              <RunningTime session={session} />
            </SessionButton>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * While the sidebar is folded, how many sessions need an answer and how many are running, with a list of them to open.
 * Nothing shows while there are none.
 */
export function RailStatus() {
  const app = useStore(s => s.app);
  const sessions = useStore(s => s.sessions);
  const dialogs = useStore(s => s.dialogs);
  const {waiting, running} = activeSessions(sessions, dialogs, app);
  // Mounted anew each time, so a list left open doesn't come back with the next session to run.
  return waiting.length || running.length ? (
    <StatusMenu waiting={waiting} running={running} />
  ) : null;
}
