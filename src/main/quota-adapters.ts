import {t} from '../shared/i18n.ts';
import type {Quota, QuotaLimit} from '../shared/protocol.ts';

/** A provider's login, as its adapter sees it. */
export interface QuotaLogin {
  /** Signed in to in the browser, as to a plan, rather than set up with an API key. */
  oauth: boolean;
  /** Where pi sends the provider's requests, without a slash at the end. */
  baseUrl: string;
  /**
   * The key or access token pi uses for the provider, to build a header other than Bearer from. Undefined too when it
   * couldn't be had, and `get` then fails with the reason: call it anyway, so that the reason shows.
   */
  token?: string;
  /**
   * Reads JSON from the provider, with the token as Bearer. `headers` are sent in place of that one, and the request
   * then follows no redirect: fetch would send them on to another host, as it doesn't with `authorization`.
   */
  get(url: string, headers?: Record<string, string>): Promise<unknown>;
}

/**
 * Reads a provider's limits. With a model: the ones that count for it. Without one: all of them, for Settings.
 * Undefined when this login has none to report, and then nothing shows. This is all a provider needs of its own.
 */
export type QuotaAdapter = (
  login: QuotaLogin,
  model?: string,
) => Promise<Quota | undefined>;

const DAY_MS = 86_400_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const fields = (value: unknown) => (isRecord(value) ? value : {});

const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const dollars = (amount: number) =>
  `$${amount.toFixed(2).replace(/\.00$/, '')}`;

/** A limit counted in something other than percent. */
function counted(
  label: string,
  used: number,
  total: number,
  format: (amount: number) => string,
  resets?: number,
): QuotaLimit {
  return {
    label,
    used: total > 0 ? (used / total) * 100 : 100,
    value: t('{used} of {total}', {used: format(used), total: format(total)}),
    resets,
  };
}

/**
 * OpenAI has limits only for a ChatGPT sign-in, and shows them only on ChatGPT's own page. Its documentation has no
 * address to read them from, and says not to use ChatGPT's internal ones with this sign-in, so none is asked.
 */
const openai: QuotaAdapter = login =>
  Promise.resolve(
    login.oauth
      ? {
          plan: t('ChatGPT plan'),
          limits: [],
          note: t('ChatGPT shows your limits only on its own usage page.'),
          page: 'https://chatgpt.com/settings/usage',
        }
      : undefined,
  );

function openRouterLabel(every: unknown, budget: boolean): string {
  switch (every) {
    case 'daily':
      return t(budget ? 'Daily budget' : 'Daily limit');
    case 'weekly':
      return t(budget ? 'Weekly budget' : 'Weekly limit');
    case 'monthly':
      return t(budget ? 'Monthly budget' : 'Monthly limit');
    default:
      return t(budget ? 'Total budget' : 'Key limit');
  }
}

/** When OpenRouter starts counting anew: by UTC days, weeks from Monday, and months. */
function openRouterReset(every: unknown): number | undefined {
  const now = new Date();
  const [year, month, day] = [
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  ];
  switch (every) {
    case 'daily':
      return Date.UTC(year, month, day) + DAY_MS;
    case 'weekly':
      return (
        Date.UTC(year, month, day) + (7 - ((now.getUTCDay() + 6) % 7)) * DAY_MS
      );
    case 'monthly':
      return Date.UTC(year, month + 1, 1);
    default:
      return undefined;
  }
}

/** https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key */
const openrouter: QuotaAdapter = async (login, model) => {
  // A gateway set up in its place has other keys, and limits of its own.
  if (!/(^|\.)openrouter\.ai$/.test(new URL(login.baseUrl).hostname)) {
    return undefined;
  }
  const key = fields(fields(await login.get(`${login.baseUrl}/key`)).data);
  const limits: QuotaLimit[] = [];
  const isFree = model?.endsWith(':free');

  // Free models take from a number of requests a day, all others from the money the key may spend.
  const free = fields(key.free_model_daily_requests);
  const requests = num(free.limit);
  if (requests !== undefined && isFree !== false) {
    limits.push(
      counted(
        t('Daily free requests'),
        num(free.used) ?? 0,
        requests,
        String,
        openRouterReset('daily'),
      ),
    );
  }
  if (!isFree) {
    const limit = num(key.limit);
    if (limit !== undefined) {
      limits.push(
        counted(
          openRouterLabel(key.limit_reset, false),
          limit - (num(key.limit_remaining) ?? limit),
          limit,
          dollars,
          openRouterReset(key.limit_reset),
        ),
      );
    }
    for (const item of Array.isArray(key.budgets) ? key.budgets : []) {
      const budget = fields(item);
      const total = num(budget.limit_usd);
      if (total !== undefined) {
        limits.push(
          counted(
            openRouterLabel(budget.reset_interval, true),
            num(budget.spend_usd) ?? 0,
            total,
            dollars,
            openRouterReset(budget.reset_interval),
          ),
        );
      }
    }
  }
  return limits.length
    ? {
        plan: t('API key'),
        limits,
        page: 'https://openrouter.ai/settings/keys',
      }
    : undefined;
};

const adapters = new Map([
  ['openai', openai],
  ['openrouter', openrouter],
]);

/** The providers whose limits Trivium can show, by their id in pi. */
export const QUOTA_ADAPTERS: ReadonlyMap<string, QuotaAdapter> = adapters;

/** Adds the adapter of a provider that is set up outside this file. The last one for an id wins. */
export function registerQuotaAdapter(id: string, adapter: QuotaAdapter): void {
  adapters.set(id, adapter);
}
