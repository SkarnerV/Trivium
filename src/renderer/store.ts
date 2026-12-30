import {useSyncExternalStore} from 'react';
import {type AgentInfo, parseAgentKey} from '../shared/acp-agents.ts';
import type {
  AppId,
  AttachmentInfo,
  BrowserTab,
  Draft,
  LineMention,
  TriviumApi,
  TriviumSettings,
  LoginEvent,
  DialogRequest,
  GitStatus,
  HostEvent,
  ModelOption,
  NewSessionInput,
  ReaderFile,
  ReaderSelection,
  ServiceInfo,
  InfraInfo,
  LaunchState,
  LaunchTaskList,
  TrustRequest,
  Notice,
  SessionStatus,
  SessionSummary,
  SessionView,
  TranscriptImage,
  ProviderQuota,
  ProxyExchangeSummary,
  ProxyStatus,
  ReleaseInfo,
  UpdateStatus,
} from '../shared/protocol.ts';
import {type Locale, resolveLocale, setLocale, t} from '../shared/i18n.ts';
import type {PermissionModeId} from '../shared/permissions.ts';
import {DEFAULT_THEME, type Theme} from '../shared/theme-colors.ts';
import type {ThemeState} from '../shared/theme-file.ts';
import {
  browserTabKey,
  type ClosedTab,
  type PickedFile,
  pickedFileKey,
  fileTabKey,
  orderTabs,
  panelKeys,
  type PanelView,
  panelViews,
  replaceTab,
  shownView,
  withClosed,
  withoutClosed,
} from './panels.ts';
import {addAgentPrompt} from './add-agent.ts';
import {canvasWrites, type DrawnDiagram} from './preview.ts';
import type {BranchCompareState} from './branch-compare.ts';
import type {SubagentTarget} from './session-subagents.ts';
import {
  type Split,
  placeInSplit,
  showInSplit,
  visibleSessions,
  withoutSessions,
} from './split.ts';
import {
  askingPaths,
  nextThread,
  threadList,
  type ThreadMark,
} from './threads.ts';
import {transition} from './transition.ts';
import {
  type ColorScheme,
  globalVars,
  type Palette,
  resolveScheme,
  themedPalette,
} from './theme.ts';
import {applyStyleVars} from './ui/style-vars.ts';
import {baseName} from './format.ts';

declare global {
  interface Window {
    trivium: TriviumApi;
  }
}

export const trivium = window.trivium;

/** A notice as the window shows it, which can offer to do something about what it says. */
export interface ShownNotice extends Notice {
  action?: {label: string; run: () => void};
}

export interface State {
  /** Always Code. Preferences saved while Research or Write was showing load as Code. */
  app: AppId;
  /** The session shown in each app, by session path; in a split, the focused one. */
  selected: Partial<Record<AppId, string>>;
  /** The two sessions side by side in each app, left first; unset when the app shows one. */
  split: Partial<Record<AppId, Split>>;
  sessions: SessionSummary[];
  views: Record<string, SessionView>;
  dialogs: DialogRequest[];
  notices: ShownNotice[];
  /** pi's models. Those of other agents come with each of `agents`. */
  models: ModelOption[];
  /** The agents other than pi that the user added. */
  agents: AgentInfo[];
  folded: boolean;
  peek: boolean;
  /** Project groups folded in the sidebar, keyed "app:cwd". */
  collapsed: Record<string, boolean>;
  /** Project groups kept at the top of the sidebar, keyed "app:cwd". */
  pinnedProjects: Record<string, boolean>;
  /** Sessions kept at the top of their project, by session path. */
  pinnedSessions: Record<string, boolean>;
  /** The sessions settled in the thread inbox, or brought back there, by session path. */
  threadMarks: Record<string, ThreadMark>;
  /** Widths the user dragged the sidebar and the right panel to; unset means the default. */
  sidebarWidth?: number;
  panelWidth?: number;
  /** How wide a file picked in Files or Source Control shows beside the list, as the user dragged it. */
  fileWidth?: number;
  /** Width the user dragged the left half of a split to; unset means half the room. */
  splitWidth?: number;
  /** Sessions whose side panel the user closed (true) or opened (false); unset follows whether it has content. */
  changesHidden: Record<string, boolean>;
  /** The views open as tabs in each session's panel, oldest first; unset opens the one it has most to show in. */
  panelTabs: Record<string, PanelView[]>;
  /** The panel tab the user picked for each session; unset shows the last one. */
  panelTab: Record<string, PanelView>;
  /** The order the user dragged each session's panel tabs into, by tab key; tabs it doesn't name go after, as opened. */
  panelOrder: Record<string, string[]>;
  /** Each session's closed panel tabs, last closed last, to open again. */
  panelClosed: Record<string, ClosedTab[]>;
  /** The tab each session's New tab was opened from, to go back to when it closes: a view, and Preview's file. */
  panelBack: Record<string, {view: PanelView; preview?: string}>;
  /** Sessions showing the summary cards beside the conversation. */
  /** The subagent whose own session shows in a drawer beside each session's thread. */
  subagentShown: Record<string, SubagentTarget>;
  /** The files open in each session's Preview panel, oldest first, and the one showing. */
  previews: Record<string, {files: ReaderFile[]; active?: string}>;
  /** The file picked in each session's Files or Source Control, open beside the list in the same tab. */
  pickedFiles: Record<string, PickedFile>;
  /** The refs each session's Source Control compares, while it shows the compare in place of its list. */
  branchCompare: Record<string, BranchCompareState>;
  /** Every page open in a Browser tab, in every session, oldest first, as main keeps them. */
  browserTabs: BrowserTab[];
  /** The page each session's Browser shows, by its id. */
  browserActive: Record<string, string>;
  /** The repository each Code session works in, by session path; null when it is in none. */
  git: Record<string, GitStatus | null>;
  /** What each session's commands left running, by session path, whether or not the session is loaded. */
  services: Record<string, ServiceInfo[]>;
  /** What the Launch button started: Compose projects and apps on their way up or that ended badly. */
  launch: LaunchState;
  /** What each session's tasks.json offers to launch. */
  launchTasks: Record<string, LaunchTaskList>;
  /** The services whose command and log show in each session's Services tab, by row key. */
  openServices: Record<string, string[]>;
  overlay: 'new' | 'search' | 'archived' | null;
  /** The project the new-session surface starts with picked: a folder, null for no project, undefined for the usual one. */
  newIn?: string | null;
  /** The model a new session would start with, while the new-session surface shows. */
  newModel?: string;
  /** What the provider of the model in use said about its limits; no `answer` when it reports none. */
  quota?: {model: string; answer?: ProviderQuota; checking: boolean};
  page: 'main' | 'settings' | 'memory';
  settingsSection: SettingsSection;
  settings?: TriviumSettings;
  /** The language the interface is in, from the settings; the whole app renders again when it changes. */
  locale: Locale;
  /** The colors in use, from the Theme setting and, on Auto, the system's appearance. */
  scheme: ColorScheme;
  /** The theme file and the presets saved, once read. */
  theme?: ThemeState;
  /** The theme's colors in the scheme in use. */
  palette: Palette;
  /** Text to put in a session's message box when it next shows. */
  drafts: Record<string, Draft>;
  /** Messages written while a session ran, by session path, oldest first. They go out one by one as its runs end. */
  queued: Record<string, QueuedMessage[]>;
  /** Sessions whose queue waits for the user, after a stop or a failed send; only ever ones with messages queued. */
  held: Record<string, boolean>;
  /** Projects asking to load their .pi resources, oldest first. */
  trust: TrustRequest[];
  /** The transcript image open in the lightbox, and the session it belongs to. */
  preview?: {path: string; image: TranscriptImage};
  /** What is selected in the frame Preview shows a file in, by that file's id. */
  readerSelection?: ReaderSelection;
  /** The drawn diagram open in the lightbox, and the session whose Preview panel it can move to, if any. */
  diagram?: DrawnDiagram & {path?: string};
  /** A question waiting for Confirm or Cancel. */
  confirm?: ConfirmRequest;
  /** The provider login in progress, and what it last reported. */
  login?: {providerId: string; name: string; events: LoginEvent[]};
  /** Whether a newer Trivium is out, and how far installing it has got. */
  update: UpdateStatus;
  /** The API proxy, once Settings has asked about it. */
  proxy?: ProxyStatus;
  /** The requests the API proxy recorded, newest first, once its Requests view has asked for them. */
  proxyLog?: ProxyExchangeSummary[];
}

export interface QueuedMessage extends Draft {
  id: number;
  /** The host has it and has not said what became of it. It keeps its place until then. */
  sending?: boolean;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  /** Files it is about, listed below the message. */
  files?: string[];
  /** The action can be undone, so its button isn't the red one. */
  safe?: boolean;
  resolve: (ok: boolean) => void;
}

/** As many requests as the main process keeps. */
const PROXY_LOG_LIMIT = 200;

/** Code's own settings, each on a page of its own, all in Code's colors. */
export const CODE_SECTIONS = ['agent', 'extensions', 'skills'] as const;

export type CodeSection = (typeof CODE_SECTIONS)[number];

export type SettingsSection =
  | 'general'
  | 'theme'
  | 'models'
  | 'connectors'
  | 'proxy'
  | 'limits'
  | 'usage'
  | 'shortcuts'
  | CodeSection
  | 'about';

export function isCodeSection(
  section: SettingsSection,
): section is CodeSection {
  return (CODE_SECTIONS as readonly string[]).includes(section);
}

const PREFS_KEY = 'trivium.prefs';

const PREF_KEYS = [
  'folded',
  'selected',
  'split',
  'collapsed',
  'pinnedProjects',
  'pinnedSessions',
  'threadMarks',
  'sidebarWidth',
  'panelWidth',
  'fileWidth',
  'splitWidth',
] as const;

