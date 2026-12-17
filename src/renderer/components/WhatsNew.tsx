import {useEffect, useRef, useState} from 'react';
import type {ReleaseNotes} from '../../shared/protocol.ts';
import {CloseIcon} from '../icons.tsx';
import {t} from '../i18n.tsx';
import {trivium} from '../store.ts';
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

  return (
    // A modal <dialog> sits above the page, keeps focus inside and closes on Escape.
    <dialog
      ref={dialog}
      className="m-auto w-130 flex-col rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-scrim/30 open:flex"
      aria-labelledby="whats-new-title"
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}
    >
      <div className="flex items-center gap-2.5 px-5.5 pt-5.5 pb-3">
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
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-5.5 pb-2">
        {releases.map(release => (
          <section key={release.version} className="flex flex-col gap-3">
            {releases.length > 1 && (
              <h3 className="m-0 flex items-baseline gap-2.5 text-md font-semibold">
                <span className="font-mono">{release.version}</span>
                <span className="text-sm font-normal text-ink-3">
                  {release.date}
                </span>
              </h3>
            )}
            {release.groups.map(group => (
              <div key={group.heading} className="flex flex-col gap-1.5">
                <h4 className="m-0 text-sm font-semibold text-ink-3">
                  {group.heading}
                </h4>
                <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-base/relaxed">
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
      <div className="flex justify-end px-5.5 pt-3 pb-5.5">
        <button
          type="button"
          ref={done}
          className="inline-flex min-h-7.5 cursor-pointer items-center rounded-lg border border-transparent bg-accent px-3 text-sm font-medium text-surface"
          onClick={dismiss}
        >
          {t('Got it')}
        </button>
      </div>
    </dialog>
  );
}
