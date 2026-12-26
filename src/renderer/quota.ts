import type {ProviderQuota, QuotaLimit} from '../shared/protocol.ts';
import {getLocale, t} from '../shared/i18n.ts';

/** How a limit looks: fine, close to its end, used up, or from a check that no longer works. */
export type QuotaTone = 'calm' | 'near' | 'out' | 'old';

/** From this percent on, a limit is close to its end. */
const NEAR = 80;

export function toneOf(limit: QuotaLimit, isOld: boolean): QuotaTone {
  const used = limit.used ?? 0;
  if (isOld) {
    return 'old';
  }
  return used >= 100 ? 'out' : used >= NEAR ? 'near' : 'calm';
}

/** The limits with the fullest first: it is the one that stops the user first. */
export function fullestFirst(limits: readonly QuotaLimit[]): QuotaLimit[] {
  return [...limits].sort((a, b) => (b.used ?? -1) - (a.used ?? -1));
}

/** Rounded down, so that 100% is said only of a limit that is used up. */
export const percentOf = (used: number) =>
  `${Math.floor(Math.min(Math.max(used, 0), 100))}%`;

/** How much of a limit is used, in the provider's own words where it has them. */
export function amountOf({used, value}: QuotaLimit): string {
  if (used !== undefined && used >= 100) {
    return t('Used up');
  }
  return value ?? (used === undefined ? '' : percentOf(used));
}

export const clock = (at: number) =>
  new Date(at).toLocaleTimeString(getLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  });

/** When a limit starts over: the time today, the weekday and time within a week, else the date. */
export function resetTime(at: number, now: number): string {
  const date = new Date(at);
  const days = Math.round(
    (new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  if (days > 6) {
    return date.toLocaleDateString(getLocale(), {
      month: 'short',
      day: 'numeric',
    });
  }
  return days
    ? `${date.toLocaleDateString(getLocale(), {weekday: 'short'})} ${clock(at)}`
    : clock(at);
}

/** How long until then, such as "45m", "2h 20m" or "3d 4h". */
export function timeLeft(at: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((at - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  if (!hours) {
    return `${minutes}m`;
  }
  return hours < 24
    ? `${hours}h ${minutes % 60}m`
    : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** What the circle stands for, in one line. */
export function quotaTitle({name, quota, error}: ProviderQuota): string {
  const top = quota && fullestFirst(quota.limits)[0];
  const says = top
    ? t('{label}: {amount}', {
        label: top.label,
        amount:
          top.used !== undefined && top.used < 100 && !top.value
            ? t('{percent} used', {percent: percentOf(top.used)})
            : amountOf(top),
      })
    : quota?.note;
  return [name, says, error && t("couldn't check")].filter(Boolean).join(', ');
}

/** How old the figures are, or that the last check failed. */
export function checkedText(
  {checked, error}: ProviderQuota,
  now: number,
): string {
  if (error) {
    return checked
      ? t("Couldn't check. Figures from {time}", {time: clock(checked)})
      : t("Couldn't check");
  }
  const minutes = Math.floor((now - (checked ?? now)) / 60_000);
  if (minutes < 1) {
    return t('Checked just now');
  }
  return minutes < 60
    ? t('Checked {n} min ago', {n: minutes})
    : t('Checked at {time}', {time: clock(checked ?? now)});
}