function loadPrefs(): Pick<State, (typeof PREF_KEYS)[number]> {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(PREFS_KEY) ?? '{}',
    ) as Partial<State>;
    return {
      folded: parsed.folded ?? false,
      selected: parsed.selected ?? {},
      split: parsed.split ?? {},
      collapsed: parsed.collapsed ?? {},
      pinnedProjects: parsed.pinnedProjects ?? {},
      pinnedSessions: parsed.pinnedSessions ?? {},
      threadMarks: parsed.threadMarks ?? {},
      sidebarWidth: parsed.sidebarWidth,
      panelWidth: parsed.panelWidth,
      fileWidth: parsed.fileWidth,
      splitWidth: parsed.splitWidth,
    };
  } catch {
    return {
      folded: false,
      selected: {},
      split: {},
      collapsed: {},
      pinnedProjects: {},
      pinnedSessions: {},
      threadMarks: {},
    };
  }
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');

/**
 * Puts the page in the scheme a theme setting shows, in the theme's colors. The dark tokens apply under
 * [data-color-scheme='dark'], and the theme's own over them.
 */
function applyColors(
  setting: TriviumSettings['theme'] | undefined,
  theme: Theme = DEFAULT_THEME,
): Pick<State, 'scheme' | 'palette'> {
  const scheme = resolveScheme(setting, systemDark.matches);
  const palette = themedPalette(scheme, theme);
  document.documentElement.dataset['colorScheme'] = scheme;
  applyStyleVars(document.documentElement, globalVars(palette));
  return {scheme, palette};
}

let state: State = {
  ...loadPrefs(),
  app: 'code',
  sessions: [],
  views: {},
  dialogs: [],
  notices: [],
  models: [],
  agents: [],
  peek: false,
  changesHidden: {},
  panelTabs: {},
  panelTab: {},
  panelOrder: {},
  panelClosed: {},
  panelBack: {},
  subagentShown: {},
  previews: {},
  pickedFiles: {},
  branchCompare: {},
  browserTabs: [],
  browserActive: {},
  git: {},
  services: {},
  launch: {infra: [], apps: [], shuttingDown: false},
  launchTasks: {},
  openServices: {},
  drafts: {},
  queued: {},
  held: {},
  trust: [],
  page: 'main',
  settingsSection: 'general',
  overlay: null,
  update: {state: 'idle'},
  locale: 'en',
  ...applyColors(undefined),
};

const listeners = new Set<() => void>();

// On Auto, the app turns light or dark with the system.
systemDark.addEventListener('change', () =>
  setState(applyColors(state.settings?.theme, state.theme?.theme)),
);

export function getState(): State {
  return state;
}

export function setState(
  patch: Partial<State> | ((current: State) => Partial<State>),
): void {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = {...state, ...next};
  if (PREF_KEYS.some(key => key in next)) {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify(
          Object.fromEntries(PREF_KEYS.map(key => [key, state[key]])),
        ),
      );
    } catch {
      // Preferences are a convenience; the app works without them.
    }
  }
  if ('app' in next || 'selected' in next || 'split' in next) {
    reportVisible();
  }
  if ('queued' in next || 'held' in next) {
    reportQueued();
  }
  for (const listener of listeners) {
    listener();
  }
}

let visibleKey: string | undefined;

/** Tells the host which sessions are on screen, so their runs finish read and they are never unloaded for being idle. */
function reportVisible(): void {
  const paths = visibleSessions(
    state.split[state.app],
    state.selected[state.app],
  );
  const key = paths.join('\n');
  if (key === visibleKey) {
    return;
  }
  visibleKey = key;
  void trivium.setVisible(paths).catch(console.error);
}

let queuedKey = '';

/**
 * Tells the host which sessions have messages that go out once their run ends, so a goal does not go on before them.
 * One on its way no longer counts: its run may end before the window hears that it began. The host learns that right
 * after it is handed the message, not before, when the goal would seem to have nothing left to wait for.
 */
function reportQueued(): void {
  queueMicrotask(() => {
    const paths = Object.entries(state.queued)
      .filter(
        ([path, list]) =>
          !state.held[path] && list.some(message => !message.sending),
      )
      .map(([path]) => path);
    const key = paths.join('\n');
    if (key === queuedKey) {
      return;
    }
    queuedKey = key;
    void trivium.setQueued(paths).catch(console.error);
  });
}

/** Calls `listener` after every change to the state, until the returned call; for what lives outside React. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useStore<T>(select: (state: State) => T): T {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
  );
}

const noticeTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function notify(
  message: string,
  level: Notice['level'] = 'error',
  extra: Pick<ShownNotice, 'copy' | 'action'> = {},
): string {
  const notice: ShownNotice = {
    id: crypto.randomUUID(),
    message,
    level,
    ...extra,
  };
  setState(s => ({notices: [...s.notices, notice]}));
  // A command to copy stays until it is dismissed.
  if (!extra.copy) {
    noticeTimers.set(
      notice.id,
      setTimeout(
        () => dismissNotice(notice.id),
        level === 'error' || extra.action ? 8000 : 4000,
      ),
    );
  }
  return notice.id;
}

/** Keeps a notice up until the user dismisses it, such as once they expand it to read. */
export function holdNotice(id: string): void {
  clearTimeout(noticeTimers.get(id));
  noticeTimers.delete(id);
}

export function dismissNotice(id: string): void {
  holdNotice(id);
  setState(s => ({notices: s.notices.filter(n => n.id !== id)}));
}

export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  // Electron prefixes IPC errors with the channel name.
  return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

/** Shows a subagent's own session in a drawer beside the thread, or in a window of its own. */
export function openSubagent(
  parent: string,
  target: SubagentTarget,
  newWindow: boolean,
): void {
  if (newWindow) {
    const title = [target.agent, target.label].filter(Boolean).join(' ');
    const view = getState().views[parent];
    const crumb = view
      ? `${view.chat ? t('Chats') : baseName(view.cwd)} / ${view.title}`
      : undefined;
    void attempt(() =>
      trivium.openSubagentWindow({
        parent,
        file: target.file,
        title,
        crumb,
      }),
    );
    return;
  }
  setState(s => ({subagentShown: {...s.subagentShown, [parent]: target}}));
}

export function closeSubagent(parent: string): void {
  setState(s => {
    const {[parent]: _closed, ...rest} = s.subagentShown;
    return {subagentShown: rest};
  });
}

export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (error) {
    notify(errorText(error));
    return undefined;
  }
}

function handleEvent(event: HostEvent): void {
  switch (event.type) {
    case 'sessions':
      setState({sessions: event.sessions});
      break;
    case 'view':
      putView(event.view);
      break;
    case 'run': {
      const shown = getState().views[event.path];
      const before =
        shown && event.rev > shown.rev ? shown.runs[event.index] : event.run;
      patchView(event.path, event.rev, `run ${event.index}`, view => {
        const runs = view.runs.slice();
        runs[event.index] = event.run;
        return {...view, runs};
      });
      for (const file of canvasWrites(before, event.run)) {
        openCanvas(event.path, file);
      }
      break;
    }
    case 'status':
      showStatus(event);
      break;
    case 'changes':
      patchView(event.path, event.rev, 'changes', view => ({
        ...view,
        changes: event.changes,
      }));
      break;
    case 'returned':
      returnMessage(event.path, event.draft);
      break;
    case 'git':
      setState(s => ({git: {...s.git, [event.path]: event.git}}));
      break;
    case 'dialog':
      setState(s => ({dialogs: withAsked(s.dialogs, [event.request])}));
      break;
    case 'dialog_closed':
      closedMeanwhile?.add(event.id);
      setState(s => ({dialogs: s.dialogs.filter(d => d.id !== event.id)}));
      break;
    case 'notice':
      notify(event.notice.message, event.notice.level, {
        copy: event.notice.copy,
      });
      break;
    case 'theme':
      // Its answer to a save still on its way would put back an older theme.
      if (!savingTheme) {
        showTheme(event.theme);
      }
      break;
    case 'login':
      setState(s =>
        s.login
          ? {login: {...s.login, events: [...s.login.events, event.event]}}
          : {},
      );
      break;
    case 'agents':
      setState({agents: event.agents});
      break;
    case 'trust':
      setState(s => ({trust: withAsked(s.trust, [event.request])}));
      break;
    case 'trust_closed':
      closedMeanwhile?.add(event.id);
      setState(s => ({
        trust: s.trust.filter(request => request.id !== event.id),
      }));
      break;
    case 'reader_changed':
      void reloadPreview(event.id);
      break;
    case 'reader_selection':
      setState({readerSelection: event.selection});
      break;
    case 'services':
      setState({services: event.services});
      break;
    case 'browser':
      setBrowserTabs(event.tabs);
      break;
    case 'canvas_show':
      openCanvas(event.path, event.file);
      break;
    case 'browser_show':
      showBrowserPage(event.session, event.id);
      break;
    case 'browser_pointer':
      browserHooks.pointer?.(event.id, event.x, event.y);
      break;
    case 'launch':
      setState({launch: event.state});
      break;
    case 'proxy':
      setState({proxy: event.status});
      break;
    case 'proxy_log': {
      const log = getState().proxyLog;
      if (!log) {
        break;
      }
      const {exchange} = event;
      const known = log.some(item => item.id === exchange.id);
      setState({
        proxyLog: known
          ? log.map(item => (item.id === exchange.id ? exchange : item))
          : [exchange, ...log].slice(0, PROXY_LOG_LIMIT),
      });
      break;
    }
    case 'proxy_log_cleared':
      if (getState().proxyLog) {
        setState({proxyLog: []});
      }
      break;
    case 'update': {
      const before = getState().update;
      setState({update: event.update});
      if (
        event.update.state === 'available' &&
        !(
          before.state === 'available' &&
          before.release.version === event.update.release.version
        )
      ) {
        notify(
          t('Trivium {version} is available', {
            version: event.update.release.version,
          }),
          'info',
        );
      }
      break;
    }
    case 'focus_session':
      setState({page: 'main'});
      void openSession(event.path);
      break;
    case 'unloaded': {
      const gone = new Set(event.paths);
      setState(s => ({
        views: Object.fromEntries(
          Object.entries(s.views).filter(([path]) => !gone.has(path)),
        ),
      }));
      for (const path of gone) {
        recent.delete(path);
      }
      // The sessions on screen reload at once with the new setup.
      const {selected, split, app, page} = getState();
      const current = selected[app];
      if (current && gone.has(current) && page === 'main') {
        void loadSession(current, navigation);
      }
      const beside = split[app]?.find(path => path !== current);
      if (beside && gone.has(beside) && page === 'main') {
        void loadBeside(beside);
      }
      break;
    }
  }
}

