import type {RefObject} from 'react';
import {t} from '../i18n.tsx';
import {Chevron, CloseIcon} from '../icons.tsx';

export const FIND_BUTTON =
  'grid size-7 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted hover:bg-tab disabled:cursor-default disabled:opacity-45';

/**
 * What to look for, which match is showing, and buttons to go through them. Enter goes to the next match, Shift+Enter
 * to the one before, and Escape closes the bar.
 */
export function FindBar({
  input,
  className,
  label,
  query,
  searched,
  at,
  total,
  onQuery,
  onStep,
  onClose,
}: {
  input: RefObject<HTMLInputElement | null>;
  className: string;
  label: string;
  query: string;
  /** Whether anything has been looked for, so that there is a count to show. */
  searched: boolean;
  /** The match showing, counted from 0. */
  at: number;
  total: number;
  onQuery: (query: string) => void;
  onStep: (by: number) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="search"
      className={`flex min-h-7.5 items-center gap-1 rounded-lg px-2.5 focus-within:bg-surface focus-within:ring-1 focus-within:ring-edge ${className}`}
    >
      <input
        ref={input}
        className="min-w-0 flex-1 border-0 bg-transparent p-0 font-sans text-sm text-ink outline-none placeholder:text-ink-4"
        value={query}
        spellCheck={false}
        aria-label={label}
        placeholder={label}
        onChange={event => onQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onStep(event.shiftKey ? -1 : 1);
          } else if (event.key === 'Escape') {
            // Closes the bar, not what it is in.
            event.preventDefault();
            onClose();
          }
        }}
      />
      {searched && (
        <span
          className="flex-none text-xs text-ink-3 tabular-nums"
          aria-live="polite"
        >
          {total ? t('{n} of {total}', {n: at + 1, total}) : t('No matches')}
        </span>
      )}
      <button
        type="button"
        className={FIND_BUTTON}
        aria-label={t('Previous match')}
        title={t('Previous match')}
        disabled={!total}
        onClick={() => onStep(-1)}
      >
        <Chevron open down size={12} />
      </button>
      <button
        type="button"
        className={FIND_BUTTON}
        aria-label={t('Next match')}
        title={t('Next match')}
        disabled={!total}
        onClick={() => onStep(1)}
      >
        <Chevron open size={12} />
      </button>
      <button
        type="button"
        className={FIND_BUTTON}
        aria-label={t('Close find')}
        title={t('Close find')}
        onClick={onClose}
      >
        <CloseIcon size={11} />
      </button>
    </div>
  );
}
