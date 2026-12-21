import type {GitArea, GitCommitFile, SessionView} from '../shared/protocol.ts';

/** Open or closed as the user last set it for this session; otherwise open once the session has changes to show. */
export function panelOpen(
  view: Pick<SessionView, 'changes'>,
  hidden: boolean | undefined,
): boolean {
  return hidden === undefined ? view.changes.length > 0 : !hidden;
}

/**
 * What the tabbed panel can show: Source Control (the repository's changes, commits and history, or outside one this
 * session's edits), the project's files, files open to read, what commands left running, a shell for the user's own
 * commands, web pages in a browser the user and the agent share, or the New tab page that opens the others.
 */
export type PanelView =
  'git' | 'files' | 'preview' | 'services' | 'terminal' | 'browser' | 'newtab';

/**
 * The views in a session's tabbed panel: the ones open as tabs, in the order they were opened, or Source Control and
 * Files before the user changes them.
 */
export function panelViews(open: PanelView[] | undefined): PanelView[] {
  return open?.length ? open : ['git', 'files'];
}

/**
 * A closed panel tab, enough to open it again: a view, a file by its path (a previewed web page by its address), or a
 * Browser tab's page by its address.
 */
export type ClosedTab =
  | {kind: 'view'; view: PanelView}
  | {kind: 'file'; path: string; name: string; web: boolean}
  | {kind: 'browser'; url: string; name: string};

/**
 * A file picked in Files or Source Control, open beside the list in the same tab: a project file, a file git sees changed, a file of
 * a commit, a file that differs between two branches, by the commits their compare gave, or one of this session's edits outside
 * a repository.
 */
export type PickedFile =
  | {kind: 'project'; rel: string}
  | {kind: 'change'; rel: string; area: GitArea}
  | {kind: 'commit'; id: string; short: string; file: GitCommitFile}
  | {kind: 'compare'; from: string; to: string; file: GitCommitFile}
  | {kind: 'session'; path: string; rel: string};

/** A picked file's key, the same each time it is picked. */
export function pickedFileKey(file: PickedFile): string {
  const id =
    file.kind === 'project'
      ? file.rel
      : file.kind === 'change'
        ? `${file.area}:${file.rel}`
        : file.kind === 'commit'
          ? `${file.id}:${file.file.rel}`
          : file.kind === 'compare'
            ? `${file.from}..${file.to}:${file.file.rel}`
            : file.path;
  return `${file.kind}:${id}`;
}

/**
 * The keys of a session's panel tabs before the user's order: each view by its name, except Preview, which is a tab
 * per file while it has files, and Browser, a tab per page while it has pages.
 */
export function panelKeys(
  views: PanelView[],
  files: string[],
  pages: string[] = [],
): string[] {
  return views.flatMap(name =>
    name === 'preview' && files.length
      ? files.map(fileTabKey)
      : name === 'browser' && pages.length
        ? pages.map(browserTabKey)
        : [name],
  );
}

/** A Browser page's tab key, by its id. */
export function browserTabKey(id: string): string {
  return `browser:${id}`;
}

/** A page's name on its tab: its title, else its host, else "New page". */
export function pageName(page: {title: string; url: string}): string {
  if (page.title.trim()) {
    return page.title.trim();
  }
  try {
    const url = new URL(page.url);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.host;
    }
  } catch {
    // Not an address yet.
  }
  return '';
}

/** The keys with one tab in another's place, as the New tab becomes what it opens; just without it when the other is there already. */
export function replaceTab(keys: string[], from: string, to: string): string[] {
  return keys.includes(to)
    ? keys.filter(key => key !== from)
    : keys.map(key => (key === from ? to : key));
}

/** A file the New tab's search found: its path in the project, and where the text starts in its name. */
export interface FileMatch {
  rel: string;
  /** -1 when only its folders hold the text. */
  at: number;
}