interface Patch {
  rev: number;
  apply: (view: SessionView) => SessionView;
}

/** How many views are being read from the host, or read and waiting for the transition that shows them. */
let arriving = 0;
/** What events said about sessions while views were arriving, the newest of each kind, for a view read before it. */
const recent = new Map<string, Map<string, Patch>>();
/** The newest status of each session, by its place in the host's count. A view's own place is the one it was read at. */
const statusRevs = new Map<string, number>();

/** Reads views from the host. Call the `arrived` it hands over once they are shown. */
async function arrive<T>(
  read: () => Promise<T>,
): Promise<{result: T | undefined; arrived: () => void}> {
  arriving++;
  const result = await attempt(read);
  return {
    result,
    arrived: () => {
      if (!--arriving) {
        recent.clear();
      }
    },
  };
}

/** Changes a session's view as an event says, unless the view was read later than that; or a view still arriving. */
function patchView(
  path: string,
  rev: number,
  kind: string,
  apply: Patch['apply'],
): void {
  if (arriving) {
    const patches = recent.get(path) ?? new Map<string, Patch>();
    patches.set(kind, {rev, apply});
    recent.set(path, patches);
  }
  setState(s => {
    const view = s.views[path];
    return view && rev > view.rev
      ? {views: {...s.views, [path]: apply(view)}}
      : {};
  });
}

/** Shows a session's status, unless a newer one came first, and sends its next queued message if it is free. */
function showStatus(status: SessionStatus): void {
  const {path, rev, running, compacting, context, queue, title, suggestion} =
    status;
  const {goal, goalWaiting, handover} = status;
  if (
    rev <= Math.max(statusRevs.get(path) ?? 0, getState().views[path]?.rev ?? 0)
  ) {
    return;
  }
  statusRevs.set(path, rev);
  setState(s => ({
    sessions: s.sessions.map(session =>
      session.path === path ? {...session, running, title} : session,
    ),
  }));
  patchView(path, rev, 'status', view => ({
    ...view,
    running,
    compacting,
    context,
    queue,
    title,
    suggestion,
    goal,
    goalWaiting,
    handover,
  }));
  void sendNextQueued(path);
}

/**
 * The views with one read from the host put in, unless the one here was read later. Reading it and showing it take a
 * while, and what events said meanwhile goes on top.
 */
function withView(s: State, view: SessionView): State['views'] {
  const known = s.views[view.path];
  if (known && known.rev >= view.rev) {
    return s.views;
  }
  let next = view;
  if (known && (statusRevs.get(view.path) ?? 0) > view.rev) {
    const {running, compacting, context, queue, title, suggestion} = known;
    next = {...next, running, compacting, context, queue, title, suggestion};
    next = {...next, goal: known.goal, goalWaiting: known.goalWaiting};
  }
  for (const patch of recent.get(view.path)?.values() ?? []) {
    if (patch.rev > view.rev) {
      next = patch.apply(next);
    }
  }
  return {...s.views, [view.path]: next};
}

/** A session that turns out to be free, such as one opened again, goes on with its queue. */
function putView(view: SessionView): void {
  setState(s => ({views: withView(s, view)}));
  void sendNextQueued(view.path);
}

/** Stops a service; it leaves the list once its processes are gone. */
export async function stopService(id: string): Promise<void> {
  await attempt(() => trivium.stopService(id));
}

/** Reads what the project's tasks.json offers to launch, for the Launch menu and the Services tab. */
export async function loadLaunchTasks(path: string): Promise<void> {
  let list: LaunchTaskList;
  try {
    list = await trivium.launchTasks(path);
  } catch (error) {
    list = {
      file: '.vscode/tasks.json',
      tasks: [],
      hidden: 0,
      error: {message: errorText(error)},
    };
  }
  setState(s => ({launchTasks: {...s.launchTasks, [path]: list}}));
}

/** Tasks on their way to the main process, so a double click launches once. */
const launching = new Set<string>();

/** Runs a task at once; its progress shows on its row. */
export async function launchTask(path: string, label: string): Promise<void> {
  const key = `${path}\0${label}`;
  if (launching.has(key)) {
    return;
  }
  launching.add(key);
  await attempt(() => trivium.launchTask(path, label));
  launching.delete(key);
}

/** Shows or hides a service's command and log in the Services tab. */
export function toggleService(path: string, key: string): void {
  setState(s => {
    const open = s.openServices[path] ?? [];
    return {
      openServices: {
        ...s.openServices,
        [path]: open.includes(key)
          ? open.filter(other => other !== key)
          : [...open, key],
      },
    };
  });
}

/** Opens the Services tab on one service's command and log. */
export function showService(path: string, key: string): void {
  setState(s => ({openServices: {...s.openServices, [path]: [key]}}));
  showPanelView(path, 'services');
}

/** Stops a Compose project, asking first when other sessions use it too. */
export async function stopInfra(
  info: InfraInfo,
  sessionPath: string,
): Promise<void> {
  const others = info.holders.filter(holder => holder !== sessionPath);
  if (others.length) {
    const titles = others.map(
      holder =>
        getState().sessions.find(session => session.path === holder)?.title ??
        t('another session'),
    );
    const ok = await askConfirm({
      title: t(
        others.length === 1
          ? 'Stop {name} for 2 sessions?'
          : 'Stop {name} for {n} sessions?',
        {name: info.label, n: others.length + 1},
      ),
      message: t(
        '{sessions} use it too, and their apps lose it. Saved data is kept.',
        {sessions: titles.join(', ')},
      ),
      confirmLabel: t(others.length === 1 ? 'Stop for both' : 'Stop for all'),
    });
    if (!ok) {
      return;
    }
  }
  await attempt(() => trivium.stopInfra(info.project));
}

export async function checkInfra(project: string): Promise<void> {
  await attempt(() => trivium.checkInfra(project));
}

export async function dismissLaunch(
  path: string,
  label: string,
): Promise<void> {
  await attempt(() => trivium.dismissLaunch(path, label));
}

/** Reads a Code session's git status, keeping the one on screen when nothing changed. */
export async function refreshGit(path: string): Promise<void> {
  let git: GitStatus | null;
  try {
    git = await trivium.gitStatus(path);
  } catch {
    // A folder git cannot read shows no git info, as one outside a repository does.
    git = null;
  }
  if (JSON.stringify(git) !== JSON.stringify(state.git[path])) {
    setState(s => ({git: {...s.git, [path]: git}}));
  }
}

/** More than this, and opening another file closes the one opened longest ago. */
const MAX_PREVIEWS = 6;

/** Opens a file in a session's Preview panel and shows it there. Relative paths are from the session's project. */
export async function openPreview(path: string, file: string): Promise<void> {
  const opened = await attempt(() => trivium.openReader(path, file));
  if (opened) {
    showPreview(path, opened);
  }
}

/**
 * Shows a canvas the agent just wrote in the session's Preview panel. A canvas that can't be previewed, such as one
 * outside the project, stays where it is, with no error: the user didn't ask to open it.
 */
function openCanvas(path: string, file: string): void {
  trivium.openReader(path, file).then(
    opened => showPreview(path, opened),
    () => {},
  );
}

/** Lets the user pick any file to preview. */
export async function pickPreview(path: string): Promise<void> {
  const opened = await attempt(() => trivium.pickReaderFile(path));
  if (opened) {
    showPreview(path, opened);
  }
}

/** Opens a local service's page in a session's Preview panel. */
export function openWebPreview(path: string, url: string): void {
  const {host} = new URL(url);
  showPreview(path, {
    id: `web:${url}`,
    path: url,
    rel: url,
    name: host,
    kind: 'web',
    size: 0,
    mtime: Date.now(),
    url,
    scripts: true,
  });
}

let diagramTabs = 0;

/** A short fingerprint of a diagram's source, so the same diagram opened again goes to its tab. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Opens a drawn diagram in a tab of its own in a session's Preview panel, with its source as the source view. */
export function openDiagramPreview(path: string, diagram: DrawnDiagram): void {
  // Its first line, such as "sequenceDiagram", tells one diagram's tab from another's.
  const first = diagram.code
    .split('\n')
    .find(line => line.trim() && !line.trim().startsWith('%%'));
  showPreview(path, {
    id: `diagram:${++diagramTabs}`,
    path: `diagram:${fingerprint(diagram.code)}`,
    rel: first ? `${diagram.name} · ${first.trim()}` : diagram.name,
    name: diagram.name,
    kind: 'diagram',
    size: diagram.src.length,
    mtime: Date.now(),
    url: diagram.src,
    text: diagram.code,
    scripts: false,
  });
}

/** Whether main has the file open: local pages and drawn diagrams live only here. */
function inMain(id: string): boolean {
  return !id.startsWith('web:') && !id.startsWith('diagram:');
}

function showPreview(path: string, opened: ReaderFile): void {
  const files = getState().previews[path]?.files ?? [];
  // The same file opened again takes the old one's place, so it is never open twice.
  const same = files.find(file => file.path === opened.path);
  let next = same
    ? files.map(file => (file === same ? opened : file))
    : [...files, opened];
  const closing = same ? [same] : [];
  while (next.length > MAX_PREVIEWS) {
    closing.push(next[0]);
    next = next.slice(1);
  }
  for (const file of closing) {
    if (inMain(file.id)) {
      void trivium.closeReader(file.id).catch(() => {});
    }
  }
  transition('tab', () => {
    setState(s => ({
      previews: {...s.previews, [path]: {files: next, active: opened.id}},
    }));
    showPanelView(path, 'preview');
  });
}

