import type {
  ExtensionAPI,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';
import type {BrowserTab} from '../shared/protocol.ts';
import type {BrowserManager} from './browser.ts';
import {matchesSite, type CredentialStore} from './credentials.ts';
import {
  describeSnapshot,
  type PageSnapshot,
  type SnapNode,
} from './browser-snapshot.ts';

/** How much of a page the tool shows after an action, and when asked for a snapshot. */
const AFTER_ACTION = 12_000;
const SNAPSHOT = 40_000;

const parameters = Type.Object({
  action: Type.Union(
    [
      Type.Literal('tabs'),
      Type.Literal('open'),
      Type.Literal('navigate'),
      Type.Literal('back'),
      Type.Literal('forward'),
      Type.Literal('reload'),
      Type.Literal('close'),
      Type.Literal('snapshot'),
      Type.Literal('screenshot'),
      Type.Literal('click'),
      Type.Literal('type'),
      Type.Literal('press'),
      Type.Literal('select'),
      Type.Literal('hover'),
      Type.Literal('scroll'),
      Type.Literal('wait_for'),
      Type.Literal('console'),
      Type.Literal('network'),
      Type.Literal('evaluate'),
      Type.Literal('resize'),
    ],
    {
      description:
        "What to do. Each action's parameters are described with them.",
    },
  ),
  tab: Type.Optional(
    Type.String({
      description:
        'The tab to act in, by the id `tabs` lists. Defaults to the tab last used.',
    }),
  ),
  url: Type.Optional(
    Type.String({
      description:
        'open, navigate: the address, such as http://localhost:5173/login.',
    }),
  ),
  ref: Type.Optional(
    Type.String({
      description:
        "click, type, select, hover, scroll, screenshot: an element's ref from the latest snapshot, such as e12.",
    }),
  ),
  x: Type.Optional(
    Type.Number({
      description:
        "click, hover, scroll: a point in CSS pixels from the viewport's left, when there is no ref. Screenshots are taken at this scale.",
    }),
  ),
  y: Type.Optional(
    Type.Number({
      description:
        "click, hover, scroll: a point in CSS pixels from the viewport's top.",
    }),
  ),
  text: Type.Optional(
    Type.String({
      description:
        'type: the text to type. wait_for: the text to wait for the page to show.',
    }),
  ),
  clear: Type.Optional(
    Type.Boolean({
      description:
        'type: replace what the field holds (default true); false adds to it.',
    }),
  ),
  submit: Type.Optional(
    Type.Boolean({description: 'type: press Enter after typing.'}),
  ),
  double: Type.Optional(Type.Boolean({description: 'click: double-click.'})),
  button: Type.Optional(
    Type.Union(
      [Type.Literal('left'), Type.Literal('right'), Type.Literal('middle')],
      {description: 'click: the mouse button (default left).'},
    ),
  ),
  key: Type.Optional(
    Type.String({
      description:
        'press: a key or combination, such as Enter, Escape, Tab, ArrowDown, Control+A or Shift+Tab.',
    }),
  ),
  values: Type.Optional(
    Type.Array(Type.String(), {
      description:
        'select: the options to choose in a <select>, by value or by the text shown.',
    }),
  ),
  direction: Type.Optional(
    Type.Union(
      [
        Type.Literal('down'),
        Type.Literal('up'),
        Type.Literal('left'),
        Type.Literal('right'),
      ],
      {description: 'scroll: which way (default down).'},
    ),
  ),
  amount: Type.Optional(
    Type.Number({description: 'scroll: how far in pixels (default 600).'}),
  ),
  gone: Type.Optional(
    Type.String({
      description:
        'wait_for: a text to wait for the page to stop showing, such as Loading…',
    }),
  ),
  timeout: Type.Optional(
    Type.Number({
      description: 'wait_for: seconds to wait at most (default 10, up to 60).',
    }),
  ),
  full: Type.Optional(
    Type.Boolean({
      description:
        'screenshot: the whole page rather than what the viewport shows.',
    }),
  ),
  limit: Type.Optional(
    Type.Number({
      description:
        'console, network: how many of the latest lines (default 50).',
    }),
  ),
  filter: Type.Optional(
    Type.String({
      description: 'network: only requests whose address contains this.',
    }),
  ),
  expression: Type.Optional(
    Type.String({
      description:
        'evaluate: JavaScript run in the page, an expression or a function; its result comes back as JSON.',
    }),
  ),
  width: Type.Optional(
    Type.Number({
      description:
        "resize: the viewport's width in CSS pixels, such as 390 for a phone. Leave out width and height to go back to the panel's size.",
    }),
  ),
  height: Type.Optional(
    Type.Number({description: "resize: the viewport's height in CSS pixels."}),
  ),
});

type Params = {
  action: string;
  tab?: string;
  url?: string;
  ref?: string;
  x?: number;
  y?: number;
  text?: string;
  clear?: boolean;
  submit?: boolean;
  double?: boolean;
  button?: 'left' | 'right' | 'middle';
  key?: string;
  values?: string[];
  direction?: 'down' | 'up' | 'left' | 'right';
  amount?: number;
  gone?: string;
  timeout?: number;
  full?: boolean;
  limit?: number;
  filter?: string;
  expression?: string;
  width?: number;
  height?: number;
};

type Content =
  | {type: 'text'; text: string}
  | {type: 'image'; data: string; mimeType: string};

function tabLine(tab: BrowserTab, current: string | undefined): string {
  const state = [
    tab.id === current ? 'current' : '',
    tab.loading ? 'loading' : '',
    tab.error ? `failed: ${tab.error}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return `- ${tab.id}: ${tab.title || '(no title)'} — ${tab.url}${state ? ` [${state}]` : ''}`;
}

function target(
  params: Params,
): {ref: string} | {x: number; y: number} | undefined {
  if (params.ref) {
    return {ref: params.ref};
  }
  if (params.x !== undefined && params.y !== undefined) {
    return {x: params.x, y: params.y};
  }
  return undefined;
}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined || value === '') {
    throw new Error(`This action needs ${what}.`);
  }
  return value;
}

/**
 * Runs one browser action in a session's tabs and says what happened. Actions that change the page end with what it
 * shows now, so the agent needs no separate snapshot to go on.
 */
export async function runBrowserAction(
  browser: BrowserManager,
  session: string,
  params: Params,
  options: {
    images: boolean;
    signal?: AbortSignal;
    credentials?: CredentialStore;
  },
): Promise<Content[]> {
  const credentials = options.credentials;
  if (!credentials) {
    return runAction(browser, session, params, options);
  }
  // What a page shows, its console and network, and a script's result can all hold a value typed from a sign-in.
  try {
    const content = await runAction(browser, session, params, options);
    return content.map(part =>
      part.type === 'text'
        ? {type: 'text', text: credentials.redact(part.text)}
        : part,
    );
  } catch (error) {
    throw new Error(
      credentials.redact(
        error instanceof Error ? error.message : String(error),
      ),
    );
  }
}

async function runAction(
  browser: BrowserManager,
  session: string,
  params: Params,
  options: {
    images: boolean;
    signal?: AbortSignal;
    credentials?: CredentialStore;
  },
): Promise<Content[]> {
  const {action, signal} = {...params, signal: options.signal};
  const credentials = options.credentials;
  if (action === 'tabs') {
    const tabs = browser.tabsOf(session);
    const current = browser.agentTab(session)?.id;
    return [
      {
        type: 'text',
        text: tabs.length
          ? `Browser tabs:\n${tabs.map(tab => tabLine(tab, current)).join('\n')}`
          : 'No Browser tab is open. Use open with a url.',
      },
    ];
  }
  if (action === 'open') {
    const opened = await browser.openForAgent(
      session,
      params.url ?? 'about:blank',
      signal,
    );
    browser.busy(opened.id, true);
    try {
      return await withPage(
        browser,
        credentials,
        opened.id,
        opened.error
          ? `Opened tab ${opened.id}, but the page didn't load: ${opened.error}`
          : `Opened tab ${opened.id}.`,
      );
    } finally {
      browser.busy(opened.id, false);
    }
  }

  let tab = browser.agentTab(session, params.tab);
  if (!tab) {
    if (action !== 'navigate' || !params.url) {
      throw new Error('No Browser tab is open. Use open with a url first.');
    }
    tab = await browser.openForAgent(session, 'about:blank', signal);
  }
  const id = tab.id;
  if (action === 'close') {
    browser.close(id);
    return [{type: 'text', text: `Closed tab ${id}.`}];
  }
  if (action === 'console') {
    const lines = browser.consoleOf(id, params.limit ?? 50);
    return [
      {
        type: 'text',
        text: lines.length
          ? lines.join('\n')
          : 'The page has written nothing to the console.',
      },
    ];
  }
  if (action === 'network') {
    const lines = browser.networkOf(id, params.limit ?? 50, params.filter);
    return [
      {
        type: 'text',
        text: lines.length
          ? lines.join('\n')
          : params.filter
            ? `No request to an address with "${params.filter}".`
            : 'No requests yet.',
      },
    ];
  }

  browser.busy(id, true);
  try {
    switch (action) {
      case 'navigate': {
        const failed = await browser.navigate(
          id,
          need(params.url, 'a url'),
          signal,
        );
        return withPage(
          browser,
          credentials,
          id,
          failed
            ? `Couldn't load ${params.url}: ${failed}`
            : `Loaded ${params.url}.`,
        );
      }
      case 'back':
      case 'forward':
      case 'reload':
        await browser.history(id, action, signal);
        return withPage(
          browser,
          credentials,
          id,
          action === 'reload' ? 'Reloaded.' : `Went ${action}.`,
        );
      case 'snapshot':
        return [
          {
            type: 'text',
            text: `Tab ${id}\n${describeSnapshot(await browser.snapshot(id), SNAPSHOT)}`,
          },
        ];
      case 'screenshot': {
        if (!options.images) {
          return [
            {
              type: 'text',
              text: "The model in use can't read images, so no screenshot was taken. Use snapshot to read the page instead.",
            },
          ];
        }
        const shot = await browser.screenshot(id, {
          full: params.full,
          ref: params.ref,
        });
        return [
          {type: 'image', data: shot.data, mimeType: shot.mimeType},
          {
            type: 'text',
            text: `Screenshot of tab ${id}, ${shot.width}×${shot.height} CSS pixels.${params.full || params.ref ? '' : ' Its coordinates are the ones click and hover take.'}`,
          },
        ];
      }
      case 'click': {
        const what = await browser.click(
          id,
          need(target(params), 'a ref, or x and y'),
          {double: params.double, button: params.button},
        );
        await browser.settle(id, signal);
        return withPage(browser, credentials, id, `Clicked ${what}.`);
      }
      case 'hover': {
        const what = await browser.hover(
          id,
          need(target(params), 'a ref, or x and y'),
        );
        await browser.settle(id, signal);
        return withPage(browser, credentials, id, `Hovered over ${what}.`);
      }
      case 'type': {
        // Empty text empties the field.
        if (params.text === undefined) {
          throw new Error('This action needs text.');
        }
        const text = params.text;
        const ref = need(params.ref, 'the ref of a field');
        const key = credentialKey(text);
        if (key !== undefined) {
          return typeCredential(browser, credentials, tab.url, id, ref, key, {
            submit: Boolean(params.submit),
            signal,
          });
        }
        await browser.type(id, ref, text, {
          clear: params.clear !== false,
          submit: Boolean(params.submit),
        });
        await browser.settle(id, signal);
        return withPage(
          browser,
          credentials,
          id,
          `Typed into ${ref}${params.submit ? ' and pressed Enter' : ''}.`,
        );
      }
      case 'press':
        await browser.press(id, need(params.key, 'a key'));
        await browser.settle(id, signal);
        return withPage(browser, credentials, id, `Pressed ${params.key}.`);
      case 'select': {
        const chosen = await browser.select(
          id,
          need(params.ref, 'the ref of a <select>'),
          need(params.values, 'values'),
        );
        await browser.settle(id, signal);
        return withPage(
          browser,
          credentials,
          id,
          `Chose ${chosen.map(value => `"${value}"`).join(', ') || 'nothing'} in ${params.ref}.`,
        );
      }
      case 'scroll': {
        const amount = params.amount ?? 600;
        const direction = params.direction ?? 'down';
        const dx =
          direction === 'left' ? -amount : direction === 'right' ? amount : 0;
        const dy =
          direction === 'up' ? -amount : direction === 'down' ? amount : 0;
        await browser.scroll(id, target(params), dx, dy);
        return withPage(
          browser,
          credentials,
          id,
          `Scrolled ${direction} ${amount}px.`,
        );
      }
      case 'wait_for': {
        if (params.text === undefined && params.gone === undefined) {
          throw new Error('wait_for needs text to wait for, or gone.');
        }
        const seconds = Math.min(Math.max(params.timeout ?? 10, 0.5), 60);
        const met = await browser.waitFor(
          id,
          {text: params.text, gone: params.gone},
          seconds * 1000,
          signal,
        );
        const wanted = [
          params.text !== undefined ? `"${params.text}" to show` : '',
          params.gone !== undefined ? `"${params.gone}" to go` : '',
        ]
          .filter(Boolean)
          .join(' and ');
        if (!met) {
          throw new Error(
            `Waited ${seconds}s for ${wanted}, but it didn't happen.`,
          );
        }
        return withPage(browser, credentials, id, `Waited for ${wanted}.`);
      }
      case 'evaluate':
        return [
          {
            type: 'text',
            text: clip(
              await browser.evaluate(
                id,
                need(params.expression, 'an expression'),
              ),
              20_000,
            ),
          },
        ];
      case 'resize': {
        const size =
          params.width && params.height
            ? {
                width: Math.round(params.width),
                height: Math.round(params.height),
              }
            : undefined;
        if ((params.width || params.height) && !size) {
          throw new Error(
            "resize needs both width and height, or neither to go back to the panel's size.",
          );
        }
        await browser.resize(id, size);
        return withPage(
          browser,
          credentials,
          id,
          size
            ? `The page is laid out at ${size.width}×${size.height} now.`
            : "The page is laid out at the panel's size again.",
        );
      }
      default:
        throw new Error(`Unknown action ${action}.`);
    }
  } finally {
    browser.busy(id, false);
  }
}

