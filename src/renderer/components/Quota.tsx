import {useEffect, useRef} from 'react';
import type {ProviderQuota, QuotaLimit} from '../../shared/protocol.ts';
import {useMenu, useNow} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {ReloadIcon} from '../icons.tsx';
import {
  amountOf,
  checkedText,
  fullestFirst,
  quotaTitle,
  type QuotaTone,
  resetTime,
  timeLeft,
  toneOf,
} from '../quota.ts';
import {
  attempt,
  modelInUse,
  openSettings,
  quotaInUse,
  refreshQuota,
  trivium,
  useStore,
} from '../store.ts';
import {styleVars} from '../ui/style-vars.ts';
import {ProviderTile} from './PageParts.tsx';

/** How often the figures are read again while nothing else asks for them. */
const REFRESH_MS = 5 * 60_000;

const STROKES: Record<QuotaTone, string> = {
  calm: 'stroke-accent',
  near: 'stroke-warn',
  out: 'stroke-del',
  old: 'stroke-ink-4',
};
const FILLS: Record<QuotaTone, string> = {
  calm: 'bg-accent',
  near: 'bg-warn',
  out: 'bg-del',
  old: 'bg-ink-4',
};
const INKS: Record<QuotaTone, string> = {
  calm: 'text-ink',
  near: 'text-warn',
  out: 'text-del',
  old: 'text-ink-3',
};

/** The text of a limit's amount, in the color of how full it is. */
export const limitInk = (limit: QuotaLimit, isOld: boolean) =>
  INKS[toneOf(limit, isOld)];

/** How full a limit is, or nothing for one that can't be measured, such as a balance. */
export function LimitBar({limit, isOld}: {limit: QuotaLimit; isOld: boolean}) {
  if (limit.used === undefined) {
    return null;
  }
  return (
    <span
      className="block h-1 overflow-hidden rounded-sm bg-ring-track"
      aria-hidden="true"
    >
      <span
        className={`block h-full origin-left scale-x-(--progress) ${FILLS[toneOf(limit, isOld)]}`}
        style={styleVars({
          '--progress': Math.min(Math.max(limit.used, 0), 100) / 100,
        })}
      />
    </span>
  );
}

/** The fullest limit as a circle. A dot stands for one that can't be measured, or that only the provider's page shows. */
function QuotaRing({answer, size}: {answer: ProviderQuota; size: number}) {
  const top = fullestFirst(answer.quota?.limits ?? [])[0];
  const used = Math.min(top?.used ?? 0, 100);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      strokeWidth="5"
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="15" className="stroke-muted/30" />
      {top && used > 0 && (
        <circle
          cx="18"
          cy="18"
          r="15"
          pathLength="100"
          strokeDasharray={`${Math.max(1, used)} 100`}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
          className={STROKES[toneOf(top, Boolean(answer.error))]}
        />
      )}
      {answer.quota && top?.used === undefined && (
        <circle cx="18" cy="18" r="5" className="fill-muted" stroke="none" />
      )}
    </svg>
  );
}

const LINK = 'border-0 bg-transparent p-0 text-accent-text hover:underline';

