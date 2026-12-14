import {type ReactNode, useMemo, useRef, useState} from 'react';
import type {ReaderFile, SessionView} from '../../shared/protocol.ts';
import {
  BranchIcon,
  BrowserIcon,
  ChartIcon,
  CloseIcon,
  CodeIcon,
  EyeIcon,
  FileIcon,
  FolderIcon,
  GlobeIcon,
  ImageIcon,
  MoreIcon,
  PenIcon,
  PlusIcon,
  ReloadIcon,
  ServerIcon,
  TerminalIcon,
  UndoIcon,
} from '../icons.tsx';
import {
  browserTabKey,
  detailTabKey,
  type DetailTab,
  fileTabKey,
  liveChanges,
  orderTabs,
  pageName,
  type PanelView,
  panelViews,
  shownView,
} from '../panels.ts';
import {
  openNewTab,
  pickPreview,
  reopenPanelTab,
  selectDetail,
  selectPreview,
  setState,
  useStore,
} from '../store.ts';
import {BrowserBody, browserMenu} from './BrowserPanel.tsx';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';
import {FilesBody, FileTabBody} from './FilesPanel.tsx';
import {NewTabBody} from './NewTabPage.tsx';
import {PanelTabs, type TabSpec} from './PanelTabs.tsx';
import {hasSource, PreviewBody, previewMenu} from './PreviewPanel.tsx';
import {Resizer} from './Resizer.tsx';
import {ReviewBody} from './ReviewPanel.tsx';
import {ServicesBody, useServicesTone} from './ServicesPanel.tsx';
import {
  changedCount,
  ChangeTabBody,
  pathKey,
  SourceControlBody,
} from './SourceControl.tsx';
import {restartTerminal, TerminalBody} from './TerminalPanel.tsx';
import {transition} from '../transition.ts';
import {t} from '../i18n.tsx';
import {baseName} from '../format.ts';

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

const VIEW_ICONS: Record<PanelView, () => ReactNode> = {
  git: () => <BranchIcon size={14} />,
  files: () => <FolderIcon size={14} />,
  detail: () => <FileIcon size={14} />,
  preview: () => <EyeIcon size={14} />,
  services: () => <ServerIcon size={14} />,
  terminal: () => <TerminalIcon size={14} />,
  browser: () => <BrowserIcon size={14} />,
  review: () => <PenIcon size={14} />,
  newtab: () => <PlusIcon size={14} />,
};

function fileIcon(file: ReaderFile) {
  if (file.kind === 'web') {
    return <GlobeIcon size={14} />;
  }
  if (file.kind === 'diagram') {
    return <ChartIcon size={14} />;
  }
  if (file.kind === 'image') {
    return <ImageIcon size={14} />;
  }
  return <FileIcon size={14} />;
}

/** A picked file's path, on its tab's hover: a commit's file says which commit. */
function detailTitle(tab: DetailTab): string {
  return tab.kind === 'commit'
    ? `${tab.file.rel} ${t('in {commit}', {commit: tab.short})}`
    : tab.rel;
}

/** The More menu's entries for a file, without the last part, which opens another file. */
function fileMenu(path: string, file: ReaderFile): MenuEntry[] {
  const entries = previewMenu(path, file);
  return entries.slice(0, entries.lastIndexOf('separator'));
}

/**
 * The Code and Write apps' side panel. Its head holds the views open in it as tabs, as a browser holds pages. In
 * Code, Source Control (the repository's changes, commits and history), the project's files, the services its
 * commands left running, and each file open to preview in a tab of its own; the summary cards open them. In Write,
 * the documents rendered, and their edits to review once there are any.
 */