function openViews(s: State, path: string): PanelView[] {
  return s.views[path]
    ? panelViews(s.panelTabs[path])
    : (s.panelTabs[path] ?? []);
}

/** Opens a view as a tab in a session's panel, or goes to its tab when it is open already, and shows the panel in place of a subagent's drawer. */
export function showPanelView(path: string, name: PanelView): void {
  setState(s => {
    const open = openViews(s, path);
    const {[path]: _drawer, ...subagentShown} = s.subagentShown;
    return {
      subagentShown,
      panelTabs: {
        ...s.panelTabs,
        [path]: open.includes(name) ? open : [...open, name],
      },
      panelTab: {...s.panelTab, [path]: name},
      changesHidden: {...s.changesHidden, [path]: false},
    };
  });
}

/** Closes a view's tab; the one beside it shows next. Closing the last tab hides the panel. */
export function closePanelView(path: string, name: PanelView): void {
  setState(s => {
    const open = openViews(s, path);
    const index = open.indexOf(name);
    const next = open.filter(other => other !== name);
    if (!next.length) {
      const {[path]: _, ...rest} = s.panelTabs;
      return {
        panelTabs: rest,
        changesHidden: {...s.changesHidden, [path]: true},
      };
    }
    const showing = shownView(open, s.panelTab[path]);
    return {
      panelTabs: {...s.panelTabs, [path]: next},
      panelTab: {
        ...s.panelTab,
        [path]:
          showing === name ? next[Math.min(index, next.length - 1)] : showing,
      },
    };
  });
}

export function selectPreview(path: string, id: string): void {
  transition('tab', () =>
    setState(s => ({
      previews: {
        ...s.previews,
        [path]: {files: s.previews[path]?.files ?? [], active: id},
      },
    })),
  );
}

/** Closes a file; the one beside it shows next. Closing the last one closes the Preview tab. */
export function closePreview(path: string, id: string): void {
  if (inMain(id)) {
    void trivium.closeReader(id).catch(() => {});
  }
  setState(s => {
    const files = s.previews[path]?.files ?? [];
    const index = files.findIndex(file => file.id === id);
    const next = files.filter(file => file.id !== id);
    const active =
      s.previews[path]?.active === id
        ? next[Math.min(index, next.length - 1)]?.id
        : s.previews[path]?.active;
    return {previews: {...s.previews, [path]: {files: next, active}}};
  });
  if (!getState().previews[path]?.files.length) {
    closePanelView(path, 'preview');
  }
}

/** Opens a file picked in Files or Source Control beside the list, in place of the one open there. */
export function openPickedFile(path: string, file: PickedFile): void {
  setState(s => ({pickedFiles: {...s.pickedFiles, [path]: file}}));
}

/** Closes the picked file, while it is still the one with this key. */
export function closePickedFile(path: string, key: string): void {
  const open = getState().pickedFiles[path];
  if (!open || pickedFileKey(open) !== key) {
    return;
  }
  setState(s => {
    const next = {...s.pickedFiles};
    delete next[path];
    return {pickedFiles: next};
  });
}

/** Shows a compare of two refs in the session's Source Control, in place of its list, closing the file open beside it. */
export function openBranchCompare(
  path: string,
  compare: BranchCompareState,
): void {
  setState(s => {
    const shown = s.pickedFiles[path];
    const pickedFiles = {...s.pickedFiles};
    if (shown && shown.kind !== 'compare' && shown.kind !== 'project') {
      delete pickedFiles[path];
    }
    return {
      branchCompare: {...s.branchCompare, [path]: compare},
      pickedFiles,
    };
  });
}

/** Goes back to the session's Source Control list, closing a file of the compare open beside it. */
export function closeBranchCompare(path: string): void {
  setState(s => {
    const branchCompare = {...s.branchCompare};
    delete branchCompare[path];
    const pickedFiles = {...s.pickedFiles};
    if (pickedFiles[path]?.kind === 'compare') {
      delete pickedFiles[path];
    }
    return {branchCompare, pickedFiles};
  });
}

/**
 * Closes panel tabs by key, as their close buttons, middle clicks and menu do: views by name, files by
 * `fileTabKey`. Each is remembered to open again, except a drawn diagram, which has no file to open.
 */
export function closePanelTabs(path: string, keys: string[]): void {
  for (const key of keys) {
    const file = getState().previews[path]?.files.find(
      open => fileTabKey(open.path) === key,
    );
    const page = getState().browserTabs.find(
      open => browserTabKey(open.id) === key,
    );
    let closed: ClosedTab | undefined;
    if (page) {
      if (page.url !== 'about:blank') {
        closed = {kind: 'browser', url: page.url, name: page.title || page.url};
      }
      closeBrowserPage(path, page.id);
    } else if (file) {
      if (file.kind !== 'diagram') {
        closed = {
          kind: 'file',
          path: file.path,
          name: file.name,
          web: file.kind === 'web',
        };
      }
      closePreview(path, file.id);
    } else if (key === 'newtab') {
      closeNewTab(path);
    } else if (!key.startsWith('file:') && !key.startsWith('browser:')) {
      closed = {kind: 'view', view: key as PanelView};
      closePanelView(path, key as PanelView);
      // Closing the Terminal tab ends its shell, as closing a terminal's tab does anywhere.
      if (key === 'terminal') {
        terminalHooks.close?.(path);
      }
    }
    if (closed) {
      setState(s => ({
        panelClosed: {
          ...s.panelClosed,
          [path]: withClosed(s.panelClosed[path], closed),
        },
      }));
    }
  }
}

/** The keys of a session's panel tabs, in the order they show. */
function shownKeys(s: State, path: string): string[] {
  const keys = panelKeys(
    openViews(s, path),
    (s.previews[path]?.files ?? []).map(file => file.path),
    pagesOf(s, path).map(page => page.id),
  );
  return orderTabs(
    keys.map(key => ({key})),
    s.panelOrder[path],
  ).map(tab => tab.key);
}

/**
 * Opens a session's New tab page, or goes to it when it is open already: there is one at a time. It remembers the
 * tab it was opened from, to go back to when it closes.
 */
export function openNewTab(path: string): void {
  const s = getState();
  const showing = shownView(openViews(s, path), s.panelTab[path]);
  const hidden = s.changesHidden[path] ?? false;
  if (showing !== 'newtab' && !hidden) {
    const back = {
      view: showing,
      preview: showing === 'preview' ? s.previews[path]?.active : undefined,
    };
    setState(now => ({panelBack: {...now.panelBack, [path]: back}}));
  }
  transition('tab', () => showPanelView(path, 'newtab'));
}

/** What the Terminal tab registers, so the store can end a shell without loading the terminal itself. */
export const terminalHooks: {close?: (path: string) => void} = {};

/** What the Browser tab registers: marking where the agent clicked in a page. */
export const browserHooks: {
  pointer?: (id: string, x: number, y: number) => void;
} = {};

/** A session's Browser pages, oldest first. */
export function pagesOf(s: State, path: string): BrowserTab[] {
  return s.browserTabs.filter(tab => tab.session === path);
}

/** Takes main's list of pages. A session whose page closed shows the one beside it. */
function setBrowserTabs(tabs: BrowserTab[]): void {
  setState(s => {
    const browserActive = {...s.browserActive};
    for (const [path, id] of Object.entries(browserActive)) {
      if (tabs.some(tab => tab.id === id)) {
        continue;
      }
      const before = pagesOf(s, path);
      const index = before.findIndex(tab => tab.id === id);
      const left = tabs.filter(tab => tab.session === path);
      const next = left[Math.min(Math.max(index, 0), left.length - 1)];
      if (next) {
        browserActive[path] = next.id;
      } else {
        delete browserActive[path];
      }
    }
    return {browserTabs: tabs, browserActive};
  });
}

/** Shows a page in its session's panel, opening the Browser view and the panel when they are closed. */
export function showBrowserPage(path: string, id: string): void {
  transition('tab', () => {
    setState(s => ({browserActive: {...s.browserActive, [path]: id}}));
    showPanelView(path, 'browser');
  });
}

/** Opens a page in a new Browser tab of a session and shows it; about:blank waits for an address. */
export async function openBrowserPage(
  path: string,
  url?: string,
): Promise<BrowserTab | undefined> {
  const opened = await attempt(() =>
    trivium.browserOpen(path, url && url !== 'about:blank' ? url : undefined),
  );
  if (!opened) {
    return undefined;
  }
  setState(s => ({
    browserTabs: s.browserTabs.some(tab => tab.id === opened.id)
      ? s.browserTabs
      : [...s.browserTabs, opened],
  }));
  showBrowserPage(path, opened.id);
  return opened;
}

/** Closes a page; the one beside it shows next. Closing the last one closes the Browser view. */
export function closeBrowserPage(path: string, id: string): void {
  void trivium.browserClose(id).catch(() => {});
  setBrowserTabs(getState().browserTabs.filter(tab => tab.id !== id));
  if (!pagesOf(getState(), path).length) {
    closePanelView(path, 'browser');
  }
}

/** Closes the New tab, going back to the tab it was opened from while that is still open. It isn't remembered as closed. */
function closeNewTab(path: string): void {
  const back = getState().panelBack[path];
  closePanelView(path, 'newtab');
  setState(s => {
    const {[path]: _, ...panelBack} = s.panelBack;
    if (
      !back ||
      s.changesHidden[path] ||
      !openViews(s, path).includes(back.view)
    ) {
      return {panelBack};
    }
    const files = s.previews[path]?.files ?? [];
    const preview =
      back.preview && files.some(file => file.id === back.preview)
        ? {previews: {...s.previews, [path]: {files, active: back.preview}}}
        : {};
    return {
      panelBack,
      panelTab: {...s.panelTab, [path]: back.view},
      ...preview,
    };
  });
}

