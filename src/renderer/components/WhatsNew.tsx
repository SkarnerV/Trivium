import {useEffect, useRef, useState} from 'react';
import type {ReleaseNotes} from '../../shared/protocol.ts';
import {CloseIcon} from '../icons.tsx';
import {t} from '../i18n.tsx';
import {
  getState,
  notify,
  openSettings,
  trivium,
  updateSettings,
} from '../store.ts';
import {inline} from './Markdown.tsx';

/**
 * What changed since the version the user last saw, shown once after an update. A new copy has seen its own
 * version already, so it shows nothing until the next one.
 */
export function WhatsNew() {
  const [releases, setReleases] = useState<ReleaseNotes[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void trivium.whatsNew().then(setReleases, console.error);
  }, []);
  const shown = releases.length > 0;
  useEffect(() => {
    if (shown && !dialog.current?.open) {
      dialog.current?.showModal();
      done.current?.focus();
    }
  }, [shown]);
  const [newest] = releases;
  if (!newest) {
    return null;
  }

  const dismiss = () => {
    setReleases([]);
    void trivium.dismissWhatsNew().catch(console.error);
  };

  /** Stops showing this after updates, and says where to turn it back on. */
  const turnOff = async () => {
    dismiss();
    await updateSettings({showWhatsNew: false});
    if (getState().settings?.showWhatsNew === false) {
      notify(t('Turn this back on in Settings → About.'), 'info', {
        action: {
          label: t('Open Settings'),
          run: () => openSettings('about'),
        },
      });
    }
  };

  return (
    // A modal <dialog> sits above the page, keeps focus inside and closes on Escape.
    <dialog
      ref={dialog}
      className="m-auto max-h-5/6 w-190 flex-col rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-scrim/30 open:flex"
      aria-labelledby="whats-new-title"
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}
    >
      <div className="flex items-center gap-2.5 px-7 pt-6 pb-4">
        <h2 id="whats-new-title" className="m-0 flex-1 text-lg font-semibold">
          {t("What's new in Trivium {version}", {version: newest.version})}
        </h2>
        <button
          type="button"
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-ink-3 hover:bg-tab hover:text-ink"
          aria-label={t('Close')}
          onClick={dismiss}
        >
          <CloseIcon size={15} width={2} />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-8 overflow-y-auto px-7 pb-6">
        {releases.map(release => (
          <section key={release.version} className="flex flex-col gap-5">
            {releases.length > 1 && (
              <h3 className="m-0 flex items-baseline gap-2.5 text-md font-semibold">
                <span className="font-mono">{release.version}</span>
                <span className="text-sm font-normal text-ink-3">
                  {release.date}
                </span>
              </h3>
            )}
            {release.groups.map(group => (
              <div key={group.heading} className="flex items-baseline gap-4">
                <h4 className="m-0 w-20 flex-none text-sm font-semibold text-ink-3">
                  {group.heading}
                </h4>
                <ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-3 p-0 text-base/relaxed">
                  {group.items.map((item, index) => (
                    <li key={item}>
                      {inline(item, `${release.version}-${index}`)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
      <div className="flex items-center justify-end gap-4 border-t border-line px-7 py-4">
        <button
          type="button"
          className="min-h-7.5 cursor-pointer border-0 bg-transparent p-0 text-sm text-ink-3 hover:text-ink hover:underline"
          onClick={() => void turnOff()}
        >
          {t("Don't show after updates")}
        </button>
        <button
          type="button"
          ref={done}
          className="inline-flex min-h-7.5 cursor-pointer items-center rounded-lg border border-transparent bg-accent px-3 text-sm font-medium text-(--on-accent)"
          onClick={dismiss}
        >
          {t('Got it')}
        </button>
      </div>
    </dialog>
  );
}
