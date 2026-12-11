import {type FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {
  BROWSER_PARTITION,
  type BrowserTab,
  type SessionView,
} from '../../shared/protocol.ts';
import {
  BackIcon,
  BrowserIcon,
  CloseIcon,
  CodeIcon,
  ExternalIcon,
  ForwardIcon,
  GlobeIcon,
  ReloadIcon,
  TrashIcon,
} from '../icons.tsx';
import {
  askConfirm,
  attempt,
  browserHooks,
  getState,
  notify,
  openBrowserPage,
  subscribe,
  trivium,
  useStore,
} from '../store.ts';
import {t} from '../i18n.tsx';
import type {MenuEntry} from './ContextMenu.tsx';
import {useServices} from './ServicesPanel.tsx';

/**
 * Code's Browser tab: web pages the user and the agent's browser tool share. Each page is a <webview> the window
 * holds in a layer of its own on the body, never moved in the document, since moving a webview loads its page
 * again. While its tab shows, the page sits over the tab's slot, under the app's menus and dialogs. Otherwise it waits
 * beneath the window's own surface, still drawing, so the agent can read and click it from another tab or session.
 */

type Webview = HTMLElement & {getWebContentsId(): number};

interface Held {
  frame: HTMLDivElement;
  view: Webview;
  attached: boolean;
}

const held = new Map<string, Held>();
let layer: HTMLDivElement | undefined;
/** Pages showing in a slot, and whether they have a page to show rather than the start or an error. */
const placed = new Set<string>();

function layerElement(): HTMLDivElement {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'browser-layer';
    document.body.appendChild(layer);
  }
  return layer;
}

/** A page with nothing loaded, which the tab's start shows in place of, or one that failed, which shows why. */
function covered(tab: BrowserTab): boolean {
  return Boolean(tab.error) || (tab.url === 'about:blank' && !tab.loading);
}

function make(tab: BrowserTab): Held {
  const frame = document.createElement('div');
  frame.className = 'browser-view';
  const view = document.createElement('webview') as Webview;
  view.setAttribute('partition', BROWSER_PARTITION);
  // Main opens a page's new windows as tabs of its own; without this the page couldn't ask.
  view.setAttribute('allowpopups', '');
  view.setAttribute('src', 'about:blank');
  const entry: Held = {frame, view, attached: false};
  view.addEventListener('dom-ready', () => {
    if (entry.attached) {
      return;
    }
    entry.attached = true;
    void trivium
      .browserAttach(tab.id, view.getWebContentsId())
      .catch((error: unknown) => {
        entry.attached = false;
        console.error('Could not attach a Browser page:', error);
      });
  });
  frame.appendChild(view);
  layerElement().appendChild(frame);
  return entry;
}

/** Makes a webview for each page main has, and drops those of pages closed. */
function sync(tabs: BrowserTab[]): void {
  const ids = new Set(tabs.map(tab => tab.id));
  for (const [id, entry] of held) {
    if (ids.has(id)) {
      continue;
    }
    entry.frame.remove();
    held.delete(id);
    placed.delete(id);
  }
  for (const tab of tabs) {
    const entry = held.get(tab.id) ?? make(tab);
    held.set(tab.id, entry);
    entry.frame.classList.toggle('agent', tab.agent);
    entry.frame.classList.toggle('shown', placed.has(tab.id) && !covered(tab));
  }
}

/** Keeps the window's webviews in step with the pages main has. Call once, in the main window. */
export function startBrowserLayer(): () => void {
  let last: BrowserTab[] | undefined;
  const listener = () => {
    const tabs = getState().browserTabs;
    if (tabs !== last) {
      sync((last = tabs));
    }
  };
  browserHooks.pointer = markPointer;
  listener();
  return subscribe(listener);
}

