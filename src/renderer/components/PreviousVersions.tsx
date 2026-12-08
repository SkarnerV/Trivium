import {useState} from 'react';
import type {ReleaseInfo} from '../../shared/protocol.ts';
import {headlines} from '../../shared/release-notes.ts';
import {getLocale, t} from '../i18n.tsx';
import {errorText, switchToRelease, trivium, useStore} from '../store.ts';
import type {GroupFrame} from './CredentialsGroup.tsx';

const BUTTON =
  'inline-flex min-h-7.5 flex-none cursor-pointer items-center rounded-lg border border-transparent bg-soft px-3 text-sm font-medium whitespace-nowrap text-ink no-underline hover:bg-tab disabled:cursor-default disabled:opacity-45';
const PRIMARY =
  'inline-flex min-h-7.5 flex-none cursor-pointer items-center rounded-lg border border-transparent bg-accent px-3 text-sm font-medium whitespace-nowrap text-surface';
const QUIET =
  'inline-flex min-h-7.5 flex-none cursor-pointer items-center rounded-lg border border-transparent bg-transparent px-3 text-sm font-medium whitespace-nowrap text-ink hover:bg-tab';

type List =
  | {state: 'hidden'}
  | {state: 'loading'}
  | {state: 'shown'; releases: ReleaseInfo[]}
  | {state: 'error'; message: string};

function published(date: string): string {
  const time = Date.parse(date);
  return Number.isNaN(time)
    ? ''
    : new Date(time).toLocaleDateString(getLocale(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
}

/**
 * About's list of the releases before this one. It stays closed until the user opens it, which is the only time
 * Trivium asks GitHub for them.
 */
export function PreviousVersions({Frame}: {Frame: GroupFrame}) {
  const update = useStore(s => s.update);
  const [list, setList] = useState<List>({state: 'hidden'});
  const [asking, setAsking] = useState<string>();
  const busy = update.state === 'downloading' || update.state === 'installing';

  const open = async () => {
    setList({state: 'loading'});
    try {
      setList({state: 'shown', releases: await trivium.previousReleases()});
    } catch (error) {
      setList({state: 'error', message: errorText(error)});
    }
  };

  const releases = list.state === 'shown' ? list.releases : [];
  const reasons = new Set(releases.map(release => release.reason));
  // Running from source, or as the portable EXE: every release has the same reason, said once.
  const shared =
    releases.length > 0 && reasons.size === 1 ? releases[0]?.reason : undefined;

  let hint: string;
  let toggle = (
    <button
      type="button"
      className={BUTTON}
      aria-expanded={false}
      onClick={() => void open()}
    >
      {t('Show')}
    </button>
  );
  switch (list.state) {
    case 'hidden':
      hint = t('Go back to one of the five releases before this one.');
      break;
    case 'loading':
      hint = t('Asking GitHub for the releases before this one…');
      toggle = (
        <button type="button" className={BUTTON} disabled>
          {t('Loading…')}
        </button>
      );
      break;
    case 'shown':
      hint =
        shared ??
        (releases.length > 0
          ? t('Your settings, sessions and projects stay as they are.')
          : t('There are no earlier releases to go back to.'));
      toggle = (
        <button
          type="button"
          className={BUTTON}
          aria-expanded
          onClick={() => {
            setAsking(undefined);
            setList({state: 'hidden'});
          }}
        >
          {t('Hide')}
        </button>
      );
      break;
    case 'error':
      hint = list.message;
      toggle = (
        <button type="button" className={BUTTON} onClick={() => void open()}>
          {t('Try again')}
        </button>
      );
      break;
  }

  return (
    <Frame
      title={t('Previous versions')}
      description={undefined}
      footer={
        releases.length > 0 &&
        !shared &&
        t(
          'Automatic checks still offer newer versions. Turn off Check automatically to stay on an older one.',
        )
      }
    >
      <div className="flex min-h-14 items-center gap-4 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.75">
          <span className="font-medium text-ink">
            {t('Switch to an earlier release')}
          </span>
          <span
            className={
              list.state === 'error'
                ? 'text-sm text-warn'
                : 'text-sm text-ink-3'
            }
          >
            {hint}
          </span>
        </div>
        {toggle}
      </div>
      {releases.map(release => {
        const summary = headlines(release.notes);
        const detail = shared ? summary : (release.reason ?? summary);
        const confirming = asking === release.version;
        return (
          <div
            key={release.version}
            className="flex flex-col gap-2.5 border-t border-line px-4 py-3"
          >
            <div className="flex items-center gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-0.75">
                <span className="flex items-baseline gap-2.5">
                  <span className="font-mono font-medium text-ink">
                    {release.version}
                  </span>
                  <span className="text-sm text-ink-3">
                    {published(release.publishedAt)}
                  </span>
                </span>
                {detail && (
                  <span className="truncate text-sm text-ink-3">{detail}</span>
                )}
              </div>
              <a
                className={BUTTON}
                href={release.url}
                target="_blank"
                rel="noreferrer"
              >
                {t(shared ? 'Download' : 'Release notes')}
              </a>
              {release.installable && (
                <button
                  type="button"
                  className={BUTTON}
                  disabled={busy}
                  aria-expanded={confirming}
                  onClick={() => setAsking(release.version)}
                >
                  {t('Switch')}
                </button>
              )}
            </div>
            {confirming && (
              <div className="flex items-center gap-3 rounded-lg bg-warn-bg px-3 py-2.5">
                <p className="m-0 flex-1 text-sm text-ink">
                  {t(
                    'Trivium downloads {version}, quits and opens it. Settings added after {version} are kept but unused until you update again.',
                    {version: release.version},
                  )}
                </p>
                <button
                  type="button"
                  className={QUIET}
                  onClick={() => setAsking(undefined)}
                >
                  {t('Cancel')}
                </button>
                <button
                  type="button"
                  className={PRIMARY}
                  disabled={busy}
                  onClick={() => {
                    setAsking(undefined);
                    void switchToRelease(release);
                  }}
                >
                  {t('Switch and restart')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </Frame>
  );
}