function clip(text: string, limit: number): string {
  return text.length > limit
    ? `${text.slice(0, limit)}\n[cut at ${limit} characters]`
    : text;
}

/** A saved sign-in's value, asked for as the whole text of a `type` action. */
const CREDENTIAL = /^\{\{credential:([^{}]+)\}\}$/;

/** The key a `type` action's text asks for, or undefined for text to type as it is. */
export function credentialKey(text: string): string | undefined {
  const key = CREDENTIAL.exec(text)?.[1]?.trim();
  if (key !== undefined) {
    return key;
  }
  if (text.includes('{{credential:')) {
    throw new Error(
      'A saved sign-in goes in on its own: give {{credential:KEY}} as the whole text.',
    );
  }
  return undefined;
}

/** Types a saved sign-in's value, read again first so a change made elsewhere applies, and never shows it. */
async function typeCredential(
  browser: BrowserManager,
  credentials: CredentialStore | undefined,
  url: string,
  id: string,
  ref: string,
  key: string,
  options: {submit: boolean; signal?: AbortSignal},
): Promise<Content[]> {
  await credentials?.refresh();
  const field = credentials
    ?.fieldsFor(url)
    .find(candidate => candidate.key === key);
  const value = field && credentials?.value(field.variable);
  if (!field || !value) {
    throw new Error(
      `The user saved no ${key} for this page. Ask them to sign in in the Browser tab, or to add it in Settings → Code.`,
    );
  }
  await browser.typeSecret(id, ref, value, {
    allowed: page => matchesSite(page, field.site),
    secret: field.secret,
    submit: options.submit,
  });
  await browser.settle(id, options.signal);
  return withPage(
    browser,
    credentials,
    id,
    `Typed the saved ${key} into ${ref}${options.submit ? ' and pressed Enter' : ''}.`,
  );
}