/** Puts a page over its tab's slot and keeps it there as the panel moves and resizes, until the returned call. */
function place(id: string, slot: HTMLElement): () => void {
  const entry = held.get(id);
  if (!entry) {
    return () => {};
  }
  placed.add(id);
  const tab = getState().browserTabs.find(each => each.id === id);
  entry.frame.classList.toggle('shown', Boolean(tab && !covered(tab)));
  let last = '';
  let frame = 0;
  const follow = () => {
    const rect = slot.getBoundingClientRect();
    const key = `${rect.left} ${rect.top} ${rect.width} ${rect.height}`;
    if (key !== last) {
      last = key;
      Object.assign(entry.frame.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    }
    frame = requestAnimationFrame(follow);
  };
  follow();
  return () => {
    cancelAnimationFrame(frame);
    placed.delete(id);
    // It stays the size it was, beneath the window, so the agent sees the page as the user last did.
    entry.frame.classList.remove('shown');
  };
}

/** Marks where the agent clicked in a page that shows. */
function markPointer(id: string, x: number, y: number): void {
  const entry = held.get(id);
  if (!entry || !entry.frame.classList.contains('shown')) {
    return;
  }
  const dot = document.createElement('span');
  dot.className = 'browser-pointer';
  dot.style.left = `${x}px`;
  dot.style.top = `${y}px`;
  entry.frame.appendChild(dot);
  setTimeout(() => dot.remove(), 900);
}

/** A page's address as the bar shows it: without http:// and a lone trailing slash. */
function shownAddress(url: string): string {
  if (url === 'about:blank') {
    return '';
  }
  return url.replace(/^http:\/\//, '').replace(/^([^/]+)\/$/, '$1');
}

/** The right-click entries for a page's tab. */
export function browserMenu(page: BrowserTab): MenuEntry[] {
  const web = /^https?:/.test(page.url);
  return [
    'separator',
    {
      label: t('Open in your browser'),
      icon: <ExternalIcon size={14} />,
      disabled: !web,
      onSelect: () => void trivium.browserCommand(page.id, 'external'),
    },
    {
      label: t('Developer tools'),
      icon: <CodeIcon size={14} />,
      onSelect: () => void trivium.browserCommand(page.id, 'devtools'),
    },
    'separator',
    {
      label: t('Clear browsing data…'),
      icon: <TrashIcon size={14} />,
      onSelect: () => void clearBrowsingData(),
    },
  ];
}

async function clearBrowsingData(): Promise<void> {
  const ok = await askConfirm({
    title: t('Clear browsing data?'),
    message: t(
      'Every Browser tab is signed out of every site, and what pages stored and cached is deleted.',
    ),
    confirmLabel: t('Clear'),
  });
  if (!ok) {
    return;
  }
  if ((await attempt(() => trivium.browserClearData())) !== undefined) {
    notify(t('Browsing data cleared'), 'info');
  }
}

/** Code's Browser tab: a toolbar, and the page showing over its slot. */
export function BrowserBody({view}: {view: SessionView}) {
  const all = useStore(s => s.browserTabs);
  const active = useStore(s => s.browserActive[view.path]);
  const pages = useMemo(
    () => all.filter(tab => tab.session === view.path),
    [all, view.path],
  );
  const page = pages.find(tab => tab.id === active) ?? pages.at(-1);
  const slot = useRef<HTMLDivElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string>();

  useEffect(() => {
    if (!page || !slot.current) {
      return;
    }
    return place(page.id, slot.current);
  }, [page?.id]);

  // Where the page is covered, the window's surface shows instead of it.
  useEffect(() => {
    if (!page) {
      return;
    }
    held
      .get(page.id)
      ?.frame.classList.toggle('shown', placed.has(page.id) && !covered(page));
  }, [page?.id, page?.url, page?.loading, page?.error]);

  // A new page starts at its address bar, as a browser's new tab does.
  useEffect(() => {
    setTyped(undefined);
    if (page && page.url === 'about:blank' && !page.loading) {
      address.current?.focus();
    }
  }, [page?.id]);

  const go = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    setTyped(undefined);
    if (page) {
      void attempt(() => trivium.browserGo(page.id, trimmed));
    } else {
      void openBrowserPage(view.path, trimmed);
    }
    address.current?.blur();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    go(typed ?? address.current?.value ?? '');
  };

  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={submit}>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Back')}
          title={t('Back')}
          disabled={!page?.canGoBack}
          onClick={() => page && void trivium.browserCommand(page.id, 'back')}
        >
          <BackIcon size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Forward')}
          title={t('Forward')}
          disabled={!page?.canGoForward}
          onClick={() =>
            page && void trivium.browserCommand(page.id, 'forward')
          }
        >
          <ForwardIcon size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t(page?.loading ? 'Stop' : 'Reload')}
          title={t(page?.loading ? 'Stop' : 'Reload')}
          disabled={!page || (page.url === 'about:blank' && !page.loading)}
          onClick={() =>
            page &&
            void trivium.browserCommand(
              page.id,
              page.loading ? 'stop' : 'reload',
            )
          }
        >
          {page?.loading ? <CloseIcon size={13} /> : <ReloadIcon size={14} />}
        </button>
        <label className={`browser-address${page?.loading ? ' loading' : ''}`}>
          <GlobeIcon size={13} />
          <input
            ref={address}
            type="text"
            value={typed ?? shownAddress(page?.url ?? '')}
            placeholder={t('Type an address, such as localhost:5173')}
            aria-label={t('Address')}
            autoComplete="off"
            spellCheck={false}
            onFocus={event => event.currentTarget.select()}
            onChange={event => setTyped(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                setTyped(undefined);
                event.currentTarget.blur();
              }
            }}
            onBlur={() =>
              setTyped(now =>
                now === undefined || now.trim() === '' ? undefined : now,
              )
            }
          />
        </label>
        {page?.agent && (
          <span
            className="browser-agent"
            title={t('The agent is using this page')}
          >
            <span className="browser-agent-dot" aria-hidden="true" />
            {t('Agent')}
          </span>
        )}
      </form>
      <div ref={slot} className="browser-slot">
        {page?.error ? (
          <div className="browser-note" role="alert">
            <p className="browser-note-title">{t("This page didn't load")}</p>
            <p className="browser-note-text mono">{page.error}</p>
            <p className="browser-note-text">{shownAddress(page.url)}</p>
            <button
              type="button"
              className="btn"
              onClick={() => void trivium.browserCommand(page.id, 'reload')}
            >
              {t('Try again')}
            </button>
          </div>
        ) : !page || (page.url === 'about:blank' && !page.loading) ? (
          <BrowserStart view={view} onGo={go} />
        ) : null}
      </div>
    </div>
  );
}

/** What a page with no address shows: what is running here to open, and what the tab is for. */
function BrowserStart({
  view,
  onGo,
}: {
  view: SessionView;
  onGo: (url: string) => void;
}) {
  const services = useServices(view.path);
  const running = services.filter(service => service.url && !service.stopping);
  return (
    <div className="browser-start">
      <BrowserIcon size={22} />
      <p className="browser-start-title">{t('Browser')}</p>
      <p className="browser-start-text">
        {t(
          'Pages you open here, the agent can use too. It opens pages here when it tests your app, and you can watch it work.',
        )}
      </p>
      {running.length > 0 && (
        <div className="browser-start-list">
          {running.map(service => (
            <button
              key={service.id}
              type="button"
              className="newtab-item"
              onClick={() => onGo(service.url!)}
            >
              <GlobeIcon size={14} />
              <span className="newtab-name mono">
                {shownAddress(service.url!)}
              </span>
              <span className="newtab-hint">{t('Open')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
