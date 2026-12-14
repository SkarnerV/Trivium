import {type KeyboardEvent, type ReactNode, useEffect, useState} from 'react';
import type {SessionView} from '../../shared/protocol.ts';
import {
  BranchIcon,
  BrowserIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  GlobeIcon,
  PenIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  TerminalIcon,
} from '../icons.tsx';
import {
  type ClosedTab,
  localAddress,
  matchFiles,
  type PanelView,
  panelViews,
} from '../panels.ts';
import {keyCombo, keyName} from '../platform.ts';
import {openFromNewTab, trivium, useStore} from '../store.ts';
import {serviceCount, serviceName, useServices} from './ServicesPanel.tsx';
import {changedCount} from './SourceControl.tsx';
import {t} from '../i18n.tsx';

const VIEW_NAMES: Record<PanelView, string> = {
  git: 'Source Control',
  files: 'Files',
  detail: 'File',
  preview: 'Preview',
  services: 'Services',
  terminal: 'Terminal',
  browser: 'Browser',
  review: 'Review',
  newtab: 'New tab',
};

function viewIcon(name: PanelView, size: number): ReactNode {
  if (name === 'git') {
    return <BranchIcon size={size} />;
  }
  if (name === 'files') {
    return <FolderIcon size={size} />;
  }
  if (name === 'services') {
    return <ServerIcon size={size} />;
  }
  if (name === 'terminal') {
    return <TerminalIcon size={size} />;
  }
  if (name === 'browser') {
    return <BrowserIcon size={size} />;
  }
  if (name === 'review') {
    return <PenIcon size={size} />;
  }
  if (name === 'preview') {
    return <EyeIcon size={size} />;
  }
  return <PlusIcon size={size} />;
}

/** The views a New tab offers. */
const VIEWS: PanelView[] = ['git', 'files', 'services', 'terminal', 'browser'];

/** Most recently closed tabs it lists. */
const CLOSED_SHOWN = 5;

const dirOf = (rel: string) =>
  rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
const baseOf = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1);