/**
 * Opens a view, a project file or a local page from the New tab, which becomes it, in its place, as a browser's
 * address bar does. One open already is gone to instead, and the New tab closes.
 */
export async function openFromNewTab(
  path: string,
  tab: ClosedTab,
): Promise<void> {
  const before = shownKeys(getState(), path);
  let key: string;
  let view: PanelView;
  let shown = tab;
  if (tab.kind === 'view') {
    showPanelView(path, tab.view);
    [key, view] = [tab.view, tab.view];
  } else if (tab.kind === 'browser') {
    const opened = await openBrowserPage(path, tab.url);
    if (!opened) {
      return;
    }
    [key, view] = [browserTabKey(opened.id), 'browser'];
  } else if (tab.web) {
    openWebPreview(path, tab.path);
    [key, view] = [fileTabKey(tab.path), 'preview'];
  } else {
    const opened = await attempt(() => trivium.openReader(path, tab.path));
    if (!opened) {
      return;
    }
    showPreview(path, opened);
    [key, view] = [fileTabKey(opened.path), 'preview'];
    shown = {...tab, path: opened.path};
  }
  // Preview shows the file in its own transition; whichever lands first, the New tab is gone and the file's tab is picked.
  setState(s => {
    const {[path]: _, ...panelBack} = s.panelBack;
    const open: PanelView[] = openViews(s, path).filter(
      name => name !== 'newtab',
    );
    return {
      panelBack,
      panelTabs: {
        ...s.panelTabs,
        [path]: open.includes(view) ? open : [...open, view],
      },
      panelTab: {...s.panelTab, [path]: view},
      panelOrder: {...s.panelOrder, [path]: replaceTab(before, 'newtab', key)},
      panelClosed: {
        ...s.panelClosed,
        [path]: withoutClosed(s.panelClosed[path], shown),
      },
    };
  });
}

/** Opens the last closed tab again, where it was when the order remembers it. */
export function reopenPanelTab(path: string): void {
  const last = getState().panelClosed[path]?.at(-1);
  if (!last) {
    return;
  }
  setState(s => ({
    panelClosed: {
      ...s.panelClosed,
      [path]: (s.panelClosed[path] ?? []).slice(0, -1),
    },
  }));
  if (last.kind === 'view') {
    showPanelView(path, last.view);
  } else if (last.kind === 'browser') {
    void openBrowserPage(path, last.url);
  } else if (last.web) {
    openWebPreview(path, last.path);
  } else {
    void openPreview(path, last.path);
  }
}

/** Keeps the order the user dragged a session's panel tabs into. */
export function setPanelOrder(path: string, keys: string[]): void {
  setState(s => ({panelOrder: {...s.panelOrder, [path]: keys}}));
}

/** Puts a file's new state in place of its old one, wherever it is open; `id` is the one it had. */
function replacePreview(id: string, file: ReaderFile): void {
  setState(s => ({
    previews: Object.fromEntries(
      Object.entries(s.previews).map(([path, open]) => [
        path,
        open.files.some(f => f.id === id)
          ? {
              files: open.files.map(f => (f.id === id ? file : f)),
              active: open.active === id ? file.id : open.active,
            }
          : open,
      ]),
    ),
  }));
}

/** Reads a file again after it changed on disk. One that is gone stays as it was last seen. A page loads again. */
export async function reloadPreview(id: string): Promise<void> {
  if (id.startsWith('web:')) {
    const page = Object.values(state.previews)
      .flatMap(open => open.files)
      .find(f => f.id === id);
    if (page) {
      replacePreview(id, {...page, mtime: Date.now()});
    }
    return;
  }
  if (!inMain(id)) {
    return;
  }
  const file = await trivium.reloadReader(id).catch(() => undefined);
  if (file) {
    replacePreview(id, file);
  }
}

export async function setPreviewScripts(
  id: string,
  on: boolean,
): Promise<void> {
  const file = await attempt(() => trivium.setReaderScripts(id, on));
  if (file) {
    replacePreview(id, file);
  }
}

export async function refreshSessions(): Promise<SessionSummary[] | undefined> {
  const sessions = await attempt(() => trivium.listSessions());
  if (sessions) {
    setState({sessions});
  }
  return sessions;
}

/**
 * Counts the user's moves to another app or session. Loading a session takes a while, so one that lands after a
 * newer move only keeps its view and leaves the screen where the user went.
 */
let navigation = 0;

export function openSession(path: string): Promise<void> {
  return loadSession(path, ++navigation);
}

/** Loads a session and shows it if `ticket` is still the latest move; a reload passes the current one. */
async function loadSession(path: string, ticket: number): Promise<void> {
  const {result: view, arrived} = await arrive(() => trivium.openSession(path));
  if (!view) {
    return arrived();
  }
  if (ticket !== navigation) {
    putView(view);
    return arrived();
  }
  const before = getState();
  // Shown at once, so the screen does not stay as it was when the switch began. One whose place is on screen already
  // waits for the transition, which would otherwise have nothing to show.
  const placed =
    before.page === 'main' &&
    before.app === view.app &&
    visibleSessions(before.split[view.app], before.selected[view.app]).includes(
      path,
    );
  if (!placed) {
    putView(view);
    arrived();
  }
  const show = () => {
    setState(s => ({
      views: placed ? withView(s, view) : s.views,
      selected: {...s.selected, [view.app]: path},
      split: withSplit(
        s.split,
        view.app,
        showInSplit(s.split[view.app], s.selected[view.app], path),
      ),
      app: view.app,
      peek: false,
      overlay: null,
      sessions: s.sessions.map(session =>
        session.path === path ? {...session, unread: false} : session,
      ),
    }));
    if (placed) {
      arrived();
    }
    void sendNextQueued(path);
    // Unloaded again before it could show.
    if (!getState().views[path]) {
      void loadSession(path, ticket);
    }
  };
  // Reloading the session already on screen is not a switch.
  const shown =
    before.page === 'main' &&
    before.app === view.app &&
    before.selected[view.app] === path &&
    before.views[path];
  if (shown) {
    show();
  } else {
    transition('session', show);
  }
  void refreshModels();
}

function withSplit(
  split: State['split'],
  app: AppId,
  pair: Split | undefined,
): State['split'] {
  const {[app]: _, ...rest} = split;
  return pair ? {...rest, [app]: pair} : rest;
}

/** Loads a session for the half of the split that is not focused, without moving focus to it. */
async function loadBeside(path: string): Promise<void> {
  const {result: view, arrived} = await arrive(() => trivium.openSession(path));
  if (view) {
    putView(view);
  }
  arrived();
}

/** Loads the half of the app's split that is not focused, when it is not loaded yet. */
function loadSplit(app: AppId): void {
  const {split, selected, views} = getState();
  const beside = split[app]?.find(path => path !== selected[app]);
  if (beside && !views[beside]) {
    void loadBeside(beside);
  }
}

/**
 * Shows a session beside the focused one, or in the given half (0 is the left), and focuses it. A session of
 * another app, or with no session on screen to pair it with, opens as usual.
 */
export async function openInSplit(path: string, side?: 0 | 1): Promise<void> {
  const before = getState();
  const app =
    before.sessions.find(session => session.path === path)?.app ??
    before.views[path]?.app;
  const pair =
    app === before.app && before.page === 'main'
      ? placeInSplit(before.split[app], before.selected[app], path, side)
      : undefined;
  if (!app || !pair) {
    return openSession(path);
  }
  const ticket = ++navigation;
  if (!before.views[path]) {
    await loadBeside(path);
  }
  if (!getState().views[path] || ticket !== navigation) {
    return;
  }
  transition('session', () => {
    setState(s => ({
      selected: {...s.selected, [app]: path},
      split: withSplit(s.split, app, pair),
      peek: false,
      overlay: null,
      sessions: s.sessions.map(session =>
        session.path === path ? {...session, unread: false} : session,
      ),
    }));
    if (!getState().views[path]) {
      void loadSession(path, ticket);
    }
  });
}

/** Makes one half of the split the one the keyboard, the sidebar and the side panel act on. */
export function focusPane(path: string): void {
  const {app, selected, split} = getState();
  if (selected[app] !== path && split[app]?.includes(path)) {
    setState(s => ({selected: {...s.selected, [app]: path}}));
  }
}

/** Closes one half of the split; the other session fills the card. */
export function closePane(path: string): void {
  const {app, split} = getState();
  const other = split[app]?.find(item => item !== path);
  if (!other) {
    return;
  }
  transition('session', () =>
    setState(s => ({
      split: withSplit(s.split, app, undefined),
      selected: {...s.selected, [app]: other},
    })),
  );
}

/** Closes the split, keeping the focused session, or opens the latest other session beside the one on screen. */
export function toggleSplit(): void {
  const {app, selected, split, sessions} = getState();
  const focused = selected[app];
  if (!focused) {
    return;
  }
  const beside = split[app]?.find(path => path !== focused);
  if (beside) {
    closePane(beside);
    return;
  }
  const latest = sessions.find(
    session =>
      session.app === app && session.path !== focused && !session.archived,
  );
  if (latest) {
    void openInSplit(latest.path);
  }
}

export async function refreshModels(): Promise<void> {
  // Extensions can register providers when a session starts, so the list can grow.
  const models = await attempt(() => trivium.listModels());
  if (models) {
    setState({models});
  }
}

/** Shows where a new session starts, with `cwd` picked when given. Nothing is made until the user starts it there. */
/** The model in use on screen, by its key: the new session's while one is being set up, else the focused session's. */
export function modelInUse(s: State): string | undefined {
  const view = s.views[s.selected[s.app] ?? ''];
  return s.overlay === 'new' || !view ? s.newModel : view.model;
}

/** What the provider of the model in use last said about its limits, or undefined when it reports none. */
export function quotaInUse(s: State): ProviderQuota | undefined {
  const answer = s.quota?.answer;
  // Another model of the same provider keeps the figures until its own arrive, so the circle doesn't blink.
  return answer && modelInUse(s)?.startsWith(`${answer.provider}/`)
    ? answer
    : undefined;
}

