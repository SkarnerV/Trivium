import {useEffect, useRef, useState} from 'react';
import type {TriviumApi} from '../../shared/protocol.ts';
import {CloseIcon, ReloadIcon, SparkleIcon, UndoIcon} from '../icons.tsx';
import {keyName} from '../platform.ts';
import {attempt, trivium} from '../store.ts';
import {t} from '../i18n.tsx';

export interface PromptRewrite {
  /**
   * The helper model is writing. The box is read-only and sends nothing meanwhile, so the rewrite costs the user
   * nothing they typed and no message goes out without it.
   */
  busy: boolean;
  /** What the box held before the rewrite it shows now. Unset once the user edits the rewrite. */
  original?: string;
  rewrite: () => void;
  revert: () => void;
  /** Rewrites the original again. */
  regenerate: () => void;
  /** Stops the rewrite being written, and its model request, leaving the box as it was. */
  cancel: () => void;
}

/** Stops a rewrite in the host; one that already finished has nothing to stop. */
function stopRewrite(id: string): void {
  trivium.cancelRewrite(id).catch(() => {});
}

/** Rewrites the message box's text with the helper model, keeping what it held to go back to. */
export function usePromptRewrite(
  text: string,
  setText: (text: string) => void,
  to: Parameters<TriviumApi['rewritePrompt']>[1],
): PromptRewrite {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{original: string; result: string}>();
  const current = useRef(text);
  // The request being waited for. Cancelling clears it, so its answer, when it comes, is dropped.
  const request = useRef<string | undefined>(undefined);
  useEffect(() => {
    current.current = text;
  }, [text]);
  // A box that goes away, such as on switching sessions, waits for nothing.
  useEffect(
    () => () => {
      if (request.current) {
        stopRewrite(request.current);
      }
    },
    [],
  );
  const run = async (source: string) => {
    if (busy || !source.trim()) {
      return;
    }
    const id = crypto.randomUUID();
    request.current = id;
    const asked = current.current;
    setBusy(true);
    const result = await attempt(() => trivium.rewritePrompt(source, to, id));
    if (request.current !== id) {
      return;
    }
    request.current = undefined;
    setBusy(false);
    // Text changed meanwhile stays: the rewrite would cost the user it.
    if (result === undefined || current.current !== asked) {
      return;
    }
    setLast({original: source, result});
    setText(result);
  };
  const shown = last?.result === text ? last : undefined;
  return {
    busy,
    original: shown?.original,
    rewrite: () => void run(text),
    revert: () => {
      if (!shown) {
        return;
      }
      setText(shown.original);
      setLast(undefined);
    },
    regenerate: () => {
      if (shown) {
        void run(shown.original);
      }
    },
    cancel: () => {
      const id = request.current;
      if (!id) {
        return;
      }
      request.current = undefined;
      setBusy(false);
      stopRewrite(id);
    },
  };
}

const button =
  'flex size-7 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-tab hover:text-ink disabled:opacity-50';

/** Rewrite; while rewriting, cancel; once rewritten, go back to the original or rewrite it again. */
export function RewriteButtons({
  rewrite,
  empty,
}: {
  rewrite: PromptRewrite;
  empty: boolean;
}) {
  if (rewrite.busy) {
    const cancel = t('Cancel rewrite ({key})', {key: keyName('esc')});
    return (
      <span className="flex shrink-0 items-center gap-0.5">
        <span
          role="status"
          className="mr-1 flex items-center gap-1.5 text-sm text-muted"
        >
          <span className="flex">
            <SparkleIcon />
          </span>
          <span className="@max-md:hidden">{t('Rewriting…')}</span>
        </span>
        <button
          type="button"
          className={button}
          aria-label={cancel}
          title={cancel}
          onClick={rewrite.cancel}
        >
          <CloseIcon size={13} />
        </button>
      </span>
    );
  }
  if (rewrite.original !== undefined) {
    return (
      <span className="flex shrink-0 items-center gap-0.5">
        <span className="mr-1 text-sm text-muted @max-md:hidden">
          {t('Rewritten')}
        </span>
        <button
          type="button"
          className={button}
          aria-label={t('Undo rewrite')}
          title={t('Undo rewrite')}
          onClick={rewrite.revert}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className={button}
          aria-label={t('Rewrite again')}
          title={t('Rewrite again')}
          onClick={rewrite.regenerate}
        >
          <ReloadIcon size={14} />
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={button}
      disabled={empty}
      aria-label={t('Rewrite prompt')}
      title={t('Rewrite prompt')}
      onClick={rewrite.rewrite}
    >
      <SparkleIcon />
    </button>
  );
}
