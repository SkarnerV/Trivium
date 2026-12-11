import {randomUUID} from 'node:crypto';
import {
  session as electronSession,
  shell,
  webContents as allWebContents,
  type Session,
  type WebContents,
} from 'electron';
import {
  BROWSER_PARTITION,
  type BrowserTab,
  type HostEvent,
} from '../shared/protocol.ts';
import {browserUrl, heldModifiers, parseKey} from './browser-input.ts';
import {pageScript, type PageSnapshot} from './browser-snapshot.ts';

/**
 * The pages in Code's Browser tabs. Main keeps the list: which session each belongs to, its address and title, and
 * what its console and network did. The window draws each one in a <webview> and hands its page over here, where
 * the agent's browser tool drives it through the DevTools protocol, with input a page can't tell from a person's.
 * A page lives until its tab is closed or its session is deleted. When the window reloads, its pages load again
 * at the address they were on.
 */

/** The name of the world the tool's script runs in, apart from the page's own scripts. */
const WORLD = 'trivium-browser';
/** Lines of console output and requests each page keeps. */
const KEEP = 300;
/** How long the agent's mark stays on a tab after its last action. */
const AGENT_MARK_MS = 1500;
/** How long the agent waits for the window to make a page for a tab. */
const ATTACH_MS = 15_000;

interface Request {
  method: string;
  url: string;
  type?: string;
  status?: number;
  failed?: string;
}

interface Tab {
  info: BrowserTab;
  wc?: WebContents;
  /** Where it loads once the window has made its page. */
  pending?: string;
  waiting: {
    resolve: (wc: WebContents) => void;
    reject: (error: Error) => void;
  }[];
  /** The tool's world in the current document, once made. */
  world?: number;
  /** Laid out at a size of the agent's choosing rather than the panel's. */
  emulated?: boolean;
  /** The number the next ref in the tab takes, so a ref from an earlier document never names an element in this one. */
  nextRef: number;
  console: string[];
  requests: Map<string, Request>;
  idle?: NodeJS.Timeout;
}

export interface Shot {
  data: string;
  mimeType: string;
  width: number;
  height: number;
}

type Target = {ref: string} | {x: number; y: number};

const delay = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    work,
    new Promise<T>(
      (_, reject) => (timer = setTimeout(() => reject(new Error(message)), ms)),
    ),
  ]).finally(() => clearTimeout(timer));
}

/** A protocol error's message without Electron's wrapping. */
function cleanError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(message.replace(/^Error: /, ''));
}

/** Electron's user agent, less the Electron and Trivium names some sites refuse. */
function plainUserAgent(agent: string): string {
  return agent.replace(/\s(Electron|trivium|Trivium)\/\S+/g, '');
}

export class BrowserManager {
  private readonly tabs = new Map<string, Tab>();
  /** The tab each session's agent last used. */
  private readonly current = new Map<string, string>();
  private emitting?: NodeJS.Timeout;
  private ses?: Session;

  constructor(
    private readonly options: {
      emit: (event: HostEvent) => void;
      host: () => WebContents | undefined;
    },
  ) {}

  /** The storage the pages share: what they may ask for, and how they say who they are. Call once the app is ready. */
  session(): Session {
    if (this.ses) return this.ses;
    const ses = electronSession.fromPartition(BROWSER_PARTITION);
    // Pages may write to the clipboard; cameras, locations, notifications and the rest are refused.
    ses.setPermissionRequestHandler((_wc, permission, callback) =>
      callback(permission === 'clipboard-sanitized-write'),
    );
    ses.setPermissionCheckHandler(
      (_wc, permission) => permission === 'clipboard-sanitized-write',
    );
    ses.setUserAgent(plainUserAgent(ses.getUserAgent()));
    this.ses = ses;
    return ses;
  }

  list(): BrowserTab[] {
    return [...this.tabs.values()].map(tab => ({...tab.info}));
  }

  tabsOf(session: string): BrowserTab[] {
    return this.list().filter(tab => tab.session === session);
  }

