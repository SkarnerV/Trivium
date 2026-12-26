import type {ModelRuntime} from '@earendil-works/pi-coding-agent';
import type {ProviderQuota} from '../shared/protocol.ts';
import {getJson} from './custom-models.ts';
import {QUOTA_ADAPTERS, type QuotaLogin} from './quota-adapters.ts';

/** An answer this recent is given again rather than asked for. */
const FRESH_MS = 30_000;

interface Answer {
  at: number;
  quota: Promise<ProviderQuota | undefined>;
}

/** Asks providers how much of their limits is used, each through its adapter and only with its own login. */
export class QuotaService {
  private readonly answers = new Map<string, Answer>();
  private readonly runtime: () => ModelRuntime;

  constructor(runtime: () => ModelRuntime) {
    this.runtime = runtime;
  }

  /** The limits that count for `model`, or all of the provider's; undefined when it has none to report. */
  read(
    provider: string,
    model?: string,
    again = false,
  ): Promise<ProviderQuota | undefined> {
    const id = `${provider}/${model ?? ''}`;
    const last = this.answers.get(id);
    if (last && !again && Date.now() - last.at < FRESH_MS) {
      return last.quota;
    }
    const quota = this.ask(provider, model, last?.quota);
    this.answers.set(id, {at: Date.now(), quota});
    return quota;
  }

  /** Every provider that is set up and has something to report. */
  async all(again: boolean): Promise<ProviderQuota[]> {
    const all = await Promise.all(
      [...QUOTA_ADAPTERS.keys()].map(id => this.read(id, undefined, again)),
    );
    return all.filter(quota => quota !== undefined);
  }

  /** Forgets every answer, once a login or the language changed. */
  clear(): void {
    this.answers.clear();
  }

  private async ask(
    id: string,
    model: string | undefined,
    last: Answer['quota'] | undefined,
  ): Promise<ProviderQuota | undefined> {
    const runtime = this.runtime();
    const adapter = QUOTA_ADAPTERS.get(id);
    const provider = runtime.getProvider(id);
    if (!adapter || !provider || !runtime.hasConfiguredAuth(id)) {
      return undefined;
    }
    const known = {provider: id, name: provider.name};
    // Fails when a token can't be refreshed. Only `get` passes that on: an adapter that asks nothing still answers.
    const auth = runtime.getAuth(id).then(found => found?.auth);
    const login: QuotaLogin = {
      oauth: runtime.isUsingOAuth(id),
      baseUrl: (provider.baseUrl ?? '').replace(/\/+$/, ''),
      token: await auth.then(
        found => found?.apiKey,
        () => undefined,
      ),
      get: async (url, headers) => {
        const key = (await auth)?.apiKey ?? '';
        return getJson(url, {
          headers: {
            accept: 'application/json',
            ...(headers ?? {authorization: `Bearer ${key}`}),
          },
          ...(headers && {redirect: 'error'}),
        });
      },
    };
    try {
      const quota = await adapter(login, model);
      return quota && {...known, quota, checked: Date.now()};
    } catch (error) {
      const before = await last;
      return {
        ...known,
        quota: before?.quota,
        checked: before?.checked,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
