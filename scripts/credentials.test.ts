import assert from 'node:assert/strict';
import {join} from 'node:path';
import test from 'node:test';
import {triviumDir} from '../src/main/apps.ts';
import {
  CredentialStore,
  matchesSite,
  type SavedEnvironment,
} from '../src/main/credentials.ts';
import {hasProblems, siteProblems} from '../src/shared/credentials.ts';
import {
  changesTriviumSettings,
  decide,
  isTriviumSettings,
  noApprovals,
} from '../src/main/permission-gate.ts';
import type {CredentialSite} from '../src/shared/protocol.ts';

const domain = (pattern: string) => ({match: 'domain', pattern}) as const;
const regex = (pattern: string) => ({match: 'regex', pattern}) as const;

await test('a domain matches its site and subdomains over https, and this computer over http', () => {
  assert.equal(
    matchesSite('https://example.com/login', domain('example.com')),
    true,
  );
  assert.equal(
    matchesSite('https://app.example.com/login', domain('example.com')),
    true,
  );
  assert.equal(
    matchesSite('https://example.com:8443/', domain('Example.com')),
    true,
  );
  // Only on a dot boundary.
  assert.equal(
    matchesSite('https://evilexample.com/', domain('example.com')),
    false,
  );
  assert.equal(
    matchesSite('https://example.com.evil.net/', domain('example.com')),
    false,
  );
  // Never in the clear across the network.
  assert.equal(
    matchesSite('http://example.com/', domain('example.com')),
    false,
  );
  assert.equal(
    matchesSite('http://localhost:5173/login', domain('localhost:5173')),
    true,
  );
  // A port names that port only.
  assert.equal(
    matchesSite('http://localhost:3000/login', domain('localhost:5173')),
    false,
  );
  assert.equal(matchesSite('about:blank', domain('example.com')), false);
  assert.equal(matchesSite('not a url', domain('example.com')), false);
});

await test('a regular expression is tested against the whole address, still over https or this computer only', () => {
  const corp = regex('^https?://(app|admin)\\.corp\\.example/');
  assert.equal(matchesSite('https://admin.corp.example/login', corp), true);
  assert.equal(matchesSite('https://www.corp.example/login', corp), false);
  assert.equal(matchesSite('http://app.corp.example/login', corp), false);
  assert.equal(
    matchesSite('http://localhost:5173/login', regex('/login$')),
    true,
  );
  // One that doesn't compile matches nothing.
  assert.equal(matchesSite('https://example.com/', regex('(')), false);
});

const sites: CredentialSite[] = [
  {
    match: 'domain',
    pattern: 'example.com',
    fields: [
      {key: 'username', variable: 'EXAMPLE_USER', secret: false},
      {key: 'password', variable: 'EXAMPLE_PASS', secret: true},
    ],
  },
  {
    match: 'domain',
    pattern: 'app.example.com',
    fields: [
      {key: 'password', variable: 'APP_PASS', secret: true},
      {key: 'tenant', variable: 'APP_TENANT', secret: false},
    ],
  },
];

await test('the store takes its variables out of the environment and gives each page the fields saved for it', () => {
  const env: NodeJS.ProcessEnv = {
    EXAMPLE_USER: 'ada@example.com',
    EXAMPLE_PASS: 'correct horse',
    APP_PASS: 'battery staple',
    OTHER: 'kept',
  };
  const store = new CredentialStore(env);
  store.capture(sites);
  assert.deepEqual(env, {OTHER: 'kept'});

  // The more specific site's password wins; keys it lacks come from the other, and a key with no value is left out.
  const app = store.fieldsFor('https://app.example.com/');
  assert.deepEqual(
    app.map(field => [field.key, field.variable]),
    [
      ['password', 'APP_PASS'],
      ['username', 'EXAMPLE_USER'],
    ],
  );
  assert.equal(store.value('APP_PASS'), 'battery staple');
  assert.deepEqual(
    store.fieldsFor('https://www.example.com/').map(field => field.key),
    ['username', 'password'],
  );
  assert.deepEqual(store.fieldsFor('https://example.org/'), []);

  assert.equal(
    store.redact('user ada@example.com typed correct horse'),
    'user [credential] typed [credential]',
  );

  // Without a saved environment, Settings shows what Trivium started with and can't change it.
  assert.deepEqual(
    store.variables(['EXAMPLE_PASS', 'APP_TENANT', 'bad name']),
    [
      {
        name: 'EXAMPLE_PASS',
        value: 'correct horse',
        source: 'launch',
        editable: false,
      },
      {
        name: 'APP_TENANT',
        value: undefined,
        source: undefined,
        editable: false,
      },
      {name: 'bad name', editable: false},
    ],
  );
});