  private emit(): void {
    if (this.emitting) return;
    this.emitting = setTimeout(() => {
      this.emitting = undefined;
      this.options.emit({type: 'browser', tabs: this.list()});
    }, 16);
  }

  /** Opens a page in a new tab of a session. `show` brings it into view, as when the agent opens one. */
  open(session: string, url = 'about:blank', show = false): BrowserTab {
    const address = url === 'about:blank' ? url : browserUrl(url);
    const id = randomUUID();
    const tab: Tab = {
      info: {
        id,
        session,
        url: address,
        title: '',
        loading: address !== 'about:blank',
        canGoBack: false,
        canGoForward: false,
        agent: false,
      },
      pending: address,
      waiting: [],
      nextRef: 1,
      console: [],
      requests: new Map(),
    };
    this.tabs.set(id, tab);
    this.current.set(session, id);
    this.emit();
    if (show) this.options.emit({type: 'browser_show', session, id});
    return {...tab.info};
  }

  /** Takes the page the window made for a tab: it must be a webview of the window's own, on the browser's storage. */
  attach(id: string, webContentsId: number, sender: WebContents): void {
    const tab = this.tabs.get(id);
    if (!tab) throw new Error('That Browser tab is closed.');
    const wc = allWebContents.fromId(webContentsId);
    if (
      !wc ||
      wc.getType() !== 'webview' ||
      wc.hostWebContents !== sender ||
      wc.session !== this.session()
    )
      throw new Error("That isn't a Browser tab's page.");
    if (tab.wc === wc) return;
    tab.wc = wc;
    tab.world = undefined;
    this.wire(tab, wc);
    const url = tab.pending ?? tab.info.url;
    tab.pending = undefined;
    if (url && url !== 'about:blank' && wc.getURL() !== url)
      void wc.loadURL(url).catch(() => {});
    for (const waiter of tab.waiting.splice(0)) waiter.resolve(wc);
    this.emit();
  }

