import {useEffect, useId, useRef} from 'react';
import type {SessionSummary} from '../../shared/protocol.ts';
import {t} from '../i18n.tsx';
import {renameSession} from '../store.ts';

/**
 * A session's name, to change where it stands in the sidebar. Enter saves it, and so does going elsewhere; Escape, or
 * leaving nothing, keeps the old one.
 */
export function SessionName({
  session,
  indented,
  onDone,
}: {
  session: SessionSummary;
  /** The names around it are indented under their project's. */
  indented: boolean;
  /** With `keyboard`, the user is still at the sidebar. */
  onDone: (keyboard: boolean) => void;
}) {
  const hint = useId();
  const input = useRef<HTMLInputElement>(null);
  // Enter and Escape take the field away, which counts as leaving it too.
  const done = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const indent = indented ? 'pl-8.25' : 'pl-2.5';
  const finish = (name: string, keyboard: boolean) => {
    if (done.current) {
      return;
    }
    done.current = true;
    const next = name.trim();
    if (next && next !== session.title) {
      void renameSession(session, next);
    }
    onDone(keyboard);
  };
  return (
    <div className="flex flex-col gap-1 pb-1">
      <input
        ref={input}
        className={`min-h-8 w-full rounded-lg border-0 bg-surface pr-2.5 text-base text-ink ring-2 ring-accent outline-none ring-inset ${indent}`}
        defaultValue={session.title}
        spellCheck={false}
        aria-label={t('Session name')}
        aria-describedby={hint}
        onBlur={event => finish(event.target.value, false)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) {
            return;
          }
          if (event.key === 'Enter') {
            finish(event.currentTarget.value, true);
          } else if (event.key === 'Escape') {
            finish('', true);
          } else if (event.key !== 'F2') {
            return;
          }
          // Held down or pressed again, F2 would go on to the session on screen.
          event.preventDefault();
        }}
      />
      <span id={hint} className={`text-sm text-muted ${indent}`}>
        {t('Enter saves, Esc keeps the old name')}
      </span>
    </div>
  );
}
