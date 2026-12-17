import {type ReactNode, useMemo, useRef, useState} from 'react';
import type {
  GitStatus,
  ReaderFile,
  SessionView,
} from '../../shared/protocol.ts';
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
  PlusIcon,
  ReloadIcon,
  ServerIcon,
  TerminalIcon,
} from '../icons.tsx';
import {
  browserTabKey,
  fileTabKey,
  orderTabs,
  pageName,
  type PanelView,
  panelViews,
  type PickedFile,
  pickedFileKey,
  shownView,
} from '../panels.ts';
import {openNewTab, selectPreview, setState, useStore} from '../store.ts';
import {BrowserBody, browserMenu} from './BrowserPanel.tsx';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';
import {FilesBody, ProjectFileView} from './FilesPanel.tsx';
import {NewTabBody} from './NewTabPage.tsx';
import {PanelTabs, type TabSpec} from './PanelTabs.tsx';
import {hasSource, PreviewBody, previewMenu} from './PreviewPanel.tsx';
import {Resizer} from './Resizer.tsx';
import {ServicesBody, useServicesTone} from './ServicesPanel.tsx';
import {
  changedCount,
  ChangeFileView,
  SourceControlBody,
} from './SourceControl.tsx';
import {restartTerminal, TerminalBody} from './TerminalPanel.tsx';
import {transition} from '../transition.ts';
import {t} from '../i18n.tsx';
import {styleVars} from '../ui/style-vars.ts';

const VIEW_NAMES: Record<PanelView, string> = {
  git: 'Source Control',
  files: 'Files',
  preview: 'Preview',
  services: 'Services',
  terminal: 'Terminal',
  browser: 'Browser',
  newtab: 'New tab',
};

const VIEW_ICONS: Record<PanelView, () => ReactNode> = {
  git: () => <BranchIcon size={14} />,
  files: () => <FolderIcon size={14} />,
  preview: () => <EyeIcon size={14} />,
  services: () => <ServerIcon size={14} />,
  terminal: () => <TerminalIcon size={14} />,
  browser: () => <BrowserIcon size={14} />,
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

/** The More menu's entries for a file, without the last part, which opens another file. */
function fileMenu(path: string, file: ReaderFile): MenuEntry[] {
  const entries = previewMenu(path, file);
  return entries.slice(0, entries.lastIndexOf('separator'));
}

const PICKED_PANE =
  'relative flex min-w-0 basis-(--file-width) flex-col border-l border-line';

/**
 * A file picked in Files or Source Control, in the same tab beside the list it came from, so the list stays in view.
 * Its left edge drags to make it wider or narrower; it starts at three fifths of the tab.
 */
function PickedFilePane({
  view,
  git,
  file,
}: {
  view: SessionView;
  git: GitStatus | null | undefined;
  file: PickedFile;
}) {
  const key = `${view.path}\n${pickedFileKey(file)}`;
  const width = useStore(s => s.fileWidth);
  return (
    <div
      className={PICKED_PANE}
      style={styleVars({'--file-width': width ? `${width}px` : '60%'})}
    >
      <Resizer target="file" />
      {file.kind === 'project' ? (
        <ProjectFileView key={key} view={view} git={git} rel={file.rel} />
      ) : (
        <ChangeFileView key={key} view={view} git={git} picked={file} />
      )}
    </div>
  );
}

/**
 * Code's side panel. Its head holds the views open in it as tabs, as a browser holds pages: Source Control (the
 * repository's changes, commits and history), the project's files, the services its commands left running, and each
 * file open to preview in a tab of its own; the summary cards open them. A file picked in Files or Source Control
 * opens in the same tab, beside the list.
 */
export function ChangesPanel({view}: {view: SessionView}) {
  const git = useStore(s => s.git[view.path]);
  const servicesTone = useServicesTone(view.path);
  const picked = useStore(s => s.panelTab[view.path]);
  const open = useStore(s => s.panelTabs[view.path]);
  const order = useStore(s => s.panelOrder[view.path]);
  const previews = useStore(s => s.previews[view.path]);
  const allPages = useStore(s => s.browserTabs);
  const activePage = useStore(s => s.browserActive[view.path]);
  const pages = useMemo(
    () => allPages.filter(page => page.session === view.path),
    [allPages, view.path],
  );
  const page = pages.find(each => each.id === activePage) ?? pages.at(-1);
  const pickedFile = useStore(s => s.pickedFiles[view.path]);
  const views = panelViews(open);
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
                closable: true,
              },
            ],
    ),
    order,
  );

  return (
    <aside className="changes" aria-label={t(VIEW_NAMES[tab])}>
      <Resizer target="panel" />
      <div
        className={`panel-head${tab === 'preview' || tab === 'browser' ? ' is-flush' : ''}`}
      >
        <PanelTabs
          path={view.path}
          tabs={tabs}
          newTab={() => openNewTab(view.path)}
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
      ) : tab === 'preview' ? (
        <PreviewBody path={view.path} file={file} source={source} />
      ) : (
        // The same wrapper with or without a picked file, so opening one keeps the list as it was.
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-40 flex-1 flex-col">
            {tab === 'files' ? (
              <FilesBody key={view.path} view={view} git={git} />
            ) : (
              <SourceControlBody key={view.path} view={view} git={git} />
            )}
          </div>
          {pickedFile && (
            <PickedFilePane view={view} git={git} file={pickedFile} />
          )}
        </div>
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
