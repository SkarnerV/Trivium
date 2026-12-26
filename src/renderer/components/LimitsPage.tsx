import {useCallback, useEffect, useState} from 'react';
import type {ProviderQuota, QuotaLimit} from '../../shared/protocol.ts';
import {useNow} from '../hooks.ts';
import {t} from '../i18n.tsx';
import {ExternalIcon, ReloadIcon} from '../icons.tsx';
import {
  amountOf,
  checkedText,
  percentOf,
  resetTime,
  timeLeft,
} from '../quota.ts';
import {attempt, trivium} from '../store.ts';
import {PageHeader, ProviderTile} from './PageParts.tsx';
import {LimitBar, limitInk} from './Quota.tsx';

/** The columns under a provider's name, which its limits and the heading share. */
const AMOUNT = 'w-36 flex-none text-right whitespace-nowrap';
const RESETS = 'w-24 flex-none text-right text-sm whitespace-nowrap text-ink-3';

function LimitRow({
  limit,
  isOld,
  now,
}: {
  limit: QuotaLimit;
  isOld: boolean;
  now: number;
}) {
  const {label, used, value, resets} = limit;
  const isOpen = used !== undefined && used < 100;
  return (
    <li className="flex min-h-7 items-center gap-3.5 pl-8">
      <span className="w-39 flex-none">{label}</span>
      <span className="min-w-0 flex-1">
        <LimitBar limit={limit} isOld={isOld} />
      </span>
      <span className={`${AMOUNT} font-medium ${limitInk(limit, isOld)}`}>
        {isOpen && value && (
          <span className="pr-2 text-sm font-normal text-ink-3">{value}</span>
        )}
        {isOpen ? percentOf(used) : amountOf(limit)}
      </span>
      <span
        className={RESETS}
        title={
          resets === undefined
            ? undefined
            : t('Resets in {left}', {left: timeLeft(resets, now)})
        }
      >
        {resets !== undefined && resetTime(resets, now)}
      </span>
    </li>
  );
}

function Provider({answer, now}: {answer: ProviderQuota; now: number}) {
  const {provider, name, quota, error} = answer;
  const page = quota?.page;
  const open = t('Manage usage at {name}', {name});
  return (
    <section
      className="border-0 border-t border-solid border-line py-3"
      aria-label={name}
    >
      <div className="flex min-h-7 items-center gap-3">
        <ProviderTile id={provider} name={name} />
        <h3 className="m-0 flex-1 text-base font-medium">
          {name}
          <span className="pl-2 font-normal text-ink-3">{quota?.plan}</span>
        </h3>
        {page && (
          <button
            type="button"
            className="-mr-1.75 grid size-7 place-items-center rounded-md border-0 bg-transparent text-ink-3 hover:bg-tray hover:text-ink"
            aria-label={open}
            title={open}
            onClick={() => void attempt(() => trivium.openExternal(page))}
          >
            <ExternalIcon size={13} />
          </button>
        )}
      </div>
      {quota && quota.limits.length > 0 && (
        <ul className="m-0 list-none p-0">
          {quota.limits.map(limit => (
            <LimitRow
              key={`${limit.label} ${limit.value}`}
              limit={limit}
              isOld={Boolean(error)}
              now={now}
            />
          ))}
        </ul>
      )}
      {quota?.note && (
        <p className="m-0 pl-8 text-sm text-ink-3">{quota.note}</p>
      )}
      {error && (
        <p className="m-0 pl-8 text-sm wrap-anywhere text-del">
          {checkedText(answer, now)} ({error})
        </p>
      )}
    </section>
  );
}

/** Settings › Limits: every provider that says how much of its limits is used, with all of them. */
export function LimitsPage() {
  const [answers, setAnswers] = useState<ProviderQuota[]>();
  const [busy, setBusy] = useState(true);
  const now = useNow(30_000);
  const check = useCallback((again: boolean) => {
    void attempt(() => trivium.quotas(again)).then(list => {
      setAnswers(before => list ?? before ?? []);
      setBusy(false);
    });
  }, []);
  useEffect(() => check(false), [check]);
  return (
    <>
      <PageHeader
        title={t('Limits')}
        subtitle={t(
          'How much of each plan or key is used, as its provider reports it.',
        )}
        actions={
          <button
            type="button"
            className="flex min-h-7.5 items-center gap-1.5 rounded-lg border border-solid border-edge bg-surface px-3 font-medium text-ink hover:bg-tray"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              check(true);
            }}
          >
            <ReloadIcon size={14} />
            {busy ? t('Checking…') : t('Check again')}
          </button>
        }
      />
      {answers && answers.length > 0 && (
        <div className="tabular-nums">
          <div
            className="flex justify-end gap-3.5 pb-2 text-sm text-ink-4"
            aria-hidden="true"
          >
            <span className={AMOUNT}>{t('Used')}</span>
            <span className={RESETS}>{t('Resets')}</span>
          </div>
          {answers.map(answer => (
            <Provider key={answer.provider} answer={answer} now={now} />
          ))}
        </div>
      )}
      <p className="m-0 text-sm text-pretty text-ink-3">
        {answers?.length === 0 &&
          `${t('None of the providers you use report their limits.')} `}
        {t(
          "Each check goes only to the provider itself, with the login or key saved in pi. Providers that don't report their limits aren't listed.",
        )}
      </p>
    </>
  );
}