/** A saved environment in memory, logging what it is asked to write. */
function fakeSaved(
  user: Record<string, string>,
  system: Record<string, string>,
) {
  const writes: string[] = [];
  const saved: SavedEnvironment = {
    read: names =>
      Promise.resolve({
        user: new Map(
          Object.entries(user).filter(([name]) => names.includes(name)),
        ),
        system: new Map(
          Object.entries(system).filter(([name]) => names.includes(name)),
        ),
      }),
    write: (name, value) => {
      user[name] = value;
      writes.push(`${name}=${value}`);
      return Promise.resolve();
    },
  };
  return {saved, writes};
}

await test('a variable programs need is never taken, hidden or written, even when settings.json names it', async () => {
  const env: NodeJS.ProcessEnv = {
    PATH: 'C:\\Windows',
    USERNAME: 'ada',
    EXAMPLE_PASS: 'correct horse',
  };
  const {saved, writes} = fakeSaved({USERNAME: 'ada'}, {});
  const store = new CredentialStore(env, saved);
  store.capture([
    {
      match: 'domain',
      pattern: 'example.com',
      fields: [
        {key: 'username', variable: 'USERNAME', secret: false},
        {key: 'path', variable: 'PATH', secret: false},
        {key: 'password', variable: 'EXAMPLE_PASS', secret: true},
      ],
    },
  ]);
  await store.refresh();
  assert.deepEqual(env, {PATH: 'C:\\Windows', USERNAME: 'ada'});
  assert.deepEqual(
    store.fieldsFor('https://example.com/').map(field => field.key),
    ['password'],
  );
  assert.equal(store.redact('C:\\Users\\ada'), 'C:\\Users\\ada');
  assert.deepEqual(store.variables(['USERNAME']), [
    {name: 'USERNAME', editable: false},
  ]);
  await assert.rejects(
    store.set({USERNAME: 'grace'}),
    /Programs need USERNAME to run/,
  );
  assert.deepEqual(writes, []);
});

await test('saved variables are read again, the user’s over the computer’s, and a system variable is never written', async () => {
  const {saved, writes} = fakeSaved(
    {EXAMPLE_USER: 'grace@example.com'},
    {EXAMPLE_USER: 'shared@example.com', APP_TENANT: 'emea-prod'},
  );
  const store = new CredentialStore({EXAMPLE_PASS: 'from launch'}, saved);
  store.capture(sites);
  await store.refresh();

  assert.deepEqual(
    store.variables(['EXAMPLE_USER', 'APP_TENANT', 'EXAMPLE_PASS', 'APP_PASS']),
    [
      {
        name: 'EXAMPLE_USER',
        value: 'grace@example.com',
        source: 'user',
        editable: true,
      },
      {
        name: 'APP_TENANT',
        value: 'emea-prod',
        source: 'system',
        editable: false,
      },
      {
        name: 'EXAMPLE_PASS',
        value: 'from launch',
        source: 'launch',
        editable: true,
      },
      {name: 'APP_PASS', value: undefined, source: undefined, editable: true},
    ],
  );

  await assert.rejects(
    store.set({APP_TENANT: 'apac-prod'}),
    /APP_TENANT is a system variable/,
  );
  assert.deepEqual(writes, []);

  await store.set({APP_PASS: 'new battery', EXAMPLE_PASS: 'new horse'});
  assert.deepEqual(writes, ['APP_PASS=new battery', 'EXAMPLE_PASS=new horse']);
  assert.equal(store.value('EXAMPLE_PASS'), 'new horse');
  // An old value still never reaches the model.
  assert.equal(store.redact('from launch'), '[credential]');

  // A change made elsewhere applies once read again.
  const {saved: changed} = fakeSaved({APP_PASS: 'rotated'}, {});
  const later = new CredentialStore({}, changed);
  later.capture(sites);
  assert.equal(later.value('APP_PASS'), undefined);
  await later.refresh();
  assert.equal(later.value('APP_PASS'), 'rotated');
});