/** Files whose name holds the text, those starting with it first, then files whose folders hold it; at most `limit`. */
export function matchFiles(
  files: string[],
  query: string,
  limit = 8,
): FileMatch[] {
  const text = query.trim().toLowerCase();
  if (!text) {
    return [];
  }
  const found: (FileMatch & {rank: number})[] = [];
  for (const rel of files) {
    const at = rel
      .slice(rel.lastIndexOf('/') + 1)
      .toLowerCase()
      .indexOf(text);
    if (at >= 0) {
      found.push({rel, at, rank: at === 0 ? 0 : 1});
    } else if (rel.toLowerCase().includes(text)) {
      found.push({rel, at: -1, rank: 2});
    }
  }
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.rel.length - b.rel.length ||
      a.rel.localeCompare(b.rel),
  );
  return found.slice(0, limit).map(({rel, at}) => ({rel, at}));
}

/**
 * The address typed, as a URL, when it is a page on this computer, such as localhost:5173 or 127.0.0.1:8080/login.
 * Anything else is a file name to look for: only local pages open in Preview, as the services serve them.
 */
export function localAddress(text: string): string | undefined {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) {
    return undefined;
  }
  const scheme = /^https?:\/\//i.test(typed);
  let url: URL;
  try {
    url = new URL(scheme ? typed : `http://${typed}`);
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  const local =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '0.0.0.0';
  // Without a scheme, a local name needs its port, or to be localhost itself, so a file such as "app.localhost.ts" isn't taken for one.
  if (!local || (!scheme && !url.port && !/^localhost(\/|$)/i.test(typed))) {
    return undefined;
  }
  return url.href;
}

/** How many closed tabs a session remembers. */
export const CLOSED_TABS = 10;

/** A file's tab key, by its path, which stays the same when the file is opened again. */
export function fileTabKey(path: string): string {
  return `file:${path}`;
}

/**
 * Tabs in the order the user dragged them into. Tabs the order doesn't name, such as ones opened since, keep their
 * own order after the rest, as a browser opens a new tab at the end.
 */
export function orderTabs<T extends {key: string}>(
  tabs: T[],
  order: string[] | undefined,
): T[] {
  if (!order?.length) {
    return tabs;
  }
  const rank = new Map(order.map((key, index) => [key, index]));
  const known = tabs
    .filter(tab => rank.has(tab.key))
    .sort((a, b) => rank.get(a.key)! - rank.get(b.key)!);
  return [...known, ...tabs.filter(tab => !rank.has(tab.key))];
}

/** The keys with one moved to a new index, as a drag leaves them. */
export function moveTab(keys: string[], key: string, to: number): string[] {
  const rest = keys.filter(other => other !== key);
  if (rest.length === keys.length) {
    return keys;
  }
  const at = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/** Remembers a closed tab, most recent last, once each and at most `CLOSED_TABS`. */
export function withClosed(
  closed: ClosedTab[] | undefined,
  tab: ClosedTab,
): ClosedTab[] {
  return [...withoutClosed(closed, tab), tab].slice(-CLOSED_TABS);
}

/** Forgets a closed tab, as opening it again does. */
export function withoutClosed(
  closed: ClosedTab[] | undefined,
  tab: ClosedTab,
): ClosedTab[] {
  const same = (other: ClosedTab) =>
    other.kind === 'view' && tab.kind === 'view'
      ? other.view === tab.view
      : other.kind === 'file' && tab.kind === 'file'
        ? other.path === tab.path
        : other.kind === 'browser' &&
          tab.kind === 'browser' &&
          other.url === tab.url;
  return (closed ?? []).filter(other => !same(other));
}

/** The tab showing: the one the user picked while it is open, else the last one. */
export function shownView(
  views: PanelView[],
  picked: PanelView | undefined,
): PanelView {
  return picked && views.includes(picked) ? picked : views.at(-1)!;
}

/**
 * Whether a key pressed in the terminal goes to the app rather than the shell. Ctrl+` leaves the terminal everywhere.
 * On macOS the app's shortcuts use ⌘, which shells don't; elsewhere they use Ctrl, which shells do, so only the ones
 * no shell needs go to the app: Ctrl+, and Ctrl+Shift combinations other than copy and paste.
 */
export function terminalAppKey(
  event: {
    key: string;
    code: string;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  },
  mac: boolean,
): boolean {
  if (
    event.code === 'Backquote' &&
    event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    !event.shiftKey
  ) {
    return true;
  }
  if (mac) {
    return event.metaKey;
  }
  if (!event.ctrlKey || event.altKey || event.metaKey) {
    return false;
  }
  if (event.key === ',') {
    return true;
  }
  return event.shiftKey && !/^[cv]$/i.test(event.key);
}