/**
 * Asks the provider of the model in use how much of its limits is used. `again` asks anew, however recent the last
 * answer.
 */
export async function refreshQuota(again = false): Promise<void> {
  const model = modelInUse(state);
  if (!model) {
    return;
  }
  setState(s => ({quota: {model, answer: quotaInUse(s), checking: true}}));
  const answer = await attempt(() => trivium.quota(model, again));
  if (state.quota?.model === model) {
    setState({quota: {model, answer, checking: false}});
  }
}

export function openNewSession(cwd?: string | null): void {
  setState({overlay: 'new', newIn: cwd, peek: false});
}

/** Starts a session and shows it. */
export async function startSession(
  input: NewSessionInput,
): Promise<SessionView | undefined> {
  const ticket = ++navigation;
  const {result: view, arrived} = await arrive(() => trivium.newSession(input));
  if (!view) {
    arrived();
    return undefined;
  }
  // Here from the start, so what its first message sets off before the switch is not missed.
  setState(s => ({views: withView(s, view)}));
  arrived();
  if (ticket === navigation) {
    transition('session', () =>
      setState(s => ({
        selected: {...s.selected, [input.app]: view.path},
        split: withSplit(
          s.split,
          input.app,
          showInSplit(s.split[input.app], s.selected[input.app], view.path),
        ),
        app: input.app,
        page: 'main',
        overlay: null,
      })),
    );
  }
  void refreshSessions();
  void refreshModels();
  return view;
}

/**
 * Has Trivium's own agent find out how to start another one and add it, in a chat of its own. That takes a model of
 * pi's, as only pi has the tool for it, so where Code starts on another agent, pi's default stands in. Resolves with
 * whether the chat has started.
 */
export async function askToAddAgent(about: string): Promise<boolean> {
  const view = await attempt(async () => {
    let model: string | undefined;
    if (parseAgentKey(state.settings?.apps.code.model)) {
      const {defaultModel} = await trivium.appInfo();
      const models = await trivium.listModels();
      model = (models.find(({key}) => key === defaultModel) ?? models[0])?.key;
      if (!model) {
        throw new Error(
          t(
            'Trivium needs a model of its own for this. Add one in Settings → Models and logins.',
          ),
        );
      }
    }
    return startSession({app: 'code', message: addAgentPrompt(about), model});
  });
  return view !== undefined;
}

let queuedIds = 0;
/** How many messages each session was sent that the host has not said the outcome of. Its queue waits for them. */
const sending = new Map<string, number>();
/** Sessions whose messages on their way have no box to come back to. */
const deletedWhileSending = new Set<string>();

/** A hold is on the messages that were queued, so it goes with the last of them. */
function setQueue(
  path: string,
  update: (list: QueuedMessage[]) => QueuedMessage[],
): void {
  setState(s => {
    const {[path]: list = [], ...rest} = s.queued;
    const next = update(list);
    if (next.length) {
      return {queued: {...rest, [path]: next}};
    }
    const {[path]: _, ...held} = s.held;
    return {queued: rest, held};
  });
}

function busy(path: string): boolean {
  const {views, sessions} = getState();
  const view = views[path];
  return view
    ? view.running || view.compacting
    : (sessions.find(session => session.path === path)?.running ?? false);
}

/**
 * Keeps a message for when the session's run ends, which may be just over. Its attachments stay stored until it is
 * sent or deleted. Queueing another message counts as sending again, so it ends a hold.
 */
export function queueMessage(path: string, draft: Draft): void {
  setQueue(path, list => [...list, {...draft, id: ++queuedIds}]);
  resumeQueue(path);
  void sendNextQueued(path);
}

/** Takes a message out of the queue, such as to edit it; its attachments stay stored. Not one on its way out. */
export function unqueueMessage(
  path: string,
  id: number,
): QueuedMessage | undefined {
  const message = getState().queued[path]?.find(
    item => item.id === id && !item.sending,
  );
  if (message) {
    setQueue(path, list => list.filter(item => item.id !== id));
  }
  return message;
}

export function deleteQueued(path: string, id: number): void {
  const message = unqueueMessage(path, id);
  if (message?.attachments.length) {
    void trivium.dropAttachments(message.attachments.map(item => item.id));
  }
}

/** Keeps what is queued now from going out when the current run ends, as when the user stops the run. */
export function holdQueue(path: string): void {
  if (getState().queued[path]?.length) {
    setState(s => ({held: {...s.held, [path]: true}}));
  }
}

/** Lets the queue go out again once the session is free. */
export function resumeQueue(path: string): void {
  if (!getState().held[path]) {
    return;
  }
  setState(s => {
    const {[path]: _, ...held} = s.held;
    return {held};
  });
}

/**
 * Keeps a session's queue from going out until a message on its way has an outcome. The status that comes with it
 * shows before that, so that what the outcome means for the queue is settled first.
 */
async function whileSending<T extends {status: SessionStatus}>(
  path: string,
  send: () => Promise<T | undefined>,
): Promise<T | undefined> {
  bringBack(path);
  sending.set(path, (sending.get(path) ?? 0) + 1);
  try {
    const result = await attempt(send);
    if (result) {
      showStatus(result.status);
    }
    return result;
  } finally {
    const left = sending.get(path)! - 1;
    if (left) {
      sending.set(path, left);
    } else {
      sending.delete(path);
    }
  }
}

/**
 * Hands a message to the host. Until that has said what became of it, a steer too, the queue waits: the message may
 * turn out to start a run. Resolves with "failed", and a notice, or with "stopped" when it is in no run.
 */
async function deliver(
  path: string,
  text: string,
  mode: 'prompt' | 'steer',
  attachments: AttachmentInfo[],
): Promise<'sent' | 'stopped' | 'failed'> {
  const ids = attachments.map(item => item.id);
  const result = await whileSending(path, () =>
    trivium.send(path, text, mode, ids),
  );
  return !result ? 'failed' : result.outcome === 'stopped' ? 'stopped' : 'sent';
}

/**
 * Sends what was in the message box, which ends a hold on the queue. Resolves false when it did not go out, and puts it
 * back in that session's box, which by then may hold something else or not be on screen.
 */
export async function sendMessage(
  path: string,
  text: string,
  mode: 'prompt' | 'steer',
  attachments: AttachmentInfo[],
): Promise<boolean> {
  const held = getState().held[path];
  // Before rather than after, so a stop meanwhile holds it again.
  resumeQueue(path);
  const outcome = await deliver(path, text, mode, attachments);
  if (outcome !== 'sent') {
    // Stop has held it, and the user may have let it go again since.
    if (held && outcome === 'failed') {
      holdQueue(path);
    }
    returnMessage(path, {text, attachments});
  }
  void sendNextQueued(path);
  return outcome === 'sent';
}

/** Sends a queued message now: into the running turn as a steer, or as the next prompt when nothing runs. */
export async function sendQueuedNow(path: string, id: number): Promise<void> {
  const message = getState().queued[path]?.find(item => item.id === id);
  if (!message || message.sending) {
    return;
  }
  resumeQueue(path);
  const view = getState().views[path];
  // Compacting with no run to steer, it goes first once that is done.
  if (view?.compacting && !view.running) {
    setQueue(path, list => [message, ...list.filter(item => item.id !== id)]);
  } else {
    await sendQueued(path, message, busy(path) ? 'steer' : 'prompt');
  }
}

/** Sends the first queued message when the session is open and free. Called whenever that may have become so. */
async function sendNextQueued(path: string): Promise<void> {
  const {views, held, queued} = getState();
  const next = queued[path]?.[0];
  if (
    !next ||
    next.sending ||
    !views[path] ||
    held[path] ||
    sending.has(path) ||
    busy(path)
  ) {
    return;
  }
  await sendQueued(path, next, 'prompt');
}

/**
 * A message keeps its place in the queue until it has gone out. When it fails to, the queue waits for the user, or for
 * the end of the run that got in first; when it was stopped, Stop has held the queue. One that started no run lets the
 * next one go.
 */
async function sendQueued(
  path: string,
  message: QueuedMessage,
  mode: 'prompt' | 'steer',
): Promise<void> {
  const mark = (sending: boolean) =>
    setQueue(path, list =>
      list.map(item => (item.id === message.id ? {...message, sending} : item)),
    );
  mark(true);
  const outcome = await deliver(path, message.text, mode, message.attachments);
  if (outcome === 'sent') {
    setQueue(path, list => list.filter(item => item.id !== message.id));
  } else {
    mark(false);
    if (outcome === 'failed' && !busy(path)) {
      holdQueue(path);
    }
  }
  void sendNextQueued(path);
}

/** A message's text and another's, the earlier first. */
export function joinText(
  first: string,
  second: string,
  between: string,
): string {
  return first.trim() && second.trim()
    ? `${first.trimEnd()}${between}${second}`
    : first.trim()
      ? first
      : second;
}

/** Mentions of two drafts, the earlier first; none leaves the field out. */
function joinMentions(
  first: LineMention[] | undefined,
  second?: LineMention[],
): Pick<Draft, 'mentions'> {
  const all = [...(first ?? []), ...(second ?? [])];
  return all.length ? {mentions: all} : {};
}

/** What a message box holds once a draft has been put in it. */
export function placeDraft(box: Draft, draft: Draft): Draft {
  if (draft.place === 'after') {
    return {
      text: joinText(box.text, draft.text, '\n'),
      attachments: [...box.attachments, ...draft.attachments],
      ...joinMentions(box.mentions, draft.mentions),
    };
  }
  if (draft.place === 'before') {
    return {
      text: joinText(draft.text, box.text, '\n\n'),
      attachments: [...draft.attachments, ...box.attachments],
      ...joinMentions(draft.mentions, box.mentions),
    };
  }
  return {
    text: draft.text,
    attachments: draft.attachments,
    ...joinMentions(draft.mentions),
  };
}