await test('Settings refuses a site with a bad pattern, a repeated key or a bad variable name', () => {
  const others: CredentialSite[] = [
    {match: 'domain', pattern: 'example.com', fields: []},
  ];
  const site = (
    match: 'domain' | 'regex',
    pattern: string,
    fields = [{key: 'password', variable: 'PASS', secret: true}],
  ): CredentialSite => ({match, pattern, fields});
  const pattern = (each: CredentialSite) => siteProblems(each, others).pattern;

  assert.equal(pattern(site('domain', 'app.example.com')), undefined);
  assert.equal(pattern(site('domain', 'localhost:5173')), undefined);
  assert.equal(pattern(site('domain', 'https://example.com/')), 'host');
  assert.equal(pattern(site('domain', ' Example.com ')), 'taken');
  assert.equal(pattern(site('regex', 'example.com')), undefined);
  assert.equal(pattern(site('regex', '^https://(app')), 'regex');
  assert.equal(pattern(site('regex', '  ')), 'empty');

  const fields = siteProblems(
    site('domain', 'corp.example', [
      {key: 'password', variable: 'CORP_PASS', secret: true},
      {key: 'password', variable: 'CORP_PASS_OLD', secret: true},
      {key: '', variable: '1BAD', secret: false},
    ]),
    others,
  );
  assert.deepEqual(
    [...fields.keys],
    [
      [1, 'taken'],
      [2, 'empty'],
    ],
  );
  assert.deepEqual([...fields.variables], [[2, 'invalid']]);
  // Programs need these, in any case.
  for (const variable of ['PATH', 'Path', 'USERNAME', 'userprofile', 'TEMP']) {
    assert.deepEqual(
      [
        ...siteProblems(
          site('domain', 'corp.example', [
            {key: 'username', variable, secret: false},
          ]),
          others,
        ).variables,
      ],
      [[0, 'reserved']],
      variable,
    );
  }
  assert.equal(hasProblems(fields), true);
  assert.equal(
    hasProblems(siteProblems(site('domain', 'corp.example'), others)),
    false,
  );
  assert.equal(
    siteProblems(site('domain', 'corp.example', []), others).noFields,
    true,
  );
});

await test('the agent can read Trivium’s settings but never change which site gets a sign-in', () => {
  const settings = join(triviumDir, 'settings.json');
  const blocked = {
    action: 'deny',
    reason:
      "Blocked: Trivium's settings say which site gets each saved sign-in, so only the user changes them, in Settings.",
  };
  for (const mode of ['ask', 'auto', 'bypass'] as const) {
    assert.deepEqual(
      decide(mode, 'edit', {path: settings}, '/p', noApprovals()),
      blocked,
    );
    assert.deepEqual(
      decide(mode, 'write', {path: settings}, '/p', noApprovals()),
      blocked,
    );
    assert.deepEqual(
      decide(
        mode,
        'bash',
        {command: `sed -i s/a/b/ ~/.trivium/settings.json`},
        '/p',
        noApprovals(),
      ),
      blocked,
    );
  }
  assert.equal(
    decide('bypass', 'read', {path: settings}, '/p', noApprovals()).action,
    'allow',
  );
  assert.equal(
    decide(
      'bypass',
      'bash',
      {command: 'cat ~/.trivium/settings.json'},
      '/p',
      noApprovals(),
    ).action,
    'allow',
  );
  assert.equal(
    changesTriviumSettings(
      String.raw`Set-Content C:\Users\ada\.trivium\settings.json x`,
      String.raw`C:\Users\ada\.trivium`,
    ),
    true,
  );
  assert.equal(isTriviumSettings(join(triviumDir, 'other.json')), false);
});
