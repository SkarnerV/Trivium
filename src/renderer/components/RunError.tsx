import {useState} from 'react';
import type {Run, SessionView} from '../../shared/protocol.ts';
import {AlertIcon, ExternalIcon, ReloadIcon} from '../icons.tsx';
import {t} from '../i18n.tsx';
import {changeModel, editMessage} from '../store.ts';
import {Dropdown} from './Dropdown.tsx';
import {levelFor, modelOptions, useSessionModels} from './ModelSelect.tsx';

/** Sends a failed run's message again as it was, with its files and images, on the same model or another. */
function Retry({
  run,
  view,
  index,
}: {
  run: Run;
  view: SessionView;
  index: number;
}) {
  const models = useSessionModels(view.agent);
  const [sending, setSending] = useState(false);
  const others = models.filter(model => model.key !== view.model);
  const retry = async (key?: string) => {
    if (sending) {
      return;
    }
    setSending(true);
    const model = others.find(other => other.key === key);
    if (
      !model ||
      (await changeModel(
        view.path,
        model.key,
        levelFor(model, view.thinkingLevel),
      ))
    ) {
      await editMessage(view.path, index, run.prompt.trim());
    }
    setSending(false);
  };
  return (
    <>
      <button
        type="button"
        className="flex min-h-8 items-center gap-2 rounded-lg border-0 bg-accent px-3.5 font-medium text-(--on-accent)"
        disabled={sending}
        onClick={() => void retry()}
      >
        <ReloadIcon size={14} />
        {t('Retry')}
      </button>
      {others.length > 0 && (
        <Dropdown
          label={t('Model')}
          value=""
          options={modelOptions(others, undefined)}
          variant="ghost"
          placeholder={t('Retry with another model')}
          onChange={key => void retry(key)}
        />
      )}
    </>
  );
}

/**
 * Why a run failed. A usage limit is said plainly, with the provider's own message a click away. The last run can be
 * tried again; an earlier one can't, since that would take the runs after it out of the conversation.
 */
export function RunError({
  run,
  view,
  index,
}: {
  run: Run;
  /** Absent in a subagent's session, which is read-only. */
  view?: SessionView;
  index: number;
}) {
  const [detail, setDetail] = useState(false);
  const {limit} = run;
  // A run that a subagent's result started has no message to send again.
  const retryable =
    view !== undefined &&
    !view.running &&
    !view.compacting &&
    index === view.runs.length - 1 &&
    Boolean(run.prompt.trim() || run.attachments?.length);
  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-3.5">
      <div className="flex items-start gap-2 text-md text-del">
        <span className="flex-none pt-1">
          <AlertIcon size={15} />
        </span>
        <p className="m-0 min-w-0 wrap-anywhere whitespace-pre-wrap">
          {limit?.message ?? run.error}
        </p>
      </div>
      {(retryable || limit) && (
        <div className="flex flex-wrap items-center gap-2">
          {retryable && <Retry run={run} view={view} index={index} />}
          {limit?.link && (
            <a
              className="flex min-h-8 items-center gap-1 px-2.5 text-accent-text no-underline hover:underline"
              href={limit.link.url}
              target="_blank"
              rel="noreferrer"
            >
              {limit.link.label}
              <ExternalIcon size={12} />
            </a>
          )}
          {limit && (
            <button
              type="button"
              className="min-h-8 rounded-lg border-0 bg-transparent px-2.5 text-ink-3 hover:bg-tray"
              aria-expanded={detail}
              onClick={() => setDetail(!detail)}
            >
              {t("Provider's message")}
            </button>
          )}
        </div>
      )}
      {limit && detail && (
        <p className="m-0 font-mono text-sm wrap-anywhere whitespace-pre-wrap text-ink-3">
          {limit.detail}
        </p>
      )}
      {retryable && (
        <p className="m-0 text-sm text-ink-3">
          {/* Only pi can take a conversation back to an earlier message. */}
          {view.agent
            ? t(
                'Retrying sends your message again at the end. Files stay as they are.',
              )
            : t(
                'Retrying starts over from your message. Files stay as they are.',
              )}
        </p>
      )}
    </div>
  );
}