/** Keeps what a message box held when it went off screen, with any draft that came for it just then. */
export function keepUnsent(path: string, box: Draft): void {
  setState(s => {
    const draft = s.drafts[path];
    return {
      drafts: {...s.drafts, [path]: draft ? placeDraft(box, draft) : box},
    };
  });
}

/** Puts a message that did not go out back in its session's box, in front of what the user has written since. */
function returnMessage(path: string, {text, attachments}: Draft): void {
  if (deletedWhileSending.has(path)) {
    if (attachments.length) {
      void trivium.dropAttachments(attachments.map(item => item.id));
    }
    return;
  }
  const waiting = getState().drafts[path];
  const message: Draft = {text, attachments, place: 'before'};
  // What waits for the box to show is put in with the message, as it would be put in the box itself.
  const draft: Draft = waiting
    ? {
        ...placeDraft({...waiting, place: undefined}, message),
        place: waiting.place && 'before',
      }
    : message;
  setState(s => ({drafts: {...s.drafts, [path]: draft}}));
}

/**
 * Sends a new version of an earlier message, which ends a hold on the queue, with `attachments` in place of the
 * original's when given. Resolves false when it could not be sent.
 */
export async function editMessage(
  path: string,
  run: number,
  text: string,
  attachments?: AttachmentInfo[],
): Promise<boolean> {
  const held = getState().held[path];
  // Before rather than after, so a stop meanwhile holds it again.
  resumeQueue(path);
  const result = await whileSending(path, () =>
    attachments
      ? trivium.editMessage(
          path,
          run,
          text,
          attachments.map(item => item.id),
        )
      : trivium.editMessage(path, run, text),
  );
  if (result?.outcome === 'returned') {
    // The conversation went back before the send failed, and the message being edited went with it.
    returnMessage(path, result.draft);
    if (result.error) {
      notify(result.error);
    }
    if (held && result.error) {
      holdQueue(path);
    }
  } else if (!result && held) {
    holdQueue(path);
  }
  void sendNextQueued(path);
  return result !== undefined && result.outcome !== 'returned';
}

/** Switches a session's model and thinking level. Resolves false when it could not. */
export async function changeModel(
  path: string,
  key: string,
  level: string,
): Promise<boolean> {
  const show = (model: string | undefined, thinkingLevel: string) =>
    setState(s => {
      const current = s.views[path];
      return current
        ? {views: {...s.views, [path]: {...current, model, thinkingLevel}}}
        : {};
    });
  const before = getState().views[path];
  if (parseAgentKey(key)?.agent !== before?.agent?.id) {
    // The session goes on with another agent, and a new view of it says on what.
    const switched = await attempt(() =>
      trivium.setModel(path, key, level).then(() => true),
    );
    return switched === true;
  }
  // Another agent answers with a view of what it settled on, which may be a level of its own. Until then this shows.
  if (before?.agent) {
    show(key, level);
  }
  const ok = await attempt(() =>
    trivium.setModel(path, key, level).then(() => true),
  );
  if (!ok) {
    if (before?.agent) {
      show(before.model, before.thinkingLevel);
    }
    return false;
  }
  if (!before?.agent) {
    show(key, level);
  }
  return true;
}

/** Copies a session up to one of its runs into a new session and shows it, with that run's message to edit. */
export async function forkFrom(path: string, run: number): Promise<void> {
  const ticket = ++navigation;
  const {result, arrived} = await arrive(() => trivium.fork(path, run));
  if (!result) {
    return arrived();
  }
  const {view, draft} = result;
  setState(s => ({
    drafts: {...s.drafts, [view.path]: draft},
    views: withView(s, view),
  }));
  arrived();
  if (ticket === navigation) {
    transition('session', () =>
      setState(s => ({
        selected: {...s.selected, [view.app]: view.path},
        split: withSplit(
          s.split,
          view.app,
          showInSplit(s.split[view.app], s.selected[view.app], view.path),
        ),
        app: view.app,
        overlay: null,
      })),
    );
  }
  void refreshSessions();
}

/** Code's permission mode is one for every Code session, so each open one shows the new mode. */
export function showPermissionMode(level: PermissionModeId): void {
  setState(s => ({
    views: Object.fromEntries(
      Object.entries(s.views).map(([path, view]) => [
        path,
        view.permissions ? {...view, permissions: {level}} : view,
      ]),
    ),
  }));
}

/** Shows a confirm dialog and resolves with the answer. */
export function askConfirm(
  request: Omit<ConfirmRequest, 'resolve'>,
): Promise<boolean> {
  return new Promise(resolve => {
    getState().confirm?.resolve(false);
    setState({
      confirm: {
        ...request,
        resolve: ok => {
          setState({confirm: undefined});
          resolve(ok);
        },
      },
    });
  });
}

/** Moves sessions to the Trash and forgets them everywhere in the UI. */
export async function deleteSessions(paths: string[]): Promise<void> {
  const deleted = await attempt(() => trivium.deleteSessions(paths));
  if (!deleted?.length) {
    return;
  }
  const gone = new Set(deleted);
  for (const path of gone) {
    if (sending.has(path)) {
      deletedWhileSending.add(path);
    }
    statusRevs.delete(path);
    recent.delete(path);
  }
  const left = deleted.flatMap(path => [
    ...(getState().drafts[path]?.attachments ?? []),
    ...(getState().queued[path] ?? []).flatMap(message => message.attachments),
  ]);
  if (left.length) {
    void trivium.dropAttachments(left.map(item => item.id));
  }
  setState(s => ({
    drafts: Object.fromEntries(
      Object.entries(s.drafts).filter(([path]) => !gone.has(path)),
    ),
    queued: Object.fromEntries(
      Object.entries(s.queued).filter(([path]) => !gone.has(path)),
    ),
    held: Object.fromEntries(
      Object.entries(s.held).filter(([path]) => !gone.has(path)),
    ),
    sessions: s.sessions.filter(session => !gone.has(session.path)),
    views: Object.fromEntries(
      Object.entries(s.views).filter(([path]) => !gone.has(path)),
    ),
    ...withoutSessions(s.split, s.selected, path => gone.has(path)),
    dialogs: s.dialogs.filter(dialog => !gone.has(dialog.sessionPath)),
    changesHidden: Object.fromEntries(
      Object.entries(s.changesHidden).filter(([path]) => !gone.has(path)),
    ),
    panelTabs: Object.fromEntries(
      Object.entries(s.panelTabs).filter(([path]) => !gone.has(path)),
    ),
    panelOrder: Object.fromEntries(
      Object.entries(s.panelOrder).filter(([path]) => !gone.has(path)),
    ),
    panelClosed: Object.fromEntries(
      Object.entries(s.panelClosed).filter(([path]) => !gone.has(path)),
    ),
    panelBack: Object.fromEntries(
      Object.entries(s.panelBack).filter(([path]) => !gone.has(path)),
    ),
    pickedFiles: Object.fromEntries(
      Object.entries(s.pickedFiles).filter(([path]) => !gone.has(path)),
    ),
    branchCompare: Object.fromEntries(
      Object.entries(s.branchCompare).filter(([path]) => !gone.has(path)),
    ),
    subagentShown: Object.fromEntries(
      Object.entries(s.subagentShown).filter(([path]) => !gone.has(path)),
    ),
    pinnedSessions: Object.fromEntries(
      Object.entries(s.pinnedSessions).filter(([path]) => !gone.has(path)),
    ),
    threadMarks: Object.fromEntries(
      Object.entries(s.threadMarks).filter(([path]) => !gone.has(path)),
    ),
  }));
  notify(
    deleted.length === 1
      ? t('Session moved to the Trash')
      : t('{n} sessions moved to the Trash', {n: deleted.length}),
    'info',
  );
}

/** Moves sessions to the Archived panel, off the screen, or back to the sidebar. Their drafts and pins wait for them. */
export async function archiveSessions(
  paths: string[],
  archived: boolean,
): Promise<void> {
  const moved = await attempt(() => trivium.archiveSessions(paths, archived));
  if (!moved?.length) {
    return;
  }
  const changed = new Set(moved);
  const {app, selected} = getState();
  const shown = selected[app];
  setState(s => ({
    sessions: s.sessions.map(session =>
      changed.has(session.path) ? {...session, archived} : session,
    ),
    ...(archived
      ? withoutSessions(s.split, s.selected, path => changed.has(path))
      : {}),
  }));
  if (archived) {
    notify(
      moved.length === 1
        ? t('Session archived')
        : t('{n} sessions archived', {n: moved.length}),
      'info',
      {
        action: {
          label: t('Undo'),
          run: () =>
            void archiveSessions(moved, false).then(() => {
              // The one that was on screen comes back to it, unless another has taken its place.
              if (shown && changed.has(shown) && !getState().selected[app]) {
                void openSession(shown);
              }
            }),
        },
      },
    );
  }
}

/** Gives a session a name, shown at once. The old one comes back if it could not be saved. */
export async function renameSession(
  {path, title}: Pick<SessionSummary, 'path' | 'title'>,
  name: string,
): Promise<void> {
  const show = (shown: string) =>
    setState(s => ({
      sessions: s.sessions.map(session =>
        session.path === path ? {...session, title: shown} : session,
      ),
      views: s.views[path]
        ? {...s.views, [path]: {...s.views[path], title: shown}}
        : s.views,
    }));
  show(name);
  const saved = await attempt(() =>
    trivium.renameSession(path, name).then(() => true),
  );
  if (!saved) {
    show(title);
  }
}

/** Pins or unpins a project group ("app:cwd") or a session (its path) in the sidebar. */
export function togglePin(
  kind: 'pinnedProjects' | 'pinnedSessions',
  key: string,
): void {
  setState(s => {
    const {[key]: was, ...rest} = s[kind];
    return {[kind]: was ? rest : {...rest, [key]: true}};
  });
}

/** `record` with an entry set, or without it when `value` is undefined. */
function withEntry<T>(
  record: Record<string, T>,
  key: string,
  value: T | undefined,
): Record<string, T> {
  const {[key]: _, ...rest} = record;
  return value === undefined ? rest : {...rest, [key]: value};
}