/** An address as people write it: without http:// or a lone trailing slash. */
const shortAddress = (url: string) =>
  url.replace(/^https?:\/\//i, '').replace(/\/$/, '');

/** Where a closed file was, from the project's folder when it is in it. */
function whereClosed(tab: ClosedTab, cwd: string): string {
  if (tab.kind === 'view') {
    return t('View');
  }
  if (tab.kind === 'browser') {
    return t('Browser');
  }
  if (tab.web) {
    return t('Preview');
  }
  const path = tab.path.replace(/\\/g, '/');
  const root = cwd.replace(/\\/g, '/').replace(/\/$/, '');
  const rel = path.toLowerCase().startsWith(`${root.toLowerCase()}/`)
    ? path.slice(root.length + 1)
    : path;
  return dirOf(rel);
}

/** What the search lists: a local page to preview, a page to open in the Browser, or project files. */
type Result =
  | {kind: 'web'; url: string}
  | {kind: 'browser'; url: string}
  | {kind: 'file'; rel: string; at: number};

/** A web address typed in full, such as https://example.com or www.example.com, to open in the Browser. */
function webAddress(text: string): string | undefined {
  if (/\s/.test(text)) {
    return undefined;
  }
  const typed = /^www\./i.test(text) ? `https://${text}` : text;
  if (!/^https?:\/\/[^/]+\.[^/]+/i.test(typed)) {
    return undefined;
  }
  try {
    return new URL(typed).href;
  } catch {
    return undefined;
  }
}

/**
 * The panel's New tab, as a browser's: one search box that goes to any file in the project or to a local page, the
 * views to open, the pages running services serve, and the tabs closed lately. Whatever is picked takes the New
 * tab's place.
 */
export function NewTabBody({view}: {view: SessionView}) {
  const path = view.path;
  const git = useStore(s => s.git[path]);
  const open = useStore(s => s.panelTabs[path]);
  const closed = useStore(s => s.panelClosed[path]);
  const services = useServices(path);
  const pages = useStore(
    s => s.browserTabs.filter(tab => tab.session === path).length,
  );
  const views = panelViews(view, open);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(0);
  const [files, setFiles] = useState<string[]>();

  useEffect(() => {
    let live = true;
    trivium.projectFiles(path, false).then(
      tree => live && setFiles(tree.files),
      () => live && setFiles([]),
    );
    return () => {
      live = false;
    };
  }, [path]);

  const text = query.trim();
  const address = localAddress(text);
  const web = address ? undefined : webAddress(text);
  const results: Result[] = address
    ? [
        {kind: 'web', url: address},
        {kind: 'browser', url: address},
      ]
    : web
      ? [{kind: 'browser', url: web}]
      : matchFiles(files ?? [], text).map(match => ({kind: 'file', ...match}));
  const current = Math.min(picked, Math.max(results.length - 1, 0));
  const go = (result: Result) =>
    void openFromNewTab(
      path,
      result.kind === 'web'
        ? {
            kind: 'file',
            path: result.url,
            name: new URL(result.url).host,
            web: true,
          }
        : result.kind === 'browser'
          ? {kind: 'browser', url: result.url, name: new URL(result.url).host}
          : {
              kind: 'file',
              path: result.rel,
              name: baseOf(result.rel),
              web: false,
            },
    );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      setPicked(Math.min(current + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      setPicked(Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && results[current]) {
      go(results[current]);
    } else if (event.key === 'Escape' && query) {
      setQuery('');
      event.stopPropagation();
    } else {
      return;
    }
    event.preventDefault();
  };

  const changes = git ? changedCount(git) : view.changes.length;
  const running = services.filter(service => service.url && !service.stopping);
  const status: Record<string, string> = {
    git:
      changes === 0
        ? t('No changes')
        : t(changes === 1 ? '1 change' : '{n} changes', {n: changes}),
    files: t('Every file in the project'),
    services: services.length
      ? t('{services} running', {services: serviceCount(services.length)})
      : t('Nothing running'),
    terminal: t('A shell in the project folder'),
    browser:
      pages === 0
        ? t('Pages you and the agent can use')
        : t(pages === 1 ? '1 page open' : '{n} pages open', {n: pages}),
  };
  const recent = (closed ?? []).slice(-CLOSED_SHOWN).reverse();

  return (
    <div className="newtab">
      <label className="newtab-go">
        <SearchIcon size={15} />
        <input
          type="text"
          data-path={path}
          value={query}
          placeholder={t('Go to a file or address')}
          aria-label={t('Go to a file or address')}
          autoComplete="off"
          spellCheck={false}
          // A New tab is opened to type in, as a browser's is.
          autoFocus
          onChange={event => {
            setQuery(event.target.value);
            setPicked(0);
          }}
          onKeyDown={onKeyDown}
        />
        {!query && <kbd className="newtab-kbd">{keyCombo(['⌘', 'P'])}</kbd>}
      </label>

      {text ? (
        <div
          className="newtab-results"
          role="listbox"
          aria-label={t('Go to a file or address')}
        >
          {results.map((result, index) => (
            <button
              type="button"
              role="option"
              aria-selected={index === current}
              key={
                result.kind === 'file'
                  ? result.rel
                  : `${result.kind}:${result.url}`
              }
              className={`newtab-item${index === current ? ' picked' : ''}`}
              onMouseMove={() => index !== current && setPicked(index)}
              onClick={() => go(result)}
            >
              {result.kind === 'web' ? (
                <>
                  <EyeIcon size={14} />
                  <span className="newtab-name">
                    {t('Preview {address}', {
                      address: shortAddress(result.url),
                    })}
                  </span>
                </>
              ) : result.kind === 'browser' ? (
                <>
                  <GlobeIcon size={14} />
                  <span className="newtab-name">
                    {t('Open {address} in Browser', {
                      address: shortAddress(result.url),
                    })}
                  </span>
                </>
              ) : (
                <>
                  <FileIcon size={14} />
                  <FileName
                    rel={result.rel}
                    at={result.at}
                    length={text.length}
                  />
                  <span className="newtab-where">{dirOf(result.rel)}</span>
                </>
              )}
              <span className="newtab-hint">{keyName('↵')}</span>
            </button>
          ))}
          {!results.length && (
            <p className="newtab-empty">
              {files
                ? t('No file in the project matches “{query}”.', {query: text})
                : t('Looking through the project…')}
            </p>
          )}
          {results.length > 0 && (
            <p className="newtab-keys">
              <span>{t('{keys} to choose', {keys: '↑ ↓'})}</span>
              <span>{t('{key} to open', {key: keyName('↵')})}</span>
              <span>{t('{key} to clear', {key: keyName('esc')})}</span>
            </p>
          )}
        </div>
      ) : (
        <>
          <section>
            <h3 className="newtab-head">{t('Views')}</h3>
            <div className="newtab-views">
              {VIEWS.map(name => (
                <button
                  key={name}
                  type="button"
                  className="newtab-view"
                  onClick={() =>
                    void openFromNewTab(
                      path,
                      // A Browser with no page opens a new one, ready for an address.
                      name === 'browser' && !pages
                        ? {kind: 'browser', url: 'about:blank', name: ''}
                        : {kind: 'view', view: name},
                    )
                  }
                >
                  <span className="newtab-view-top">
                    {viewIcon(name, 16)}
                    {views.includes(name) && (
                      <span className="newtab-open">{t('Open')}</span>
                    )}
                  </span>
                  <span className="newtab-view-name">
                    {t(VIEW_NAMES[name])}
                  </span>
                  <span className="newtab-view-status">{status[name]}</span>
                </button>
              ))}
            </div>
          </section>

          {running.length > 0 && (
            <section>
              <h3 className="newtab-head">{t('Running')}</h3>
              {running.map(service => (
                <button
                  key={service.id}
                  type="button"
                  className="newtab-item"
                  onClick={() =>
                    void openFromNewTab(path, {
                      kind: 'file',
                      path: service.url!,
                      name: new URL(service.url!).host,
                      web: true,
                    })
                  }
                >
                  <GlobeIcon size={14} />
                  <span className="newtab-name mono">
                    {shortAddress(service.url!)}
                  </span>
                  <span className="newtab-where">
                    {serviceName(service)} ·{' '}
                    <span className="mono">{service.command}</span>
                  </span>
                  <span className="newtab-hint">{t('Preview')}</span>
                </button>
              ))}
            </section>
          )}

          {recent.length > 0 && (
            <section>
              <h3 className="newtab-head">{t('Recently closed')}</h3>
              {recent.map(tab => (
                <button
                  key={
                    tab.kind === 'view'
                      ? tab.view
                      : tab.kind === 'browser'
                        ? `browser:${tab.url}`
                        : tab.path
                  }
                  type="button"
                  className="newtab-item"
                  onClick={() => void openFromNewTab(path, tab)}
                >
                  {tab.kind === 'view' ? (
                    viewIcon(tab.view, 14)
                  ) : tab.kind === 'browser' || tab.web ? (
                    <GlobeIcon size={14} />
                  ) : (
                    <FileIcon size={14} />
                  )}
                  <span
                    className={`newtab-name${tab.kind === 'file' ? ' mono' : ''}`}
                  >
                    {tab.kind === 'view' ? t(VIEW_NAMES[tab.view]) : tab.name}
                  </span>
                  <span className="newtab-where">
                    {whereClosed(tab, view.cwd)}
                  </span>
                  <span className="newtab-hint">{t('Reopen')}</span>
                </button>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** A found file's name, with the text typed marked in it. */
function FileName({
  rel,
  at,
  length,
}: {
  rel: string;
  at: number;
  length: number;
}) {
  const name = baseOf(rel);
  return (
    <span className="newtab-name mono">
      {at < 0 ? (
        name
      ) : (
        <>
          {name.slice(0, at)}
          <mark>{name.slice(at, at + length)}</mark>
          {name.slice(at + length)}
        </>
      )}
    </span>
  );
}