function QuotaCard({answer, side}: {answer: ProviderQuota; side: string}) {
  const now = useNow(30_000);
  const checking = useStore(s => s.quota?.checking ?? false);
  const {provider, name, quota} = answer;
  const isOld = Boolean(answer.error);
  const limits = fullestFirst(quota?.limits ?? []);
  // Set when nothing was checked: the figures are on the provider's page.
  const page = limits.length ? undefined : quota?.page;
  return (
    <div
      role="dialog"
      aria-label={t('{name} limits', {name})}
      className={`absolute z-dropdown flex flex-col gap-3 rounded-xl border border-solid border-edge bg-surface px-3.5 py-3 text-ink-2 tabular-nums ${side}`}
    >
      <div className="flex items-center gap-2">
        <ProviderTile id={provider} name={name} small />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-semibold text-ink">{name}</span>
          {quota?.plan && (
            <span className="text-sm text-ink-3">{quota.plan}</span>
          )}
        </span>
        {!page && (
          // Not `disabled` during a check: that would drop the keyboard's focus.
          <button
            type="button"
            className="-my-1 -mr-1.75 ml-auto grid size-7 flex-none place-items-center rounded-md border-0 bg-transparent text-ink-3 hover:bg-tab hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-50"
            aria-label={t('Check again')}
            title={t('Check again')}
            aria-disabled={checking}
            onClick={() => !checking && void refreshQuota(true)}
          >
            <ReloadIcon size={13} />
          </button>
        )}
      </div>
      {limits.length > 0 && (
        <div className="flex max-h-80 flex-col gap-3 overflow-y-auto">
          {limits.map(limit => (
            <div
              key={`${limit.label} ${limit.value}`}
              className="flex flex-col gap-1"
            >
              <span className="flex flex-wrap justify-between gap-x-3">
                <span>{limit.label}</span>
                <span
                  className={`ml-auto font-medium ${limitInk(limit, isOld)}`}
                >
                  {amountOf(limit)}
                </span>
              </span>
              <LimitBar limit={limit} isOld={isOld} />
              {limit.resets !== undefined && limit.resets > now && (
                <span className="text-sm text-ink-3">
                  {t('Resets {time}, in {left}', {
                    time: resetTime(limit.resets, now),
                    left: timeLeft(limit.resets, now),
                  })}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {quota?.note && (
        <p className="m-0 text-sm text-pretty text-ink-3">{quota.note}</p>
      )}
      <div className="flex items-baseline justify-between gap-3 text-sm text-ink-3">
        {page ? (
          <button
            type="button"
            className={LINK}
            onClick={() => void attempt(() => trivium.openExternal(page))}
          >
            {t('Manage usage')}
          </button>
        ) : (
          <span className="min-w-0" title={answer.error}>
            {checking ? t('Checking…') : checkedText(answer, now)}
          </span>
        )}
        <button
          type="button"
          className={`${LINK} flex-none`}
          onClick={() => openSettings('limits')}
        >
          {t('All limits')}
        </button>
      </div>
    </div>
  );
}

/**
 * A small circle beside Settings that shows how much of the model in use's quota is used, and the rest on a click.
 * It draws what the provider's adapter returned, and nothing for a provider without one.
 */
export function QuotaButton({rail = false}: {rail?: boolean}) {
  const model = useStore(modelInUse);
  const answer = useStore(quotaInUse);
  const running = useStore(
    s => s.views[s.selected[s.app] ?? '']?.running ?? false,
  );
  const {open, setOpen, root} = useMenu();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => void refreshQuota(), [model]);
  useEffect(() => {
    // A run that ended used some of it.
    if (!running) {
      void refreshQuota();
    }
  }, [running]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        void refreshQuota();
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!answer) {
    return null;
  }
  const title = quotaTitle(answer);
  return (
    // In the sidebar the card is as wide as the row it opens above, so the row is what it is placed by.
    <div ref={root} className={rail ? 'relative' : 'flex flex-none'}>
      <button
        ref={button}
        type="button"
        className={`grid place-items-center rounded-lg border-0 bg-transparent hover:bg-tab aria-expanded:bg-tab ${rail ? 'size-9' : 'h-8 w-9'}`}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
        onClick={() => {
          if (!open) {
            void refreshQuota();
          }
          setOpen(!open);
        }}
      >
        <QuotaRing answer={answer} size={rail ? 17 : 16} />
      </button>
      {open && (
        <QuotaCard
          answer={answer}
          side={
            rail
              ? 'bottom-0 left-full ml-2 w-62'
              : 'inset-x-0 bottom-full mb-1.5 min-w-60'
          }
        />
      )}
    </div>
  );
}