/** The thread inbox as the sidebar lists it now. */
const inbox = ({sessions, threadMarks, pinnedSessions, dialogs}: State) =>
  threadList(
    sessions,
    threadMarks,
    pinnedSessions,
    askingPaths(dialogs),
    Date.now(),
  );

/**
 * Moves a session to the settled ones in the thread inbox, unpinned. One that was on screen makes way for the other
 * half of its split, or for the next active session.
 */
export function settleSession(path: string): void {
  const before = getState();
  const {app, selected, split, threadMarks, pinnedSessions} = before;
  const inSplit = split[app]?.includes(path) ?? false;
  const shown = selected[app] === path && !inSplit;
  const next = nextThread(inbox(before), path);
  setState(s => ({
    threadMarks: {...s.threadMarks, [path]: {settled: true, at: Date.now()}},
    pinnedSessions: withEntry(s.pinnedSessions, path, undefined),
  }));
  if (inSplit) {
    closePane(path);
  } else if (shown && next) {
    void openSession(next);
  } else if (shown) {
    setState(s => withoutSessions(s.split, s.selected, item => item === path));
  }
  const moves = navigation;
  notify(t('Session settled'), 'info', {
    action: {
      label: t('Undo'),
      run: () => {
        setState(s => ({
          threadMarks: withEntry(s.threadMarks, path, threadMarks[path]),
          pinnedSessions: withEntry(
            s.pinnedSessions,
            path,
            pinnedSessions[path],
          ),
        }));
        // Back on screen too, unless the user has gone to another session since.
        if (shown && moves === navigation) {
          void openSession(path);
        }
      },
    },
  });
}

/** Puts a settled session first among the active ones that aren't pinned. */
export function unsettleSession(path: string): void {
  setState(s => ({
    threadMarks: {...s.threadMarks, [path]: {settled: false, at: Date.now()}},
  }));
}

/** A message to a settled session brings it back at once, before the run it starts is heard of. */
function bringBack(path: string): void {
  const state = getState();
  if (
    state.settings?.threadInbox &&
    inbox(state).settled.some(({session}) => session.path === path)
  ) {
    unsettleSession(path);
  }
}

export function openSettings(section?: SettingsSection): void {
  const update = () =>
    setState(s => ({
      page: 'settings',
      settingsSection: section ?? s.settingsSection,
      overlay: null,
      peek: false,
    }));
  const {page, settingsSection} = getState();
  if (page !== 'settings') {
    transition('page', update);
  } else if (section && section !== settingsSection) {
    transition('section', update);
  } else {
    update();
  }
}

export function openMemory(): void {
  if (getState().page !== 'memory') {
    transition('page', () =>
      setState({page: 'memory', overlay: null, peek: false}),
    );
  }
}

/** Back to the session on screen, from Settings or Memory. */
export function closeSettings(): void {
  if (getState().page !== 'main') {
    transition('page', () => setState({page: 'main'}));
  }
  const {selected, app, views} = getState();
  const path = selected[app];
  if (path && !views[path]) {
    void loadSession(path, navigation);
  }
  loadSplit(app);
}

/** Installs the release found and restarts, or opens its page when Trivium can't install it itself. */
export async function installUpdate(): Promise<void> {
  const {update, sessions} = getState();
  const release = 'release' in update ? update.release : undefined;
  if (!release) {
    return;
  }
  if (!release.installable) {
    await attempt(() => trivium.openExternal(release.url));
    return;
  }
  if (
    !(await confirmRestart(
      sessions,
      release.version,
      t('Restart to update?'),
      t('Update and restart'),
    ))
  ) {
    return;
  }
  await attempt(() => trivium.installUpdate());
}

/** Switches to one of the releases before this one, or opens its page when Trivium can't install it itself. */
export async function switchToRelease(release: ReleaseInfo): Promise<void> {
  if (!release.installable) {
    await attempt(() => trivium.openExternal(release.url));
    return;
  }
  if (
    !(await confirmRestart(
      getState().sessions,
      release.version,
      t('Restart to switch versions?'),
      t('Switch and restart'),
    ))
  ) {
    return;
  }
  await attempt(() => trivium.installRelease(release.version));
}

/** Whether the user lets a restart into `version` stop the sessions that are running, if any are. */
async function confirmRestart(
  sessions: SessionSummary[],
  version: string,
  title: string,
  confirmLabel: string,
): Promise<boolean> {
  const running = sessions.filter(session => session.running).length;
  if (!running) {
    return true;
  }
  return askConfirm({
    title,
    message: t(
      running === 1
        ? 'Trivium restarts once {version} is downloaded, which stops the session that is running.'
        : 'Trivium restarts once {version} is downloaded, which stops the {n} sessions that are running.',
      {version, n: running},
    ),
    confirmLabel,
  });
}

/** Shows new settings, in the language and colors they pick. */
export function showSettings(settings: TriviumSettings): void {
  const locale = resolveLocale(settings.language, navigator.languages);
  setLocale(locale, settings.threadInbox);
  document.documentElement.lang = locale;
  setState({
    settings,
    locale,
    ...applyColors(settings.theme, state.theme?.theme),
  });
}

export function showTheme(theme: ThemeState): void {
  setState({theme, ...applyColors(state.settings?.theme, theme.theme)});
}

/** The newest theme still to be written, while an older one is. */
let unsaved: Theme | undefined;
let savingTheme = false;

/** Puts a theme in use at once, and writes the theme file as fast as the disk allows: a slider asks many times a second. */
export async function setTheme(theme: Theme): Promise<void> {
  if (!state.theme) {
    return;
  }
  showTheme({...state.theme, theme, problem: undefined});
  unsaved = theme;
  if (savingTheme) {
    return;
  }
  savingTheme = true;
  while (unsaved) {
    const next: Theme = unsaved;
    unsaved = undefined;
    await attempt(() => trivium.saveTheme(next));
  }
  savingTheme = false;
}

/** Shows the presets a call to the main process left. The theme in use may already be newer than its answer. */
async function changePresets(
  change: () => Promise<ThemeState>,
): Promise<boolean> {
  const next = await attempt(change);
  if (next && state.theme) {
    const {saved, skipped} = next;
    setState({theme: {...state.theme, saved, skipped}});
  }
  return Boolean(next);
}

export const savePreset = (name: string, theme: Theme) =>
  changePresets(() => trivium.saveThemePreset(name, theme));

export const deletePreset = (name: string) =>
  changePresets(() => trivium.deleteThemePreset(name));

export async function updateSettings(
  ...[patch]: Parameters<TriviumApi['updateSettings']>
): Promise<void> {
  const next = await attempt(() => trivium.updateSettings(patch));
  if (next) {
    showSettings(next);
  }
}

/** The first questions, then those of the others not among them. */
const withAsked = <T extends {id: string}>(first: T[], others: T[]): T[] => [
  ...first,
  ...others.filter(({id}) => !first.some(asked => asked.id === id)),
];

/** The questions closed while the pending ones are being read, which may still list them. */
let closedMeanwhile: Set<string> | undefined;

/** Shows what agents and projects asked before the window reloaded again; their sessions still wait for the answers. */
async function restoreQuestions(): Promise<void> {
  const closed = (closedMeanwhile = new Set<string>());
  const [dialogs, trust] = await Promise.all([
    attempt(() => trivium.pendingDialogs()),
    attempt(() => trivium.pendingTrust()),
  ]);
  closedMeanwhile = undefined;
  const open = <T extends {id: string}>(asked: T[] = []) =>
    asked.filter(({id}) => !closed.has(id));
  setState(s => ({
    dialogs: withAsked(open(dialogs), s.dialogs),
    trust: withAsked(open(trust), s.trust),
  }));
}

export async function init(): Promise<void> {
  trivium.onEvent(handleEvent);
  const [settings, theme] = await Promise.all([
    attempt(() => trivium.getSettings()),
    attempt(() => trivium.getTheme()),
  ]);
  if (theme) {
    showTheme(theme);
  }
  if (settings) {
    showSettings(settings);
  }
  const agents = await attempt(() => trivium.agents());
  if (agents) {
    setState({agents});
  }
  const services = await attempt(() => trivium.services());
  if (services) {
    setState({services});
  }
  // Pages open before the window reloaded load again where they were.
  const pages = await attempt(() => trivium.browserTabs());
  if (pages) {
    setBrowserTabs(pages);
  }
  const launch = await attempt(() => trivium.launchState());
  if (launch) {
    setState({launch});
  }
  // A failed install from the last restart is reported before this page could hear of it.
  const update = await attempt(() => trivium.updateStatus());
  if (update) {
    setState({update});
  }
  if (update?.state === 'error') {
    notify(update.message);
  }
  const sessions = await refreshSessions();
  // Forget remembered sessions that are gone or filed under another app, so switching apps never opens them.
  if (sessions) {
    setState(s => {
      const elsewhere = (app: string) => (path: string) =>
        !sessions.some(session => session.path === path && session.app === app);
      const selected = Object.fromEntries(
        Object.entries(s.selected).filter(
          ([app, path]) => path && !elsewhere(app)(path),
        ),
      );
      const split = Object.fromEntries(
        Object.entries(s.split).filter(
          ([app, pair]) => pair && !pair.some(elsewhere(app)),
        ),
      );
      return withoutSessions(split, selected, () => false);
    });
  }
  reportVisible();
  await refreshModels();
  // Before the session on screen opens: one that asks while it starts opens only once it is answered.
  await restoreQuestions();
  const {app, selected} = getState();
  const path = selected[app];
  if (path && getState().sessions.some(session => session.path === path)) {
    await openSession(path);
  }
  loadSplit(app);
}

// Lets development scripts (TRIVIUM_EVAL) drive the UI the same way the components do.
Object.assign(window, {
  triviumDebug: {
    getState,
    setState,
    openSession,
    openInSplit,
    closePane,
    startSession,
    openSettings,
    openPreview,
  },
});
