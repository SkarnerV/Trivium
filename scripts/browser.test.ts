import assert from 'node:assert/strict';
import test from 'node:test';
import type {BrowserTab} from '../src/shared/protocol.ts';
import {
  browserUrl,
  heldModifiers,
  isLocalUrl,
  opensBrowser,
  parseKey,
} from '../src/main/browser-input.ts';
import {
  describeSnapshot,
  formatSnapshot,
  nodeLine,
  pageScript,
  type PageSnapshot,
} from '../src/main/browser-snapshot.ts';
import {runBrowserAction} from '../src/main/browser-tool.ts';
import {CredentialStore} from '../src/main/credentials.ts';
import type {BrowserManager} from '../src/main/browser.ts';
import {decide, noApprovals} from '../src/main/permission-gate.ts';
import {
  browserTabKey,
  pageName,
  panelKeys,
  withClosed,
  withoutClosed,
} from '../src/renderer/panels.ts';

test('keys parse as the DevTools protocol sends them', () => {
  assert.deepEqual(parseKey('Enter'), {
    key: 'Enter',
    code: 'Enter',
    keyCode: 13,
    modifiers: 0,
    text: '\r',
  });
  assert.deepEqual(parseKey('escape'), {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    modifiers: 0,
  });
  assert.deepEqual(parseKey('a'), {
    key: 'a',
    code: 'KeyA',
    keyCode: 65,
    modifiers: 0,
    text: 'a',
  });
  assert.deepEqual(parseKey('Shift+a'), {
    key: 'A',
    code: 'KeyA',
    keyCode: 65,
    modifiers: 8,
    text: 'A',
  });
  // A shortcut types nothing; Ctrl+A also selects all, which Chromium doesn't do for a synthetic key on its own.
  assert.deepEqual(parseKey('Control+A'), {
    key: 'a',
    code: 'KeyA',
    keyCode: 65,
    modifiers: 2,
    commands: ['selectAll'],
  });
  assert.equal(parseKey('Meta+a').commands?.[0], 'selectAll');
  assert.equal(parseKey('Control+Shift+a').commands, undefined);
  assert.deepEqual(parseKey('Shift+Tab'), {
    key: 'Tab',
    code: 'Tab',
    keyCode: 9,
    modifiers: 8,
  });
  assert.equal(parseKey('Control++').key, '+');
  assert.equal(parseKey('F5').keyCode, 116);
  assert.deepEqual(
    heldModifiers(parseKey('Control+Alt+Shift+x').modifiers).map(
      modifier => modifier.key,
    ),
    ['Control', 'Alt', 'Shift'],
  );
  assert.throws(() => parseKey('Hyper+a'), /Unknown modifier "Hyper"/);
  assert.throws(() => parseKey('Enterr'), /Unknown key "Enterr"/);
});

