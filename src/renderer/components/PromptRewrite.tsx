import {useEffect, useRef, useState} from 'react';
import type {TriviumApi} from '../../shared/protocol.ts';
import {ReloadIcon, SparkleIcon, UndoIcon} from '../icons.tsx';
import {attempt, trivium} from '../store.ts';
import {t} from '../i18n.tsx';

export interface PromptRewrite {
  /** The helper model is writing. The box is read-only meanwhile, so the rewrite costs the user nothing they typed. */
  busy: boolean;
  /** What the box held before the rewrite it shows now. Unset once the user edits the rewrite. */
  original?: string;
  rewrite: () => void;
  revert: () => void;
  /** Rewrites the original again. */
  regenerate: () => void;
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
  useEffect(() => {
    current.current = text;
  }, [text]);
  const run = async (source: string) => {
    if (busy || !source.trim()) {
      return;
    }
    const asked = current.current;
    setBusy(true);
    const result = await attempt(() => trivium.rewritePrompt(source, to));
    setBusy(false);
    // Text changed meanwhile, such as a suggestion taken, stays: the rewrite would cost the user it.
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
  };
}

const button =
  'flex size-7 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent text-muted hover:bg-tab hover:text-ink disabled:opacity-50';
const pulse = 'flex motion-safe:animate-pulse';

/** Rewrite, or once rewritten, go back to the original or rewrite it again. */
export function RewriteButtons({
  rewrite,
  empty,
}: {
  rewrite: PromptRewrite;
  empty: boolean;
}) {
  if (rewrite.original !== undefined) {
    return (
      <span className="flex shrink-0 items-center gap-0.5">
        <span className="mr-1 text-sm text-muted @max-md:hidden">
          {t('Rewritten')}
        </span>
        <button
          type="button"
          className={button}
          disabled={rewrite.busy}
          aria-label={t('Undo rewrite')}
          title={t('Undo rewrite')}
          onClick={rewrite.revert}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className={button}
          disabled={rewrite.busy}
          aria-label={t('Rewrite again')}
          title={t('Rewrite again')}
          onClick={rewrite.regenerate}
        >
          <span className={rewrite.busy ? pulse : 'flex'}>
            <ReloadIcon size={14} />
          </span>
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={button}
      disabled={empty || rewrite.busy}
      aria-label={t(rewrite.busy ? 'Rewriting…' : 'Rewrite prompt')}
      title={t(rewrite.busy ? 'Rewriting…' : 'Rewrite prompt')}
      onClick={rewrite.rewrite}
    >
      <span className={rewrite.busy ? pulse : 'flex'}>
        <SparkleIcon />
      </span>
    </button>
  );
}