export function ChangesPanel({view}: {view: SessionView}) {
  const git = useStore(s => s.git[view.path]);
  const servicesTone = useServicesTone(view.path);
  const picked = useStore(s => s.panelTab[view.path]);
  const open = useStore(s => s.panelTabs[view.path]);
  const order = useStore(s => s.panelOrder[view.path]);
  const lastClosed = useStore(s => s.panelClosed[view.path]?.at(-1));
  const previews = useStore(s => s.previews[view.path]);
  const allPages = useStore(s => s.browserTabs);
  const activePage = useStore(s => s.browserActive[view.path]);
  const pages = useMemo(
    () => allPages.filter(page => page.session === view.path),
    [allPages, view.path],
  );
  const page = pages.find(each => each.id === activePage) ?? pages.at(-1);
  const details = useStore(s => s.details[view.path]);
  const detailTabs = details?.tabs ?? [];
  const detail =
    detailTabs.find(each => detailTabKey(each) === details?.active) ??
    detailTabs.at(-1);
  const views = panelViews(view, open);
  const tab = shownView(views, picked);
  const files = previews?.files ?? [];
  const file = files.find(f => f.id === previews?.active) ?? files.at(-1);
  // Rendered or source, by file path, for as long as the panel is open.
  const [sources, setSources] = useState<Record<string, boolean>>({});
  const source = Boolean(file && hasSource(file) && sources[file.path]);
  const [menu, setMenu] = useState<{x: number; y: number}>();
  // A click on the More button closes its menu on mousedown; the click that follows must not open it again.
  const closed = useRef(0);
  const pick = (next: PanelView, then?: () => void) =>
    transition('tab', () => {
      setState(s => ({panelTab: {...s.panelTab, [view.path]: next}}));
      then?.();
    });

  const tabs = orderTabs(
    views.flatMap((name): TabSpec[] =>
      name === 'browser' && pages.length
        ? pages.map(each => ({
            key: browserTabKey(each.id),
            name: pageName(each) || t('New page'),
            title: each.url === 'about:blank' ? undefined : each.url,
            icon: each.loading ? (
              <span className="panel-tab-spinner" aria-hidden="true" />
            ) : (
              <GlobeIcon size={14} />
            ),
            mark: each.agent ? (
              <span
                className="panel-tab-dot agent"
                role="img"
                aria-label={t('The agent is using this page')}
              />
            ) : undefined,
            current: tab === 'browser' && each.id === page?.id,
            select: () =>
              pick('browser', () =>
                setState(s => ({
                  browserActive: {...s.browserActive, [view.path]: each.id},
                })),
              ),
            closable: true,
            menu: browserMenu(each),
          }))
        : name === 'detail' && detailTabs.length
          ? detailTabs.map(each => {
              const key = detailTabKey(each);
              return {
                key,
                name: baseName(
                  each.kind === 'commit' ? each.file.rel : each.rel,
                ),
                title: detailTitle(each),
                icon: <FileIcon size={14} />,
                mono: true,
                current: tab === 'detail' && each === detail,
                select: () =>
                  pick('detail', () => selectDetail(view.path, key)),
                closable: true,
              };
            })
          : name === 'preview' && files.length
            ? files.map(each => ({
                key: fileTabKey(each.path),
                name: each.name,
                title: each.rel,
                icon: fileIcon(each),
                mono: each.kind !== 'web' && each.kind !== 'diagram',
                current: tab === 'preview' && each.id === file?.id,
                select: () =>
                  pick('preview', () => selectPreview(view.path, each.id)),
                closable: true,
                menu: fileMenu(view.path, each),
              }))
            : [
                {
                  key: name,
                  name: t(VIEW_NAMES[name]),
                  icon: VIEW_ICONS[name](),
                  badge: name === 'git' ? changedCount(git) : undefined,
                  mark:
                    name === 'services' && servicesTone ? (
                      <span
                        className={`panel-tab-dot ${servicesTone}`}
                        role="img"
                        aria-label={t(
                          servicesTone === 'bad'
                            ? 'Something stopped'
                            : 'Running',
                        )}
                      />
                    ) : undefined,
                  current: tab === name,
                  select: () => pick(name),
                  closable: name !== 'review',
                },
              ],
    ),
    order,
  );

  // Code's + opens the New tab page; Write's offers a file to open and the last tab closed.
  const newTab: MenuEntry[] = [
    {
      label: t('Open a file…'),
      icon: <FileIcon size={14} />,
      onSelect: () => void pickPreview(view.path),
    },
    'separator',
    {
      label: t('Reopen closed tab'),
      icon: <UndoIcon size={14} />,
      hint: lastClosed
        ? lastClosed.kind === 'view'
          ? t(VIEW_NAMES[lastClosed.view])
          : lastClosed.name
        : undefined,
      disabled: !lastClosed,
      onSelect: () => reopenPanelTab(view.path),
    },
  ];

  return (
    <aside className="changes" aria-label={t(VIEW_NAMES[tab])}>
      <Resizer target="panel" />
      <div
        className={`panel-head${tab === 'preview' || tab === 'browser' ? ' is-flush' : ''}`}
      >
        <PanelTabs
          path={view.path}
          tabs={tabs}
          newTab={view.app === 'code' ? () => openNewTab(view.path) : newTab}
        />
        <div className="panel-tools">
          {tab === 'preview' && file && hasSource(file) && (
            <button
              type="button"
              className="icon-btn"
              aria-pressed={source}
              aria-label={t('Show source')}
              title={t(source ? 'Show it rendered' : 'Show source')}
              onClick={() => setSources({...sources, [file.path]: !source})}
            >
              <CodeIcon size={15} />
            </button>
          )}
          {tab === 'terminal' && (
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Restart terminal')}
              title={t('Restart terminal')}
              onClick={() => restartTerminal(view.path, view.cwd)}
            >
              <ReloadIcon size={14} />
            </button>
          )}
          {tab === 'preview' && (
            <button
              type="button"
              className="icon-btn"
              aria-label={t('More')}
              title={t('More')}
              aria-expanded={Boolean(menu)}
              onClick={event => {
                if (Date.now() - closed.current < 300) {
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                setMenu({x: rect.right, y: rect.bottom + 6});
              }}
            >
              <MoreIcon size={16} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Hide panel')}
            title={t('Hide panel')}
            onClick={() =>
              setState(s => ({
                changesHidden: {...s.changesHidden, [view.path]: true},
              }))
            }
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>
      {tab === 'newtab' ? (
        <NewTabBody key={view.path} view={view} />
      ) : tab === 'services' ? (
        <ServicesBody view={view} />
      ) : tab === 'terminal' ? (
        <TerminalBody view={view} />
      ) : tab === 'browser' ? (
        <BrowserBody view={view} />
      ) : tab === 'files' ? (
        <FilesBody key={view.path} view={view} git={git} />
      ) : tab === 'detail' ? (
        detail?.kind === 'project' ? (
          <FileTabBody
            key={`${view.path}\n${detailTabKey(detail)}`}
            view={view}
            git={git}
            rel={detail.rel}
          />
        ) : detail ? (
          <ChangeTabBody
            key={`${view.path}\n${detailTabKey(detail)}`}
            view={view}
            git={git}
            tab={detail}
          />
        ) : null
      ) : tab === 'review' ? (
        <ReviewBody
          view={view}
          current={
            liveChanges(view).find(
              change => file && pathKey(change.path) === pathKey(file.path),
            )?.path
          }
        />
      ) : tab === 'preview' ? (
        <PreviewBody path={view.path} file={file} source={source} />
      ) : (
        <SourceControlBody key={view.path} view={view} git={git} />
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          align="right"
          label={t('More')}
          entries={previewMenu(view.path, file)}
          onClose={() => {
            closed.current = Date.now();
            setMenu(undefined);
          }}
        />
      )}
    </aside>
  );
}
