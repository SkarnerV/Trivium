import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test, {type TestContext} from 'node:test';
import {type Credential, InMemoryCredentialStore} from '@earendil-works/pi-ai';
import {ModelRuntime} from '@earendil-works/pi-coding-agent';
import {registerQuotaAdapter} from '../src/main/quota-adapters.ts';
import {QuotaService} from '../src/main/quota.ts';
import {
  amountOf,
  checkedText,
  fullestFirst,
  quotaTitle,
  resetTime,
  timeLeft,
  toneOf,
} from '../src/renderer/quota.ts';

/** Saturday. */
const NOW = Date.UTC(2026, 11, 26, 10);

/** OpenRouter's own example of an answer, without the fields Trivium doesn't read. */
const OPENROUTER = `{"data": {
  "limit": 100, "limit_reset": "monthly", "limit_remaining": 74.5,
  "budgets": [{"scope": "member", "limit_usd": 50, "spend_usd": 32.5, "reset_interval": "weekly"}],
  "free_model_daily_requests": {"used": 12, "limit": 50, "remaining": 38}
}}`;

/** The service on pi's own runtime, with one login and an answer from the provider in place of the network. */
async function setUp(
  context: TestContext,
  provider: string,
  credential: Credential,
  models?: object,
) {
  const dir = mkdtempSync(join(tmpdir(), 'trivium-quota-'));
  context.after(() => rmSync(dir, {recursive: true, force: true}));
  const modelsPath = join(dir, 'models.json');
  writeFileSync(modelsPath, JSON.stringify({providers: models ?? {}}));
  const credentials = new InMemoryCredentialStore();
  await credentials.modify(provider, () => Promise.resolve(credential));
  const runtime = await ModelRuntime.create({
    credentials,
    modelsPath,
    modelsStorePath: join(dir, 'store.json'),
  });
  const requests: Array<{url: string; authorization: string | null}> = [];
  const sent: Array<Pick<RequestInit, 'headers' | 'redirect'>> = [];
  const answer = {status: 200, body: OPENROUTER};
  context.mock.timers.enable({apis: ['Date'], now: NOW});
  context.mock.method(
    globalThis,
    'fetch',
    (url: string, init?: RequestInit) => {
      requests.push({
        url,
        authorization: new Headers(init?.headers).get('authorization'),
      });
      sent.push({headers: init?.headers, redirect: init?.redirect});
      return Promise.resolve(new Response(answer.body, answer));
    },
  );
  return {quotas: new QuotaService(() => runtime), requests, sent, answer};
}

const KEY: Credential = {type: 'api_key', key: 'sk-or-test'};

void test('OpenRouter: a paid model counts against the key and its budgets, a free one against the free requests', async context => {
  const {quotas, requests} = await setUp(context, 'openrouter', KEY);
  const paid = await quotas.read('openrouter', 'moonshotai/kimi-k3');
  assert.equal(paid?.name, 'OpenRouter');
  assert.equal(paid.checked, NOW);
  assert.deepEqual(paid.quota?.limits, [
    {
      label: 'Monthly limit',
      used: 25.5,
      value: '$25.50 of $100',
      resets: Date.UTC(2027, 0, 1),
    },
    {
      label: 'Weekly budget',
      used: 65,
      value: '$32.50 of $50',
      // Monday.
      resets: Date.UTC(2026, 11, 28),
    },
  ]);
  assert.deepEqual(requests, [
    {
      url: 'https://openrouter.ai/api/v1/key',
      authorization: 'Bearer sk-or-test',
    },
  ]);

  const free = await quotas.read('openrouter', 'google/gemma-4-31b-it:free');
  assert.deepEqual(free?.quota?.limits, [
    {
      label: 'Daily free requests',
      used: 24,
      value: '12 of 50',
      resets: Date.UTC(2026, 11, 27),
    },
  ]);

  const [all] = await quotas.all(false);
  assert.deepEqual(
    all.quota?.limits.map(limit => limit.label),
    ['Daily free requests', 'Monthly limit', 'Weekly budget'],
  );
});

void test('OpenRouter: a key without a limit has nothing to show for a paid model', async context => {
  const {quotas, answer} = await setUp(context, 'openrouter', KEY);
  answer.body = '{"data": {"limit": null, "limit_remaining": null}}';
  assert.equal(await quotas.read('openrouter', 'a/paid'), undefined);
});

void test("OpenRouter: a gateway's key is not sent to OpenRouter", async context => {
  const {quotas, requests} = await setUp(context, 'openrouter', KEY, {
    openrouter: {baseUrl: 'https://gateway.example/v1'},
  });
  assert.equal(await quotas.read('openrouter', 'a/paid'), undefined);
  assert.deepEqual(requests, []);
});

void test('OpenAI: a ChatGPT sign-in links to its usage page without a request', async context => {
  const signIn = await setUp(context, 'openai', {
    type: 'oauth',
    access: 'token',
    refresh: 'refresh',
    expires: NOW + 3_600_000,
  });
  const shown = await signIn.quotas.read('openai', 'gpt-6.1-terra');
  assert.equal(shown?.quota?.page, 'https://chatgpt.com/settings/usage');
  assert.deepEqual(shown.quota.limits, []);
  assert.deepEqual(signIn.requests, []);
  // Providers that aren't set up are left out of Settings.
  assert.deepEqual(
    (await signIn.quotas.all(true)).map(answer => answer.provider),
    ['openai'],
  );
});

void test('OpenAI: an API key has no limits to show', async context => {
  const {quotas} = await setUp(context, 'openai', {
    type: 'api_key',
    key: 'sk-test',
  });
  assert.equal(await quotas.read('openai', 'gpt-6.1-terra'), undefined);
});