  private wire(tab: Tab, wc: WebContents): void {
    const update = () => {
      if (wc.isDestroyed()) return;
      tab.info.canGoBack = wc.navigationHistory.canGoBack();
      tab.info.canGoForward = wc.navigationHistory.canGoForward();
      this.emit();
    };
    // A link to a new window opens another tab in the same session.
    wc.setWindowOpenHandler(({url}) => {
      if (/^https?:/i.test(url) && this.tabs.has(tab.info.id))
        this.open(tab.info.session, url, true);
      return {action: 'deny'};
    });
    wc.on('will-navigate', event => {
      if (!/^(https?|about|data|blob):/i.test(event.url))
        event.preventDefault();
    });
    wc.on('did-start-loading', () => {
      tab.info.loading = true;
      this.emit();
    });
    wc.on('did-stop-loading', () => {
      tab.info.loading = false;
      update();
    });
    wc.on('did-navigate', (_event, url) => {
      tab.info.url = url;
      tab.info.error = undefined;
      update();
    });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isMainFrame) return;
      tab.info.url = url;
      update();
    });
    wc.on('page-title-updated', (_event, title) => {
      tab.info.title = title;
      this.emit();
    });
    wc.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      // -3 is a load another one replaced, such as a redirect made by a script.
      if (!isMainFrame || code === -3) return;
      tab.info.error = description || `Error ${code}`;
      tab.info.url = url;
      tab.info.loading = false;
      update();
    });
    wc.on('render-process-gone', (_event, details) => {
      tab.info.error = `The page stopped (${details.reason}). Reload to open it again.`;
      tab.world = undefined;
      this.emit();
    });
    wc.on('destroyed', () => {
      if (tab.wc !== wc) return;
      // The window closed or reloaded; the page opens again where it was when the window makes it anew.
      tab.wc = undefined;
      tab.world = undefined;
      tab.pending = tab.info.url;
    });
    wc.debugger.on('message', (_event, method, params) =>
      this.onProtocol(tab, method, params),
    );
    wc.debugger.on('detach', () => {
      tab.world = undefined;
    });
    try {
      this.attachDebugger(wc);
    } catch {
      // Attached again when the agent needs it.
    }
  }

  private attachDebugger(wc: WebContents): void {
    if (wc.debugger.isAttached()) return;
    wc.debugger.attach('1.3');
    for (const domain of ['Runtime', 'Page', 'Network', 'Log'])
      void wc.debugger.sendCommand(`${domain}.enable`).catch(() => {});
    // The page acts as focused whether or not its tab shows, so what the agent types reaches it from another tab too.
    void wc.debugger
      .sendCommand('Emulation.setFocusEmulationEnabled', {enabled: true})
      .catch(() => {});
  }

  private onProtocol(tab: Tab, method: string, params: any): void {
    switch (method) {
      case 'Runtime.consoleAPICalled': {
        const text = (params.args ?? [])
          .map((arg: any) =>
            arg.value !== undefined
              ? typeof arg.value === 'string'
                ? arg.value
                : JSON.stringify(arg.value)
              : (arg.description ?? arg.unserializableValue ?? arg.type),
          )
          .join(' ');
        const frame = params.stackTrace?.callFrames?.[0];
        const where = frame?.url
          ? ` (${frame.url.split('/').pop()}:${frame.lineNumber + 1})`
          : '';
        this.log(
          tab,
          `[${params.type === 'warning' ? 'warn' : params.type}] ${text}${where}`,
        );
        break;
      }
      case 'Runtime.exceptionThrown': {
        const details = params.exceptionDetails ?? {};
        const text =
          details.exception?.description ?? details.text ?? 'Uncaught error';
        this.log(
          tab,
          `[uncaught] ${String(text).split('\n').slice(0, 4).join('\n')}`,
        );
        break;
      }
      case 'Log.entryAdded': {
        const entry = params.entry ?? {};
        if (entry.source === 'console-api') break;
        this.log(
          tab,
          `[${entry.level}] ${entry.text}${entry.url ? ` (${entry.url})` : ''}`,
        );
        break;
      }
      case 'Runtime.executionContextsCleared':
        tab.world = undefined;
        break;
      case 'Runtime.executionContextDestroyed':
        if (params.executionContextId === tab.world) tab.world = undefined;
        break;
      case 'Page.frameNavigated':
        if (!params.frame?.parentId) {
          tab.world = undefined;
          this.log(tab, `--- navigated to ${params.frame?.url} ---`);
        }
        break;
      case 'Network.requestWillBeSent': {
        const url: string = params.request?.url ?? '';
        if (url.startsWith('data:')) break;
        const old = tab.requests.get(params.requestId);
        // A redirect sends the same request again: the old one is kept under its own key with its status.
        if (old && params.redirectResponse) {
          tab.requests.delete(params.requestId);
          tab.requests.set(`${params.requestId}:${randomUUID()}`, {
            ...old,
            status: params.redirectResponse.status,
          });
        }
        tab.requests.set(params.requestId, {
          method: params.request?.method ?? 'GET',
          url,
          type: params.type,
        });
        while (tab.requests.size > KEEP)
          tab.requests.delete(tab.requests.keys().next().value!);
        break;
      }
      case 'Network.responseReceived': {
        const request = tab.requests.get(params.requestId);
        if (request) request.status = params.response?.status;
        break;
      }
      case 'Network.loadingFailed': {
        const request = tab.requests.get(params.requestId);
        if (request)
          request.failed = params.canceled ? 'canceled' : params.errorText;
        break;
      }
    }
  }

  private log(tab: Tab, line: string): void {
    tab.console.push(line.length > 2000 ? `${line.slice(0, 2000)}…` : line);
    if (tab.console.length > KEEP)
      tab.console.splice(0, tab.console.length - KEEP);
  }

  /** The tab's page, once the window has made it. */
  private ready(tab: Tab): Promise<WebContents> {
    if (tab.wc && !tab.wc.isDestroyed()) return Promise.resolve(tab.wc);
    if (!this.options.host())
      return Promise.reject(
        new Error(
          "Trivium's window is closed, so there is no browser to use. Open the window and try again.",
        ),
      );
    return withTimeout(
      new Promise<WebContents>((resolve, reject) =>
        tab.waiting.push({resolve, reject}),
      ),
      ATTACH_MS,
      "The Browser tab didn't open its page. Check that Trivium's window is open.",
    );
  }

  private tab(id: string): Tab {
    const tab = this.tabs.get(id);
    if (!tab)
      throw new Error(
        `No Browser tab ${id} is open. Use action tabs to list them.`,
      );
    return tab;
  }

  private async send<T = any>(
    tab: Tab,
    method: string,
    params?: object,
  ): Promise<T> {
    const wc = await this.ready(tab);
    try {
      this.attachDebugger(wc);
      return (await wc.debugger.sendCommand(method, params)) as T;
    } catch (error) {
      throw cleanError(error);
    }
  }

  /** The id of the tool's world in the page's document, made and given the tool's script when there isn't one. */
  private async world(tab: Tab): Promise<number> {
    if (tab.world !== undefined) return tab.world;
    const tree = await this.send(tab, 'Page.getFrameTree');
    const made = await this.send(tab, 'Page.createIsolatedWorld', {
      frameId: tree.frameTree.frame.id,
      worldName: WORLD,
    });
    await this.send(tab, 'Runtime.evaluate', {
      expression: pageScript(tab.nextRef),
      contextId: made.executionContextId,
    });
    tab.world = made.executionContextId;
    return made.executionContextId;
  }

  /** Calls one of the tool's functions in the page. A document that changed meanwhile gets the script again. */
  private async page<T>(
    tab: Tab,
    name: string,
    ...args: unknown[]
  ): Promise<T> {
    const expression = `globalThis.__trivium.${name}(${args.map(arg => JSON.stringify(arg)).join(', ')})`;
    for (let attempt = 0; ; attempt++) {
      const contextId = await this.world(tab);
      let result: any;
      try {
        result = await this.send(tab, 'Runtime.evaluate', {
          expression,
          contextId,
          returnByValue: true,
          awaitPromise: true,
        });
      } catch (error) {
        if (attempt === 0 && /context/i.test((error as Error).message)) {
          tab.world = undefined;
          continue;
        }
        throw error;
      }
      if (result.exceptionDetails) {
        const description: string =
          result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text ??
          'The page script failed.';
        if (attempt === 0 && /__trivium/.test(description)) {
          tab.world = undefined;
          continue;
        }
        throw new Error(description.split('\n')[0]!.replace(/^Error: /, ''));
      }
      return result.result?.value as T;
    }
  }

  // ── What the agent's tool does ─────────────────────────────────────────────

  /** The tab a session's agent works in: one it names, else the last it used, else the session's last. */
  agentTab(session: string, id?: string): BrowserTab | undefined {
    if (id) {
      const tab = this.tabs.get(id);
      if (!tab || tab.info.session !== session)
        throw new Error(
          `No Browser tab ${id} is open in this session. Use action tabs to list them.`,
        );
      this.current.set(session, id);
      return {...tab.info};
    }
    const last = this.current.get(session);
    if (last && this.tabs.has(last)) return {...this.tabs.get(last)!.info};
    const tabs = this.tabsOf(session);
    const found = tabs.at(-1);
    if (found) this.current.set(session, found.id);
    return found;
  }

  /** Marks a tab as in the agent's hands while it works, and for a moment after. */
  busy(id: string, on: boolean): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    clearTimeout(tab.idle);
    if (on) {
      if (!tab.info.agent) {
        tab.info.agent = true;
        this.emit();
      }
      return;
    }
    tab.idle = setTimeout(() => {
      tab.info.agent = false;
      this.emit();
    }, AGENT_MARK_MS);
  }

  /** Opens a page in a new tab for the agent, shown in its session's panel, and waits for it to load. */
  async openForAgent(
    session: string,
    url: string,
    signal?: AbortSignal,
  ): Promise<BrowserTab> {
    const info = this.open(session, url, true);
    const tab = this.tab(info.id);
    await this.ready(tab);
    if (info.url !== 'about:blank') await this.loaded(tab, 30_000, signal);
    return {...tab.info};
  }

  /** Waits for the page to stop loading, or `ms` to pass. */
  private async loaded(
    tab: Tab,
    ms: number,
    signal?: AbortSignal,
  ): Promise<void> {
    const wc = await this.ready(tab);
    await delay(100);
    if (!wc.isLoading() && !tab.info.loading) return;
    await new Promise<void>(resolve => {
      const done = () => {
        clearTimeout(timer);
        wc.off('did-stop-loading', done);
        signal?.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      wc.once('did-stop-loading', done);
      signal?.addEventListener('abort', done);
    });
  }

  /** Lets what an action started happen: a navigation to finish, or the page to draw what changed. */
  async settle(id: string, signal?: AbortSignal): Promise<void> {
    const tab = this.tab(id);
    await delay(250);
    if (tab.wc?.isLoading()) await this.loaded(tab, 15_000, signal);
  }

  /** Loads an address in a tab and waits for it. Resolves with why it failed, if it did. */
  async navigate(
    id: string,
    url: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const tab = this.tab(id);
    const address = browserUrl(url);
    const wc = await this.ready(tab);
    tab.info.error = undefined;
    try {
      await withTimeout(wc.loadURL(address), 30_000, 'timeout');
    } catch (error) {
      const message = (error as Error).message;
      if (message === 'timeout')
        return 'The page was still loading after 30 seconds.';
      if (/ERR_ABORTED/.test(message)) return undefined;
      if (signal?.aborted) return undefined;
      return /(ERR_[A-Z_]+)/.exec(message)?.[1] ?? message;
    }
    return undefined;
  }

  /** Goes back, forward or loads the page again, and waits for it. */
  async history(
    id: string,
    action: 'back' | 'forward' | 'reload',
    signal?: AbortSignal,
  ): Promise<void> {
    const tab = this.tab(id);
    const wc = await this.ready(tab);
    if (action === 'back') {
      if (!wc.navigationHistory.canGoBack())
        throw new Error('There is no page to go back to.');
      wc.navigationHistory.goBack();
    } else if (action === 'forward') {
      if (!wc.navigationHistory.canGoForward())
        throw new Error('There is no page to go forward to.');
      wc.navigationHistory.goForward();
    } else wc.reload();
    await this.loaded(tab, 30_000, signal);
  }

  async snapshot(id: string): Promise<PageSnapshot> {
    const tab = this.tab(id);
    const page = await this.page<PageSnapshot>(tab, 'snapshot');
    tab.nextRef = Math.max(tab.nextRef, page.next);
    return page;
  }

  /** The point to act at: an element's centre, scrolled into view, or a point given in the page's CSS pixels. */
  private async point(
    tab: Tab,
    target: Target,
  ): Promise<{x: number; y: number; covered?: string; what?: string}> {
    if ('ref' in target) return this.page(tab, 'point', target.ref);
    return {x: target.x, y: target.y};
  }

  private async mouse(
    tab: Tab,
    type: string,
    x: number,
    y: number,
    extra: object = {},
  ): Promise<void> {
    await this.send(tab, 'Input.dispatchMouseEvent', {type, x, y, ...extra});
  }

  /** Clicks an element or a point. Resolves with what it clicked, and a note when something else covered it. */
  async click(
    id: string,
    target: Target,
    options: {double?: boolean; button?: 'left' | 'right' | 'middle'} = {},
  ): Promise<string> {
    const tab = this.tab(id);
    const at = await this.point(tab, target);
    const button = options.button ?? 'left';
    this.options.emit({type: 'browser_pointer', id, x: at.x, y: at.y});
    await this.mouse(tab, 'mouseMoved', at.x, at.y);
    for (let count = 1; count <= (options.double ? 2 : 1); count++) {
      await this.mouse(tab, 'mousePressed', at.x, at.y, {
        button,
        buttons: 1,
        clickCount: count,
      });
      await this.mouse(tab, 'mouseReleased', at.x, at.y, {
        button,
        buttons: 0,
        clickCount: count,
      });
    }
    const what =
      at.what ?? `the point (${Math.round(at.x)}, ${Math.round(at.y)})`;
    return at.covered
      ? `${what}; the click landed on ${at.covered}, which covers it`
      : what;
  }

  async hover(id: string, target: Target): Promise<string> {
    const tab = this.tab(id);
    const at = await this.point(tab, target);
    await this.mouse(tab, 'mouseMoved', at.x, at.y);
    return at.what ?? `the point (${Math.round(at.x)}, ${Math.round(at.y)})`;
  }

  /** Types into a field, replacing what it holds unless `clear` is false, and presses Enter after when `submit` is set. */
  async type(
    id: string,
    ref: string,
    text: string,
    options: {clear: boolean; submit: boolean},
  ): Promise<void> {
    const tab = this.tab(id);
    const field = await this.page<{whole: boolean; empty: boolean}>(
      tab,
      'focus',
      ref,
      options.clear,
    );
    if (field.whole) await this.page(tab, 'setValue', ref, text);
    else if (text || (options.clear && !field.empty)) {
      // The protocol's own text input reaches only a page whose tab has the keyboard.
      if (!(await this.page<boolean>(tab, 'insert', text))) {
        if (text) await this.send(tab, 'Input.insertText', {text});
        else await this.press(id, 'Delete');
      }
    }
    if (options.submit) await this.press(id, 'Enter');
  }

  /**
   * Types a saved sign-in's value into a field, checking first, against the page as it is now, that the page is one
   * the sign-in is for and, for a secret, that the field hides what it holds.
   */
  async typeSecret(
    id: string,
    ref: string,
    text: string,
    options: {
      allowed: (url: string) => boolean;
      secret: boolean;
      submit: boolean;
    },
  ): Promise<void> {
    const tab = this.tab(id);
    if (!options.allowed((await this.ready(tab)).getURL())) {
      throw new Error("The page's address changed, so nothing was filled in.");
    }
    if (
      options.secret &&
      (await this.page<string>(tab, 'inputType', ref)) !== 'password'
    ) {
      throw new Error(
        `A secret goes only into a password field, and ${ref} isn't one.`,
      );
    }
    await this.type(id, ref, text, {clear: true, submit: options.submit});
  }

  /** Presses a key or a combination such as Control+A, holding its modifiers down around it. */
  async press(id: string, combo: string): Promise<void> {
    const tab = this.tab(id);
    const stroke = parseKey(combo);
    const held = heldModifiers(stroke.modifiers);
    let down = 0;
    for (const modifier of held) {
      down |= modifier.bit;
      await this.send(tab, 'Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: modifier.key,
        code: modifier.code,
        windowsVirtualKeyCode: modifier.keyCode,
        modifiers: down,
      });
    }
    const key = {
      key: stroke.key,
      code: stroke.code,
      windowsVirtualKeyCode: stroke.keyCode,
      nativeVirtualKeyCode: stroke.keyCode,
      modifiers: stroke.modifiers,
    };
    await this.send(tab, 'Input.dispatchKeyEvent', {
      ...key,
      type: stroke.text ? 'keyDown' : 'rawKeyDown',
      ...(stroke.text ? {text: stroke.text, unmodifiedText: stroke.text} : {}),
      ...(stroke.commands ? {commands: stroke.commands} : {}),
    });
    await this.send(tab, 'Input.dispatchKeyEvent', {...key, type: 'keyUp'});
    for (const modifier of [...held].reverse()) {
      down &= ~modifier.bit;
      await this.send(tab, 'Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: modifier.key,
        code: modifier.code,
        windowsVirtualKeyCode: modifier.keyCode,
        modifiers: down,
      });
    }
  }

  select(id: string, ref: string, values: string[]): Promise<string[]> {
    return this.page<string[]>(this.tab(id), 'select', ref, values);
  }

  /** Scrolls with the mouse wheel over an element, or the middle of the page. */
  async scroll(
    id: string,
    target: Target | undefined,
    dx: number,
    dy: number,
  ): Promise<void> {
    const tab = this.tab(id);
    let at: {x: number; y: number};
    if (target) at = await this.point(tab, target);
    else {
      const metrics = await this.send(tab, 'Page.getLayoutMetrics');
      at = {
        x: metrics.cssLayoutViewport.clientWidth / 2,
        y: metrics.cssLayoutViewport.clientHeight / 2,
      };
    }
    await this.mouse(tab, 'mouseWheel', at.x, at.y, {deltaX: dx, deltaY: dy});
    await delay(150);
  }

  /** Waits until the page shows a text, or stops showing one. Resolves false when `ms` passes first. */
  async waitFor(
    id: string,
    wanted: {text?: string; gone?: string},
    ms: number,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const tab = this.tab(id);
    const end = Date.now() + ms;
    for (;;) {
      if (signal?.aborted) throw new Error('Stopped.');
      try {
        const shown =
          wanted.text === undefined ||
          (await this.page<boolean>(tab, 'hasText', wanted.text));
        const gone =
          wanted.gone === undefined ||
          !(await this.page<boolean>(tab, 'hasText', wanted.gone));
        if (shown && gone) return true;
      } catch {
        // A page between documents; it is asked again.
      }
      if (Date.now() >= end) return false;
      await delay(250);
    }
  }

  /**
   * A picture of what the page shows, at one image pixel to a CSS pixel so the image's coordinates are the ones
   * `click` takes: the viewport, the whole page (up to 6000px down), or one element.
   */
  async screenshot(
    id: string,
    options: {full?: boolean; ref?: string},
  ): Promise<Shot> {
    const tab = this.tab(id);
    const metrics = await this.send(tab, 'Page.getLayoutMetrics');
    const ratio =
      (
        await this.send(tab, 'Runtime.evaluate', {
          expression: 'devicePixelRatio',
          returnByValue: true,
        })
      ).result?.value || 1;
    const view = metrics.cssVisualViewport;
    // The viewport as the page last drew it. The protocol's own picture of it can wait forever on a page whose tab
    // doesn't show, such as after a date field takes the focus; the window's copy doesn't.
    if (!options.ref && !options.full && !tab.emulated) {
      const image = await tab.wc!.capturePage();
      if (!image.isEmpty()) {
        const size = image.getSize();
        const width = Math.max(1, Math.round(size.width / ratio));
        const height = Math.max(1, Math.round(size.height / ratio));
        const scaled =
          ratio === 1 ? image : image.resize({width, height, quality: 'good'});
        return {
          data: scaled.toJPEG(80).toString('base64'),
          mimeType: 'image/jpeg',
          width,
          height,
        };
      }
    }
    let clip = {
      x: view.pageX,
      y: view.pageY,
      width: view.clientWidth,
      height: view.clientHeight,
    };
    if (options.ref) clip = await this.page(tab, 'rect', options.ref);
    else if (options.full) {
      const size = metrics.cssContentSize;
      clip = {
        x: 0,
        y: 0,
        width: size.width,
        height: Math.min(size.height, 6000),
      };
    }
    clip = {
      x: Math.max(0, clip.x),
      y: Math.max(0, clip.y),
      width: Math.max(1, Math.round(clip.width)),
      height: Math.max(1, Math.round(clip.height)),
    };
    const shot = await withTimeout(
      // Drawn for the picture, so a page whose tab doesn't show is pictured too.
      this.send(tab, 'Page.captureScreenshot', {
        format: 'jpeg',
        quality: 80,
        clip: {...clip, scale: 1 / ratio},
        captureBeyondViewport: true,
      }),
      15_000,
      "The page didn't draw a picture in time. Show its Browser tab and try again.",
    );
    return {
      data: shot.data,
      mimeType: 'image/jpeg',
      width: clip.width,
      height: clip.height,
    };
  }

  /** The page's latest console lines, oldest first. */
  consoleOf(id: string, limit: number): string[] {
    return this.tab(id).console.slice(-limit);
  }

  /** The page's latest requests, oldest first, those whose address holds `filter` when it is given. */
  networkOf(id: string, limit: number, filter?: string): string[] {
    const requests = [...this.tab(id).requests.values()].filter(
      request => !filter || request.url.includes(filter),
    );
    return requests.slice(-limit).map(request => {
      const outcome = request.failed
        ? `failed: ${request.failed}`
        : request.status !== undefined
          ? String(request.status)
          : 'pending';
      return `${request.method} ${request.url} → ${outcome}${request.type ? ` (${request.type})` : ''}`;
    });
  }

  /** Runs JavaScript in the page as its own scripts run, and gives back its result as JSON. */
  async evaluate(id: string, expression: string): Promise<string> {
    const tab = this.tab(id);
    const source =
      /^\s*(async\s+)?(\([^)]*\)|[\w$]+)\s*=>|^\s*(async\s+)?function\b/.test(
        expression,
      )
        ? `(${expression})()`
        : expression;
    const result = await this.send(tab, 'Runtime.evaluate', {
      expression: source,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
      replMode: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        String(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text,
        )
          .split('\n')
          .slice(0, 3)
          .join('\n'),
      );
    }
    const value = result.result;
    if (value.type === 'undefined') return 'undefined';
    if (value.value === undefined)
      return value.description ?? value.unserializableValue ?? value.type;
    return typeof value.value === 'string'
      ? value.value
      : JSON.stringify(value.value, null, 2);
  }

  /** Lays the page out at a width and height of its own, as a phone or a narrow window would; none puts it back. */
  async resize(
    id: string,
    size?: {width: number; height: number},
  ): Promise<void> {
    const tab = this.tab(id);
    if (!size) await this.send(tab, 'Emulation.clearDeviceMetricsOverride');
    else
      await this.send(tab, 'Emulation.setDeviceMetricsOverride', {
        width: size.width,
        height: size.height,
        deviceScaleFactor: 0,
        mobile: size.width < 768,
      });
    tab.emulated = Boolean(size);
  }

  // ── What the window does ─────────────────────────────────────────────────────

  /** Loads what the user typed in a tab's address bar. */
  go(id: string, text: string): void {
    const tab = this.tab(id);
    const url = browserUrl(text);
    tab.info.url = url;
    tab.info.error = undefined;
    if (tab.wc && !tab.wc.isDestroyed())
      void tab.wc.loadURL(url).catch(() => {});
    else tab.pending = url;
    this.emit();
  }

  command(
    id: string,
    command: 'back' | 'forward' | 'reload' | 'stop' | 'devtools' | 'external',
  ): void {
    const tab = this.tab(id);
    if (command === 'external') {
      if (/^https?:/i.test(tab.info.url)) void shell.openExternal(tab.info.url);
      return;
    }
    const wc = tab.wc;
    if (!wc || wc.isDestroyed()) return;
    if (command === 'back' && wc.navigationHistory.canGoBack())
      wc.navigationHistory.goBack();
    else if (command === 'forward' && wc.navigationHistory.canGoForward())
      wc.navigationHistory.goForward();
    else if (command === 'reload') {
      tab.info.error = undefined;
      if (wc.getURL() === 'about:blank' && tab.info.url !== 'about:blank')
        void wc.loadURL(tab.info.url).catch(() => {});
      else wc.reload();
    } else if (command === 'stop') wc.stop();
    else if (command === 'devtools') wc.openDevTools({mode: 'detach'});
  }

  close(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.tabs.delete(id);
    clearTimeout(tab.idle);
    for (const waiter of tab.waiting.splice(0))
      waiter.reject(new Error('The Browser tab was closed.'));
    if (this.current.get(tab.info.session) === id)
      this.current.delete(tab.info.session);
    this.emit();
  }

  /** Closes every tab of a deleted session. */
  closeSession(session: string): void {
    for (const tab of this.tabsOf(session)) this.close(tab.id);
  }

  /** Forgets what the pages cached, keeping sign-ins and what they stored. */
  async clearCache(): Promise<void> {
    await this.session().clearCache();
  }

  /** Signs out of every site and forgets what the pages stored, cached and were told. */
  async clearData(): Promise<void> {
    const ses = this.session();
    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearAuthCache();
  }
}