/**
 * On a sign-in form of a site the user saved, names the keys it can fill and how; nowhere else, so pages that need no
 * sign-in, which are most, cost nothing.
 */
function signInNote(
  credentials: CredentialStore | undefined,
  page: PageSnapshot,
): string {
  if (!credentials || !hasSignInField(page.tree)) {
    return '';
  }
  const fields = credentials.fieldsFor(page.url);
  if (fields.length === 0) {
    return '';
  }
  const keys = fields
    .map(field => (field.secret ? `${field.key} (secret)` : field.key))
    .join(', ');
  return `

Saved sign-in: ${keys}. To fill a field, type {{credential:KEY}} as its whole text; you never see the value.`;
}

function hasSignInField(nodes: SnapNode[]): boolean {
  return nodes.some(
    node => node.signIn === true || hasSignInField(node.children ?? []),
  );
}

/** What an action did, then the page as it is now. */
async function withPage(
  browser: BrowserManager,
  credentials: CredentialStore | undefined,
  id: string,
  said: string,
): Promise<Content[]> {
  try {
    const page = await browser.snapshot(id);
    return [
      {
        type: 'text',
        text: `${said}\n\n${describeSnapshot(page, AFTER_ACTION)}${signInNote(credentials, page)}`,
      },
    ];
  } catch (error) {
    return [
      {
        type: 'text',
        text: `${said}\n\n(Couldn't read the page: ${(error as Error).message})`,
      },
    ];
  }
}