test('the browser opens http and https pages, with the scheme added the way people leave it out', () => {
  assert.equal(browserUrl('localhost:5173'), 'http://localhost:5173/');
  assert.equal(
    browserUrl('127.0.0.1:8080/login'),
    'http://127.0.0.1:8080/login',
  );
  assert.equal(browserUrl('app.localhost:3000'), 'http://app.localhost:3000/');
  assert.equal(browserUrl('example.com/docs'), 'https://example.com/docs');
  assert.equal(browserUrl('http://example.com'), 'http://example.com/');
  assert.equal(browserUrl(' about:blank '), 'about:blank');
  assert.throws(
    () => browserUrl('file:///etc/passwd'),
    /http and https pages only, not file:/,
  );
  assert.throws(() => browserUrl('javascript:alert(1)'), /not javascript:/);
  assert.throws(() => browserUrl('sign in'), /isn't an address/);
  assert.throws(() => browserUrl('README'), /isn't an address/);
  assert.throws(() => browserUrl(''), /Give an address/);
  assert.equal(isLocalUrl('http://localhost:5173/'), true);
  assert.equal(isLocalUrl('http://[::1]:8080/'), true);
  assert.equal(isLocalUrl('http://app.localhost/'), true);
  assert.equal(isLocalUrl('https://example.com/'), false);
  assert.equal(isLocalUrl('http://localhost.example.com/'), false);
});

test('a command that opens a browser of its own is told apart from one that runs tests or mentions one', () => {
  for (const command of [
    'npx playwright open http://localhost:5173',
    'npx playwright codegen localhost:3000',
    'npx playwright test --headed',
    'npx playwright test --ui',
    'npx cypress open',
    'start https://example.com',
    'start "" "http://localhost:5173"',
    'Start-Process http://localhost:5173',
    'Start-Process -FilePath https://example.com',
    'xdg-open http://localhost:8080',
    "open -a 'Google Chrome' http://localhost:3000",
    'npm run build && chrome http://localhost:4173',
    '& "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --new-window http://localhost',
    'msedge.exe http://localhost:5173',
    'node server.js --remote-debugging-port=9222',
  ]) {
    assert.equal(opensBrowser(command), true, command);
  }
  for (const command of [
    'npx playwright test',
    'npx playwright test tests/login.spec.ts --reporter=line',
    'npm run dev',
    'grep -r chrome src',
    'echo firefox',
    'git log --grep=chrome',
    'start npm run dev',
    'curl http://localhost:5173',
    'npx playwright install chromium',
  ]) {
    assert.equal(opensBrowser(command), false, command);
  }
});

test('a snapshot reads as indented lines with refs and state', () => {
  assert.equal(
    nodeLine({role: 'button', name: 'Sign in', ref: 'e7'}),
    'button "Sign in" [ref=e7]',
  );
  assert.equal(
    nodeLine({
      role: 'checkbox',
      name: 'Remember me',
      ref: 'e5',
      checked: false,
    }),
    'checkbox "Remember me" [ref=e5, unchecked]',
  );
  assert.equal(
    nodeLine({
      role: 'textbox',
      name: 'Email',
      ref: 'e2',
      value: 'ada@example.com',
      focused: true,
    }),
    'textbox "Email" [ref=e2, focused]: "ada@example.com"',
  );
  assert.equal(
    nodeLine({role: 'link', name: 'Docs', ref: 'e1', url: '/docs'}),
    'link "Docs" [ref=e1] -> /docs',
  );
  assert.equal(
    nodeLine({role: 'heading', name: 'Welcome', level: 2}),
    'heading "Welcome" [level=2]',
  );
  assert.equal(nodeLine({role: 'text', name: 'Hello'}), 'text: Hello');
  assert.equal(
    nodeLine({
      role: 'iframe',
      url: 'https://pay.example',
      note: "another site's frame",
    }),
    "iframe -> https://pay.example (another site's frame)",
  );
  const tree = [
    {
      role: 'navigation',
      children: [{role: 'link', name: 'Home', ref: 'e1', url: '/'}],
    },
    {role: 'button', name: 'Go', ref: 'e2', disabled: true},
  ];
  assert.deepEqual(formatSnapshot(tree), {
    text: '- navigation\n  - link "Home" [ref=e1] -> /\n- button "Go" [ref=e2, disabled]',
    cut: false,
  });
  // Cut at a whole line, and said so.
  assert.deepEqual(formatSnapshot(tree, 20), {text: '- navigation', cut: true});
  const page: PageSnapshot = {
    url: 'http://localhost:5173/',
    title: 'Shop',
    tree,
    next: 3,
    scroll: {
      x: 0,
      y: 0,
      width: 600,
      height: 800,
      pageWidth: 600,
      pageHeight: 1730,
    },
  };
  assert.match(
    describeSnapshot(page),
    /^Page: Shop\nURL: http:\/\/localhost:5173\/\nViewport 600×800, scrolled to 0 of 1730 \(930px more below\)\n\n- navigation/,
  );
  assert.match(describeSnapshot(page, 20), /\[Snapshot cut at 20 characters/);
  // The script installs itself numbering refs from where the tab's last document stopped.
  assert.match(pageScript(42), /\)\(42\)$/);
  assert.match(pageScript(0), /\)\(1\)$/);
});

/** A stand-in for the manager: one session's tabs, and the calls the tool made. */
function fakeBrowser(tabs: BrowserTab[] = []) {
  const calls: string[] = [];
  const page: PageSnapshot = {
    url: 'http://localhost:5173/',
    title: 'Shop',
    tree: [{role: 'button', name: 'Buy', ref: 'e1'}],
    next: 2,
    scroll: {
      x: 0,
      y: 0,
      width: 600,
      height: 800,
      pageWidth: 600,
      pageHeight: 800,
    },
  };
  const tab = (id: string): BrowserTab => ({
    id,
    session: 's',
    url: 'about:blank',
    title: '',
    loading: false,
    canGoBack: false,
    canGoForward: false,
    agent: false,
  });
  const browser = {
    tabsOf: () => tabs,
    agentTab: (_session: string, id?: string) =>
      id ? tabs.find(each => each.id === id) : tabs.at(-1),
    openForAgent: async (_session: string, url: string) => {
      calls.push(`open ${url}`);
      const made = {...tab(`t${tabs.length + 1}`), url};
      tabs.push(made);
      return made;
    },
    busy: (id: string, on: boolean) => calls.push(`busy ${id} ${on}`),
    navigate: async (id: string, url: string) => {
      calls.push(`navigate ${id} ${url}`);
      return url.includes('5799') ? 'ERR_CONNECTION_REFUSED' : undefined;
    },
    snapshot: async () => page,
    screenshot: async () => ({
      data: 'abc',
      mimeType: 'image/jpeg',
      width: 600,
      height: 800,
    }),
    click: async (id: string, target: object) => {
      calls.push(`click ${id} ${JSON.stringify(target)}`);
      return '<button> "Buy"';
    },
    settle: async () => {},
    typeSecret: (
      id: string,
      ref: string,
      text: string,
      options: {
        allowed: (url: string) => boolean;
        secret: boolean;
        submit: boolean;
      },
    ) => {
      const here = tabs.find(each => each.id === id)?.url ?? '';
      calls.push(
        `typeSecret ${id} ${ref} ${text} secret=${options.secret} submit=${options.submit} here=${options.allowed(here)} elsewhere=${options.allowed('https://example.com/')}`,
      );
      return Promise.resolve();
    },
    evaluate: () => Promise.resolve(JSON.stringify('correct horse')),
    consoleOf: () => [],
    close: (id: string) => calls.push(`close ${id}`),
  };
  return {browser: browser as unknown as BrowserManager, calls, tabs};
}

test('the browser tool opens a tab when there is none, acts in the current one and reads the page after', async () => {
  const {browser, calls} = fakeBrowser();
  await assert.rejects(
    runBrowserAction(
      browser,
      's',
      {action: 'click', ref: 'e1'},
      {images: true},
    ),
    /No Browser tab is open/,
  );
  const loaded = await runBrowserAction(
    browser,
    's',
    {action: 'navigate', url: 'localhost:5173'},
    {images: true},
  );
  assert.deepEqual(calls.slice(0, 2), ['open about:blank', 'busy t1 true']);
  assert.match(
    (loaded[0] as {text: string}).text,
    /^Loaded localhost:5173\.\n\nPage: Shop\n[\s\S]*button "Buy" \[ref=e1\]/,
  );
  const clicked = await runBrowserAction(
    browser,
    's',
    {action: 'click', ref: 'e1'},
    {images: true},
  );
  assert.match(
    (clicked[0] as {text: string}).text,
    /^Clicked <button> "Buy"\./,
  );
  assert.ok(calls.includes('click t1 {"ref":"e1"}'));
  // Every action lets go of the tab when it is done.
  assert.equal(
    calls.filter(call => call.endsWith('true')).length,
    calls.filter(call => call.endsWith('false')).length,
  );
  const failed = await runBrowserAction(
    browser,
    's',
    {action: 'navigate', url: 'localhost:5799'},
    {images: true},
  );
  assert.match(
    (failed[0] as {text: string}).text,
    /^Couldn't load localhost:5799: ERR_CONNECTION_REFUSED/,
  );
  await assert.rejects(
    runBrowserAction(browser, 's', {action: 'click'}, {images: true}),
    /needs a ref, or x and y/,
  );
  await assert.rejects(
    runBrowserAction(browser, 's', {action: 'wait_for'}, {images: true}),
    /needs text to wait for, or gone/,
  );
});

test('a screenshot goes to a model that reads images; another is told to read the snapshot', async () => {
  const {browser} = fakeBrowser([
    {
      id: 't1',
      session: 's',
      url: 'http://localhost:5173/',
      title: 'Shop',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      agent: false,
    },
  ]);
  const seen = await runBrowserAction(
    browser,
    's',
    {action: 'screenshot'},
    {images: true},
  );
  assert.deepEqual(seen[0], {
    type: 'image',
    data: 'abc',
    mimeType: 'image/jpeg',
  });
  assert.match(
    (seen[1] as {text: string}).text,
    /600×800 CSS pixels\. Its coordinates are the ones click and hover take\./,
  );
  const blind = await runBrowserAction(
    browser,
    's',
    {action: 'screenshot'},
    {images: false},
  );
  assert.equal(blind.length, 1);
  assert.match(
    (blind[0] as {text: string}).text,
    /can't read images.*Use snapshot/,
  );
  const listed = await runBrowserAction(
    browser,
    's',
    {action: 'tabs'},
    {images: false},
  );
  assert.equal(
    (listed[0] as {text: string}).text,
    'Browser tabs:\n- t1: Shop — http://localhost:5173/ [current]',
  );
});

/** The text of a tool result's first part. */
function firstText(content: Awaited<ReturnType<typeof runBrowserAction>>) {
  const [part] = content;
  assert.ok(part?.type === 'text');
  return part.text;
}

await test('the browser tool fills a saved sign-in only on its site and never shows its value', async () => {
  const {browser, calls} = fakeBrowser([
    {
      id: 't1',
      session: 's',
      url: 'http://localhost:5173/login',
      title: 'Shop',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      agent: false,
    },
  ]);
  const credentials = new CredentialStore({
    SHOP_USER: 'ada@example.com',
    SHOP_PASS: 'correct horse',
  });
  credentials.capture([
    {
      match: 'domain',
      pattern: 'localhost:5173',
      fields: [
        {key: 'username', variable: 'SHOP_USER', secret: false},
        {key: 'password', variable: 'SHOP_PASS', secret: true},
      ],
    },
  ]);
  const options = {images: false, credentials};

  // A page of the site with no sign-in form says nothing about it.
  const plain = await runBrowserAction(
    browser,
    's',
    {action: 'click', ref: 'e1'},
    options,
  );
  assert.doesNotMatch(firstText(plain), /Saved sign-in/);

  // Its sign-in form names the keys only, and how to fill them.
  // The fake hands back the same page each time.
  const page = await browser.snapshot('t1');
  page.tree.push({role: 'textbox', name: 'Password', ref: 'e2', signIn: true});
  const form = await runBrowserAction(
    browser,
    's',
    {action: 'click', ref: 'e1'},
    options,
  );
  assert.match(
    firstText(form),
    /Saved sign-in: username, password \(secret\)\. To fill a field, type \{\{credential:KEY\}\} as its whole text; you never see the value\.$/,
  );
  assert.doesNotMatch(firstText(form), /correct horse|ada@example/);

  const filled = await runBrowserAction(
    browser,
    's',
    {action: 'type', ref: 'e2', text: '{{credential:password}}', submit: true},
    options,
  );
  assert.match(
    firstText(filled),
    /^Typed the saved password into e2 and pressed Enter\./,
  );
  assert.ok(
    calls.includes(
      'typeSecret t1 e2 correct horse secret=true submit=true here=true elsewhere=false',
    ),
  );

  // A script's result holding a value comes back without it.
  const evaluated = await runBrowserAction(
    browser,
    's',
    {action: 'evaluate', expression: 'document.forms[0].password.value'},
    options,
  );
  assert.equal(firstText(evaluated), '"[credential]"');

  await assert.rejects(
    runBrowserAction(
      browser,
      's',
      {action: 'type', ref: 'e2', text: '{{credential:password}}'},
      {images: false},
    ),
    /saved no password for this page/,
  );
  await assert.rejects(
    runBrowserAction(
      browser,
      's',
      {action: 'type', ref: 'e2', text: 'me {{credential:password}}'},
      options,
    ),
    /give \{\{credential:KEY\}\} as the whole text/,
  );
});

test('the gate opens local pages at once and asks about other sites and page scripts where commands are asked about', () => {
  const ask = (
    mode: 'ask' | 'edits' | 'auto' | 'bypass',
    input: Record<string, unknown>,
  ) => decide(mode, 'browser', input, '/p', noApprovals());
  assert.deepEqual(ask('ask', {action: 'open', url: 'localhost:5173'}), {
    action: 'allow',
  });
  assert.deepEqual(ask('ask', {action: 'click', ref: 'e1'}), {action: 'allow'});
  assert.deepEqual(ask('ask', {action: 'type', ref: 'e1', text: 'hi'}), {
    action: 'allow',
  });
  assert.deepEqual(
    ask('ask', {action: 'navigate', url: 'https://example.com/a'}),
    {
      action: 'ask',
      title: 'Open this page in the browser?\n\nhttps://example.com/a',
      remember: {kind: 'command', prefix: 'browser example.com'},
    },
  );
  assert.equal(
    ask('edits', {action: 'evaluate', expression: 'document.title'}).action,
    'ask',
  );
  assert.deepEqual(
    ask('auto', {action: 'navigate', url: 'https://example.com'}),
    {action: 'allow'},
  );
  assert.deepEqual(ask('bypass', {action: 'evaluate', expression: '1'}), {
    action: 'allow',
  });
  assert.deepEqual(
    ask('edits', {
      action: 'type',
      ref: 'e2',
      text: '{{credential:password}}',
    }),
    {
      action: 'ask',
      title: 'Let the agent fill in your saved sign-in for this page?',
      remember: {kind: 'command', prefix: 'browser credential'},
    },
  );
  assert.deepEqual(
    ask('auto', {
      action: 'type',
      ref: 'e2',
      text: '{{credential:password}}',
    }),
    {action: 'allow'},
  );
  const approved = noApprovals();
  approved.commands.add('browser example.com');
  assert.deepEqual(
    decide(
      'ask',
      'browser',
      {action: 'open', url: 'example.com/b'},
      '/p',
      approved,
    ),
    {action: 'allow'},
  );
  // A browser of the agent's own is asked about even where commands run at once; Bypass asks nothing.
  assert.equal(
    decide(
      'auto',
      'bash',
      {command: 'npx playwright test --headed'},
      '/p',
      noApprovals(),
    ).action,
    'ask',
  );
  assert.match(
    (
      decide(
        'auto',
        'bash',
        {command: 'start https://example.com'},
        '/p',
        noApprovals(),
      ) as {title: string}
    ).title,
    /^Open a browser outside Trivium\?/,
  );
  assert.deepEqual(
    decide(
      'auto',
      'bash',
      {command: 'npx playwright test'},
      '/p',
      noApprovals(),
    ),
    {action: 'allow'},
  );
  assert.deepEqual(
    decide(
      'bypass',
      'bash',
      {command: 'npx playwright open'},
      '/p',
      noApprovals(),
    ),
    {action: 'allow'},
  );
});

test("a session's Browser pages are tabs of their own, closed ones remembered by address", () => {
  assert.deepEqual(panelKeys(['git', 'browser'], [], ['a', 'b']), [
    'git',
    browserTabKey('a'),
    browserTabKey('b'),
  ]);
  assert.deepEqual(panelKeys(['git', 'browser'], []), ['git', 'browser']);
  assert.equal(
    pageName({title: ' Shop ', url: 'http://localhost:5173/'}),
    'Shop',
  );
  assert.equal(
    pageName({title: '', url: 'http://localhost:5173/cart'}),
    'localhost:5173',
  );
  assert.equal(pageName({title: '', url: 'about:blank'}), '');
  const closed = withClosed(
    withClosed([], {kind: 'browser', url: 'http://a/', name: 'A'}),
    {kind: 'file', path: 'x.md', name: 'x.md', web: false},
  );
  assert.deepEqual(
    withClosed(closed, {
      kind: 'browser',
      url: 'http://a/',
      name: 'A again',
    }).map(tab => ('name' in tab ? tab.name : tab.view)),
    ['x.md', 'A again'],
  );
  assert.deepEqual(
    withoutClosed(closed, {kind: 'browser', url: 'http://a/', name: ''}).map(
      tab => ('name' in tab ? tab.name : tab.view),
    ),
    ['x.md'],
  );
});