void test('a recent answer is given again, and a failed check keeps the figures before it', async context => {
  const {quotas, requests, answer} = await setUp(context, 'openrouter', KEY);
  await quotas.read('openrouter', 'a/paid');
  await quotas.read('openrouter', 'a/paid');
  assert.equal(requests.length, 1);

  answer.status = 503;
  context.mock.timers.setTime(NOW + 60_000);
  const failed = await quotas.read('openrouter', 'a/paid');
  assert.equal(requests.length, 2);
  assert.match(failed?.error ?? '', /^503/);
  assert.equal(failed?.checked, NOW);
  assert.equal(failed.quota?.limits.length, 2);

  // After a login the old figures may be someone else's.
  quotas.clear();
  const cleared = await quotas.read('openrouter', 'a/paid');
  assert.equal(cleared?.quota, undefined);
  assert.match(cleared?.error ?? '', /^503/);
});

void test('asking again goes to the provider however recent the last answer, and replaces it', async context => {
  const {quotas, requests, answer} = await setUp(context, 'openrouter', KEY);
  await quotas.read('openrouter', 'a/paid');
  answer.body = '{"data": {"limit": 100, "limit_remaining": 10}}';
  const again = await quotas.read('openrouter', 'a/paid', true);
  assert.equal(requests.length, 2);
  assert.deepEqual(
    again?.quota?.limits.map(limit => limit.used),
    [90],
  );
  assert.equal(await quotas.read('openrouter', 'a/paid'), again);
  assert.equal(requests.length, 2);
});

void test("a sign-in that can't be refreshed keeps its note, and the other providers show", async context => {
  const {quotas} = await setUp(
    context,
    'openai',
    // Without the client ID that a refresh needs.
    {type: 'oauth', access: 'token', refresh: 'refresh', expires: NOW - 1},
    {openrouter: {apiKey: 'sk-or-test'}},
  );
  const [openai, openrouter] = await quotas.all(true);
  assert.equal(openai.error, undefined);
  assert.equal(openai.quota?.page, 'https://chatgpt.com/settings/usage');
  assert.equal(openrouter.quota?.limits.length, 3);
});

/** Any provider without an adapter of its own that takes both a key and a sign-in. */
const OTHER = 'anthropic';

for (const credential of [
  {type: 'api_key', key: 'token'},
  {type: 'oauth', access: 'token', refresh: 'old', expires: NOW + 600_000},
] satisfies Credential[]) {
  void test(`a registered adapter sends its own header (${credential.type})`, async context => {
    const {quotas, sent, answer} = await setUp(context, OTHER, credential);
    registerQuotaAdapter(OTHER, () => Promise.reject(new Error('replaced')));
    registerQuotaAdapter(OTHER, async login => {
      const headers = {'x-auth-token': login.token ?? ''};
      await login.get('https://gateway.example/limits', headers);
      await login.get('https://gateway.example/limits');
      return {limits: [{label: 'Weekly', used: 38}]};
    });
    const [first] = await quotas.all(true);
    assert.equal(first.provider, OTHER);
    assert.equal(first.error, undefined);
    assert.deepEqual(sent, [
      {
        headers: {accept: 'application/json', 'x-auth-token': 'token'},
        redirect: 'error',
      },
      {
        headers: {accept: 'application/json', authorization: 'Bearer token'},
        redirect: undefined,
      },
    ]);

    // The sign-in is due for a refresh by then, and that fails too.
    answer.status = 503;
    context.mock.timers.setTime(NOW + 3_600_000);
    const [failed] = await quotas.all(true);
    assert.match(
      failed.error ?? '',
      credential.type === 'oauth' ? /^OAuth refresh failed/ : /^503/,
    );
    assert.deepEqual(failed.quota, first.quota);
  });
}

void test('the circle stands for the fullest limit, and says 100% only of one that is used up', () => {
  const week = {label: 'Weekly', used: 38};
  const hours = {label: '5-hour', used: 99.7};
  const balance = {label: 'Balance', value: '$4.20 left'};
  assert.deepEqual(fullestFirst([balance, week, hours]), [
    hours,
    week,
    balance,
  ]);
  assert.equal(amountOf(hours), '99%');
  assert.equal(amountOf({label: '', used: 100, value: '$5 of $5'}), 'Used up');
  assert.deepEqual(
    [79.9, 80, 100, 134].map(used => toneOf({label: '', used}, false)),
    ['calm', 'near', 'out', 'out'],
  );
  assert.equal(toneOf(hours, true), 'old');

  const answer = {provider: 'p', name: 'Provider', checked: NOW};
  const title = (limits: Array<typeof week | typeof balance>, error?: string) =>
    quotaTitle({...answer, quota: {limits}, error});
  assert.equal(title([week, hours]), 'Provider, 5-hour: 99% used');
  assert.equal(title([balance]), 'Provider, Balance: $4.20 left');
  assert.equal(
    title([week], '503'),
    "Provider, Weekly: 38% used, couldn't check",
  );
  assert.equal(checkedText(answer, NOW + 150_000), 'Checked 2 min ago');
  assert.equal(
    checkedText({provider: 'p', name: 'P', error: '503'}, NOW),
    "Couldn't check",
  );
});

void test('reset times read by how far off they are', () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).getTime();
  const now = at(26, 15, 20);
  assert.match(resetTime(at(26, 17, 40), now), /^5:40\sPM$/);
  assert.match(resetTime(at(29, 14, 10), now), /^Tue 2:10\sPM$/);
  assert.equal(resetTime(new Date(2027, 0, 12).getTime(), now), 'Jan 12');
  assert.equal(timeLeft(at(26, 16, 5), now), '45m');
  assert.equal(timeLeft(at(26, 17, 40), now), '2h 20m');
  assert.equal(timeLeft(at(29, 19, 20), now), '3d 4h');
});