/**
 * The agent's way to the Browser tab in Code's side panel: a real browser the user watches, for checking a change in
 * the running app, end-to-end testing, and reading pages. It acts with real mouse and keyboard input.
 */
export function browserTool(
  browser: () => BrowserManager | undefined,
  sessionPath: () => string,
  credentials?: CredentialStore,
) {
  return (pi: ExtensionAPI) => {
    const tool: ToolDefinition<typeof parameters> = {
      name: 'browser',
      label: 'Browser',
      description:
        "Drives the browser in Trivium's side panel, where the user watches: open pages, read them, click, type, press keys, choose options, scroll, wait, take screenshots, read the console and network, and run JavaScript. " +
        'Use it for end-to-end tests, to check a change in the running app, and for any web page you need to see or use. Pages keep their sign-ins between sessions.\n' +
        'How to work: open (or navigate) to an address; read the snapshot that comes back, where each element you can use has a ref such as e12; act by ref with click, type, select or press; ' +
        'every action returns the page as it is afterwards. Refs from an older snapshot may be gone after the page changes; take a new snapshot then. ' +
        'Use screenshot when the look or layout matters, wait_for when the page loads something after an action, console and network when something fails. ' +
        "It opens http and https pages only; serve local files with the app's dev server.",
      promptSnippet:
        "browser: drive the browser in Trivium's side panel for e2e tests, UI checks and web pages",
      promptGuidelines: [
        "For end-to-end tests, UI checks and any web page you need to open, use the browser tool. It drives the browser in Trivium's side panel, which the user watches. Don't start Chrome, Edge, Firefox, a headed Playwright, Puppeteer or Cypress browser of your own, or open pages with the system's browser. Headless test suites the project already has, such as `npx playwright test`, still run through the shell.",
      ],
      parameters,
      executionMode: 'sequential',
      async execute(_id, params, signal, _onUpdate, ctx) {
        const manager = browser();
        if (!manager) {
          throw new Error("The browser isn't available here.");
        }
        const images = Boolean(ctx?.model?.input?.includes('image'));
        const content = await runBrowserAction(manager, sessionPath(), params, {
          images,
          signal,
          credentials,
        });
        return {content, details: undefined};
      },
    };
    pi.registerTool(tool as ToolDefinition<any, any>);
  };
}
