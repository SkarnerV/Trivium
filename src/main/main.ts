import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, watch, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {copyFile, readFile, writeFile} from 'node:fs/promises';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
  getAgentDir,
  SettingsManager,
  VERSION,
} from '@earendil-works/pi-coding-agent';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  type IpcMainInvokeEvent,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  Notification,
  protocol,
  session as electronSession,
  shell,
} from 'electron';
import type {AgentInput} from '../shared/acp-agents.ts';
import {APP_USER_MODEL_ID, appIconFilename} from '../shared/branding.ts';
import {resolveColors} from '../shared/theme-colors.ts';
import type {ThemeState} from '../shared/theme-file.ts';
import type {
  AppId,
  BranchTarget,
  SubagentWindowInput,
  ConnectorInput,
  CustomProvider,
  CompareMode,
  DialogAnswer,
  GitAction,
  GitCommitFile,
  GitFile,
  GitRef,
  HostEvent,
  MemoryCategory,
  MemoryEntry,
  MemoryTarget,
  McpExposure,
  NewSessionInput,
  PresetProviderChanges,
  ProxyAlias,
  ProxyKeyPurpose,
  ProxyOptions,
  SkillDraft,
  TriviumSettings,
  TrustChoice,
} from '../shared/protocol.ts';
import {BROWSER_PARTITION} from '../shared/protocol.ts';
import type {GoalUpdate} from '../shared/goals.ts';
import {getLocale, resolveLocale, setLocale, t} from '../shared/i18n.ts';
import {AcpAgents} from './acp-agents.ts';
import {AcpRegistry} from './acp-registry.ts';
import {triviumDir, profileInfo} from './apps.ts';
import {AttachmentStore} from './attachments.ts';
import {ConnectorStore} from './connectors.ts';
import {LoginFlow, listProviders} from './auth.ts';
import {legacyPermissionMode} from './builtin-packages.ts';
import {
  isPermissionMode,
  type PermissionModeId,
} from '../shared/permissions.ts';
import {
  fetchModels,
  fetchPresetModels,
  isBuiltIn,
  readCustomProviders,
  readPresetProvider,
  removeCustomProvider,
  saveCustomProvider,
  savePresetProvider,
} from './custom-models.ts';
import {editorArgs, editorUrl} from './editor.ts';
import {exportFileName, sessionMarkdown} from './export.ts';
import {readBranch} from './git.ts';
import {recallLessons} from '@pify/memory/src/lessons.ts';
import {scanForSecrets} from '@pify/memory/src/secrets.ts';
import {MemoryStore} from './memory.ts';
import {installNodeHost} from './node-host.ts';
import {DialogBroker} from './dialogs.ts';
import {type Rewound, SessionHost} from './host.ts';
import {packageSource} from '../shared/packages.ts';
import {renderPlantUml} from './plantuml.ts';
import {ProxyService} from './proxy.ts';
import {QuotaService} from './quota.ts';
import {ProxyLog} from './proxy-log.ts';
import {isPdfViewerLoad, READER_SCHEME, ReaderStore} from './reader.ts';
import {watchReaderSelection} from './reader-selection.ts';
import {ServiceTracker} from './services.ts';
import {TerminalManager} from './terminals.ts';
import {BrowserManager} from './browser.ts';
import {runBrowserAction} from './browser-tool.ts';
import {InfraManager} from './compose.ts';
import {LaunchManager} from './launch.ts';
import {SettingsStore} from './settings.ts';
import {ThemeStore} from './themes.ts';
import {CredentialStore, savedEnvironment} from './credentials.ts';
import {Updater} from './updater.ts';
import {CHANGELOG_FILES, whatsNew} from './whats-new.ts';
import {UsageCounter} from './usage.ts';
import {
  refreshWindowsIcons,
  registerWindowsShortcuts,
} from './windows-branding.ts';

type MemoryEntryRef = Pick<MemoryEntry, 'line' | 'raw'>;

const assets = fileURLToPath(new URL('./', import.meta.url));
const page = pathToFileURL(join(assets, 'index.html')).href;
let window: BrowserWindow | undefined;

app.setName('Trivium');
// A separate home is a separate copy: its window state and storage stay with it, not the real profile.
if (process.env.TRIVIUM_HOME) {
  app.setPath('userData', join(triviumDir, 'electron'));
}
// Before any session loads its extensions.
installNodeHost();
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}
// The Preview panel's pages load from this scheme. Standard, so a page's relative links resolve; it must be
// declared before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: READER_SCHEME,
    privileges: {standard: true, secure: true, stream: true},
  },
]);

mkdirSync(triviumDir, {recursive: true});
const settingsFile = join(triviumDir, 'settings.json');
// A new copy has nothing to catch up on: What's new waits for the next version.
const firstRun = !existsSync(settingsFile);
const settings = new SettingsStore(settingsFile);
if (firstRun) {
  void settings.update({seenVersion: app.getVersion()});
}
const themes = new ThemeStore({
  dir: triviumDir,
  onChange: state => {
    send({type: 'theme', theme: state});
    sendSubagentWindows(state);
  },
  trash: path => shell.trashItem(path),
});
// Before anything starts a process, so the sign-ins' variables don't reach one.
const credentials = new CredentialStore(process.env, savedEnvironment());
credentials.capture(settings.get().credentials);
// Trivium used to ship pi-permission-system; its own gate starts in the mode closest to the policy that one ran.
if (!settings.get().permissionMode) {
  void settings.update({permissionMode: legacyPermissionMode(getAgentDir())});
}

/** Menus, dialogs and notifications from this process speak the language the window does, with its word for a session. */
function applyLanguage(): void {
  const {language, threadInbox} = settings.get();
  setLocale(
    resolveLocale(language, app.getPreferredSystemLanguages()),
    threadInbox,
  );
}

/** Native menus, dialogs and the page's prefers-color-scheme follow the Theme setting; Auto follows the system. */
function applyTheme(): void {
  const theme = settings.get().theme;
  nativeTheme.themeSource =
    theme === 'black' ? 'dark' : theme === 'light' ? 'light' : 'system';
}

/** What a window shows before its page paints: the Code chrome, or for a subagent's window the card. */
function windowBackground(part: 'chrome' | 'surface'): string {
  const mode = nativeTheme.shouldUseDarkColors ? 'black' : 'light';
  const colors = resolveColors(mode, themes.state().theme[mode]);
  return part === 'chrome' ? colors.frame : colors.background;
}

function send(event: HostEvent): void {
  if (window && !window.isDestroyed()) {
    window.webContents.send('trivium:event', event);
  }
}

/** A system notification, only while the window is in the background. Clicking it opens the session. */
function alert(kind: 'done' | 'waiting', path: string, body: string): void {
  const prefs = settings.get();
  if (
    (kind === 'done' ? !prefs.notifyDone : !prefs.notifyWaiting) ||
    !Notification.isSupported()
  ) {
    return;
  }
  if (window?.isFocused()) {
    return;
  }
  const notification = new Notification({
    title: t(kind === 'done' ? 'Run finished' : 'Waiting for your answer'),
    body,
  });
  notification.on('click', () => {
    window?.show();
    window?.focus();
    send({type: 'focus_session', path});
  });
  notification.show();
}

function emit(event: HostEvent): void {
  if (event.type === 'dialog') {
    alert('waiting', event.request.sessionPath, event.request.title);
  }
  if (event.type === 'dialog' || event.type === 'dialog_closed') {
    host.refreshAttention();
  }
  send(event);
}

const broker = new DialogBroker(emit);
const terminals = new TerminalManager({
  send: event => {
    if (window && !window.isDestroyed()) {
      window.webContents.send('trivium:terminal', event);
    }
  },
});
const browser = new BrowserManager({
  emit: send,
  host: () =>
    window && !window.isDestroyed() ? window.webContents : undefined,
});
const services = new ServiceTracker({
  file: join(triviumDir, 'services.json'),
  emit: list => send({type: 'services', services: list}),
});
const agents = new AcpAgents({
  settings,
  registry: new AcpRegistry({
    dir: join(triviumDir, 'agents'),
    fetch: (url, init) => net.fetch(url, init),
  }),
  terminals,
  version: app.getVersion(),
  emit: list => send({type: 'agents', agents: list}),
});
const host: SessionHost = new SessionHost({
  emit,
  broker,
  indexFile: join(triviumDir, 'session-apps.json'),
  settings,
  onDone: (path, title) => alert('done', path, title),
  thumbnail,
  services,
  onDeleting: (path): Promise<void> => launcher.sessionDeleted(path),
  onDeleted: (path): void => {
    launcher.sessionGone(path);
    terminals.kill(path);
    browser.closeSession(path);
  },
  browser: () => browser,
  agents,
  credentials,
  launchTool: {
    request: (path, label, options) => launcher.request(path, label, options),
    stopApp: (path, label) => launcher.stopApp(path, label),
    status: path => launcher.status(path),
  },
});
const infra = new InfraManager({
  file: join(triviumDir, 'launch', 'infra.json'),
  emit: () => launcher.emit(),
});
const launcher: LaunchManager = new LaunchManager({
  host: {
    session: (path: string) => host.launchSession(path),
    trustDenied: (cwd: string): boolean => host.launchTrustDenied(cwd),
  },
  services,
  infra,
  triviumDir,
  emit: state => send({type: 'launch', state}),
  notice: (message, copy) =>
    send({
      type: 'notice',
      notice: {
        id: randomUUID(),
        message,
        level: copy ? 'warning' : 'error',
        copy,
      },
    }),
});

/** A preview at most 320×240, twice the size it shows at. JPEG keeps it small; PNG keeps transparency. */
function thumbnail(data: string, mimeType: string): string | undefined {
  const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
  if (image.isEmpty()) {
    return undefined;
  }
  const {width, height} = image.getSize();
  const scale = Math.min(1, 320 / width, 240 / height);
  const small = image.resize({
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    quality: 'good',
  });
  return mimeType === 'image/jpeg'
    ? `data:image/jpeg;base64,${small.toJPEG(82).toString('base64')}`
    : small.toDataURL();
}
const attachments = new AttachmentStore();
const reader = new ReaderStore(id => send({type: 'reader_changed', id}), {
  slidesViewer: join(assets, 'slides-frame.js'),
});
const usage = new UsageCounter(join(triviumDir, 'usage-cache.json'));
const connectors = new ConnectorStore(
  getAgentDir(),
  url => void shell.openExternal(url),
);
// The Memory page decides what loads, what is recalled and what counts as a secret with @pify/memory's own code.
const memory = new MemoryStore(
  getAgentDir(),
  {
    secrets: text => scanForSecrets(text),
    recall: lessons => recallLessons(lessons),
  },
  async () => [
    ...new Set(
      (await host.listSessions()).flatMap(session =>
        session.cwd ? [session.cwd] : [],
      ),
    ),
  ],
);
// Other apps reach the models set up here through the API proxy, with the models the model picker offers.
const proxy = new ProxyService({
  file: join(triviumDir, 'proxy.json'),
  backend: {
    models: async () => {
      const hidden = new Set(settings.get().hiddenModels);
      return (await host.runtime.getAvailable()).filter(
        model => !hidden.has(`${model.provider}/${model.id}`),
      );
    },
    stream: (model, context, options) =>
      host.runtime.streamSimple(model, context, options),
  },
  emit: status => send({type: 'proxy', status}),
  log: new ProxyLog(
    change =>
      send(
        change === 'cleared'
          ? {type: 'proxy_log_cleared'}
          : {type: 'proxy_log', exchange: change},
      ),
    join(triviumDir, 'proxy-log'),
  ),
});
const updater = new Updater({
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  execPath: process.execPath,
  // A renamed development runtime reports isPackaged=true, but runs the project from source.
  packaged: app.isPackaged && !process.defaultApp,
  portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  dir: join(triviumDir, 'update'),
  // Electron's fetch goes through the system's proxy settings.
  fetch: (url, init) => net.fetch(url, init),
  emit: update => send({type: 'update', update}),
  enabled: () => settings.get().checkUpdates,
  betas: () => settings.get().betaUpdates,
  confirmQuit: async () => stopConfirmed || !running() || confirmStop(),
  quit: () => app.quit(),
});
// pi's login flow asks the host for this installation's device ID.
const loginSettings = SettingsManager.create(homedir(), getAgentDir());
const quotas = new QuotaService(() => host.runtime);
const login = new LoginFlow(
  event => {
    if (event.type === 'done') {
      quotas.clear();
    }
    send({type: 'login', event});
  },
  url => void shell.openExternal(url),
  () => loginSettings.getOrCreateDeviceId(),
);

/** Windows that each show one subagent's session, by the session file they show. */
const subagentWindows = new Map<string, BrowserWindow>();

/** A subagent window's page: the app's own page, told by its hash which session to show. */
function fromSubagentWindow(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? '';
  return (
    url.startsWith(`${page}#`) &&
    [...subagentWindows.values()].some(
      other => !other.isDestroyed() && event.sender === other.webContents,
    )
  );
}

/** A subagent's window has no page to change the theme, so it hears of every change. */
function sendSubagentWindows(theme: ThemeState): void {
  for (const child of subagentWindows.values()) {
    if (!child.isDestroyed()) {
      child.webContents.send('trivium:event', {type: 'theme', theme});
    }
  }
}

/**
 * Only the app's own page may call into the main process. A subagent window may make the few calls marked
 * shared, which read its session and open links, and nothing that changes a session.
 */
function handle<T extends unknown[], R>(
  channel: string,
  fn: (...args: T) => R | Promise<R>,
  shared = false,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const main =
      window &&
      event.sender === window.webContents &&
      event.senderFrame?.url === page;
    if (!main && !(shared && fromSubagentWindow(event))) {
      throw new Error('Untrusted request.');
    }
    return fn(...(args as T));
  });
}

/** Opens a subagent's session in a window of its own, or brings forward the one already showing it. */
function openSubagentWindow(input: SubagentWindowInput): void {
  // Refuses a file that isn't one of this session's subagents.
  host.subagentSession(input.parent, input.file);
  const open = subagentWindows.get(input.file);
  if (open && !open.isDestroyed()) {
    open.show();
    open.focus();
    return;
  }
  const child = new BrowserWindow({
    width: 920,
    height: 880,
    minWidth: 520,
    minHeight: 420,
    title: input.title,
    backgroundColor: windowBackground('surface'),
    icon: join(
      assets,
      appIconFilename(process.platform === 'win32' ? 'ico' : 'png'),
    ),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(assets, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  child.webContents.setWindowOpenHandler(({url}) => {
    if (/^https?:/.test(url)) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });
  child.webContents.on('will-navigate', event => event.preventDefault());
  child.webContents.on('did-finish-load', () =>
    child.webContents.setZoomFactor(settings.get().textSize),
  );
  child.once('ready-to-show', () => child.show());
  child.on('closed', () => {
    if (subagentWindows.get(input.file) === child) {
      subagentWindows.delete(input.file);
    }
  });
  subagentWindows.set(input.file, child);
  const crumb =
    typeof input.crumb === 'string' ? input.crumb.slice(0, 300) : '';
  void child.loadURL(
    `${page}#${new URLSearchParams({subagent: input.file, parent: input.parent, title: input.title, crumb})}`,
  );
}

function setAppIcon(): void {
  const icon = join(
    assets,
    appIconFilename(process.platform === 'win32' ? 'ico' : 'png'),
  );
  if (process.platform === 'darwin') {
    app.dock?.setIcon(icon);
  } else {
    window?.setIcon(icon);
  }
  if (process.platform === 'win32') {
    window?.setAppDetails({
      appId: APP_USER_MODEL_ID,
      appIconPath: icon,
      appIconIndex: 0,
      // A renamed development runtime reports isPackaged=true, but still needs the project argument.
      relaunchCommand: process.defaultApp
        ? `"${process.execPath}" "${app.getAppPath()}"`
        : `"${process.execPath}"`,
      relaunchDisplayName: 'Trivium',
    });
  }
}

function registerIpc(): void {
  handle('trivium:setWindowChrome', (color: string) => {
    if (process.platform !== 'win32') {
      return;
    }
    if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) {
      throw new Error('Invalid window color.');
    }
    window?.setBackgroundColor(color);
  });
  handle('trivium:windowMinimize', () => window?.minimize());
  handle('trivium:windowToggleMaximize', () => {
    if (!window) {
      return false;
    }
    if (window.isMaximized()) {
      window.unmaximize();
    } else {
      window.maximize();
    }
    return window.isMaximized();
  });
  handle('trivium:windowClose', () => window?.close());
  handle('trivium:windowIsMaximized', () => window?.isMaximized() ?? false);
  handle('trivium:listSessions', () => host.listSessions());
  handle('trivium:listModels', () => host.listModels());
  handle('trivium:profiles', () => [profileInfo('code')]);
  handle('trivium:recentProjects', () => host.recentProjects());
  handle('trivium:pickFolder', async () => {
    const result = await dialog.showOpenDialog(window!, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? undefined : result.filePaths[0];
  });
  handle('trivium:projectBranch', (cwd: string) => readBranch(cwd));
  handle('trivium:gitBranches', (cwd: string) => host.gitBranches(cwd));
  handle(
    'trivium:switchBranch',
    (cwd: string, target: BranchTarget, stash: boolean) =>
      host.switchBranch(cwd, target, stash),
  );
  handle('trivium:restoreStash', (cwd: string, branch: string) =>
    host.restoreStash(cwd, branch),
  );
  handle('trivium:openSession', (path: string) => host.openSession(path));
  handle(
    'trivium:setWorkMode',
    (path: string, mode: import('../shared/work-modes.ts').WorkModeId) =>
      host.setWorkMode(path, mode),
  );
  handle('trivium:setVisible', (paths: string[]) => host.setVisible(paths));
  handle('trivium:setQueued', (paths: string[]) => host.setQueued(paths));
  handle('trivium:updateGoal', (path: string, update: GoalUpdate) =>
    host.updateGoal(path, update),
  );
  handle('trivium:newSession', (input: NewSessionInput) =>
    host.newSession(input),
  );
  // A forked message comes back with its attachments stored again, so it can be sent as it was.
  const draftOf = (rewound: Rewound | undefined) =>
    rewound && {
      view: rewound.view,
      draft: {
        text: rewound.prompt,
        attachments: attachments.fromMessage(rewound.files),
      },
    };
  // A message being edited shows its files and images stored again, to keep, take out or add to.
  handle('trivium:messageAttachments', (path: string, run: number) =>
    attachments.fromMessage(host.messageFiles(path, run)),
  );
  handle(
    'trivium:editMessage',
    async (path: string, run: number, text: string, ids?: string[]) => {
      const result = await host.editMessage(
        path,
        run,
        text,
        ids && attachments.build(ids),
      );
      if (result?.outcome !== 'returned') {
        if (ids?.length && result) {
          attachments.drop(ids);
        }
        return result;
      }
      // Unsent, it goes back to the message box with the attachments the edit had.
      const {prompt, files, ...rest} = result;
      return {
        ...rest,
        draft: {
          text: prompt,
          attachments: ids
            ? attachments.copies(ids)
            : attachments.fromMessage(files),
        },
      };
    },
  );
  handle('trivium:fork', async (path: string, run: number) =>
    draftOf(await host.fork(path, run)),
  );
  handle(
    'trivium:send',
    async (
      path: string,
      text: string,
      mode: 'prompt' | 'steer' | 'followUp',
      ids?: string[],
    ) => {
      const result = await host.send(
        path,
        text,
        mode,
        ids?.length ? attachments.build(ids) : undefined,
      );
      if (ids?.length && result.outcome !== 'stopped') {
        attachments.drop(ids);
      }
      return result;
    },
  );
  handle('trivium:pickAttachments', async () => {
    const result = await dialog.showOpenDialog(window!, {
      title: t('Attach files'),
      properties: ['openFile', 'multiSelections'],
    });
    return result.canceled ? [] : attachments.fromPaths(result.filePaths);
  });
  handle('trivium:attachPaths', (paths: string[]) =>
    attachments.fromPaths(paths),
  );
  handle(
    'trivium:attachImageData',
    (name: string, mimeType: string, base64: string) =>
      attachments.fromImageData(name, mimeType, base64),
  );
  handle('trivium:dropAttachments', (ids: string[]) => attachments.drop(ids));
  handle('trivium:pendingTrust', () => host.trustRequests());
  handle('trivium:answerTrust', (id: string, choice: TrustChoice) =>
    host.answerTrust(id, choice),
  );
  handle('trivium:abort', (path: string) => host.abort(path));
  handle('trivium:commands', (path: string) => host.commands(path));
  handle(
    'trivium:completeCommand',
    (path: string, name: string, prefix: string) =>
      host.completeCommand(path, name, prefix),
  );
  handle('trivium:setModel', (path: string, key: string, level: string) =>
    host.setModel(path, key, level),
  );
  handle(
    'trivium:setAgentOption',
    (path: string, option: string, value: string) =>
      host.setAgentOption(path, String(option), String(value)),
  );
  handle('trivium:pendingDialogs', () => broker.requests());
  handle('trivium:answerDialog', (id: string, answer: DialogAnswer) =>
    broker.answer(id, answer),
  );
  handle('trivium:keepChanges', (path: string, files?: string[]) =>
    host.keepChanges(path, files),
  );
  handle('trivium:revertChanges', (path: string, files?: string[]) =>
    host.revertChanges(path, files),
  );
  handle('trivium:getSettings', () => settings.get(), true);
  handle(
    'trivium:subagentSession',
    (parent: string, file: string) => host.subagentSession(parent, file),
    true,
  );
  handle(
    'trivium:openSubagentWindow',
    (input: SubagentWindowInput) => openSubagentWindow(input),
    true,
  );
  // A subagent's window can stop it too; the host checks the file belongs to the session.
  handle(
    'trivium:stopSubagent',
    (parent: string, file: string) => host.stopSubagent(parent, file),
    true,
  );
  handle(
    'trivium:showSession',
    (path: string) => {
      if (!window) {
        return;
      }
      window.show();
      window.focus();
      send({type: 'focus_session', path});
    },
    true,
  );
  handle('trivium:updateSettings', async (patch: Partial<TriviumSettings>) => {
    const next = await settings.update(patch);
    if (patch.credentials) {
      credentials.capture(next.credentials);
    }
    if (patch.textSize) {
      window?.webContents.setZoomFactor(next.textSize);
    }
    applyLanguage();
    if (patch.language) {
      quotas.clear();
      setMenu();
    }
    if (patch.theme) {
      applyTheme();
    }
    return next;
  });
  handle('trivium:getTheme', () => themes.state(), true);
  handle('trivium:saveTheme', async (theme: unknown) => {
    const state = await themes.save(theme);
    sendSubagentWindows(state);
    return state;
  });
  handle('trivium:saveThemePreset', (name: unknown, theme: unknown) =>
    themes.savePreset(name, theme),
  );
  handle('trivium:deleteThemePreset', (name: unknown) =>
    themes.deletePreset(name),
  );
  handle('trivium:credentialVariables', async (names: string[]) => {
    await credentials.refresh(names);
    return credentials.variables(names);
  });
  handle(
    'trivium:setCredentialValues',
    async (values: Record<string, string>) => {
      await credentials.set(values);
      return credentials.variables(Object.keys(values));
    },
  );
  handle('trivium:appDetails', (id: AppId) => host.describeApp(id));
  handle('trivium:addExtension', async (id: AppId) => {
    const result = await dialog.showOpenDialog(window!, {
      title: t('Add an extension'),
      properties: ['openFile', 'openDirectory'],
      filters: [{name: 'Extensions', extensions: ['ts', 'js', 'mjs']}],
    });
    const path = result.canceled ? undefined : result.filePaths[0];
    if (!path) {
      return undefined;
    }
    const current = settings.app(id);
    if (!current.added.includes(path)) {
      await settings.update({
        apps: {
          ...settings.get().apps,
          [id]: {...current, added: [...current.added, path]},
        },
      });
    }
    return host.describeApp(id);
  });
  handle('trivium:installPackage', async (id: AppId, source: string) => {
    await host.installPackage(packageSource(source));
    return host.describeApp(id);
  });
  const setPermissionMode = async (level: PermissionModeId) => {
    if (!isPermissionMode(level)) {
      throw new Error(`Unknown permission mode: ${level}`);
    }
    await host.setPermissionMode(level);
  };
  handle(
    'trivium:setPermissionLevel',
    async (id: AppId, level: PermissionModeId) => {
      await setPermissionMode(level);
      return host.describeApp(id);
    },
  );
  handle('trivium:setSessionPermissions', async (level: PermissionModeId) => {
    await setPermissionMode(level);
    return {level};
  });
  handle('trivium:reloadApp', (id: AppId) => host.reloadApp(id));
  handle('trivium:createSkill', (id: AppId, draft: SkillDraft) =>
    host.createSkill(id, draft),
  );
  handle('trivium:readSkill', (id: AppId, path: string) =>
    host.readSkill(id, path),
  );
  handle('trivium:saveSkill', (id: AppId, path: string, text: string) =>
    host.saveSkill(id, path, text),
  );
  handle('trivium:pickSkill', async () => {
    const result = await dialog.showOpenDialog(window!, {
      title: t('Upload a skill'),
      // Windows and Linux can't pick files and folders in one dialog; a folder can be dropped instead.
      properties:
        process.platform === 'darwin'
          ? ['openFile', 'openDirectory']
          : ['openFile'],
      filters: [{name: t('Skills'), extensions: ['md', 'zip', 'skill']}],
    });
    return result.canceled ? undefined : result.filePaths[0];
  });
  handle('trivium:inspectSkill', (id: AppId, path: string) =>
    host.inspectSkill(id, path),
  );
  handle('trivium:importSkill', (id: AppId, path: string, replace: boolean) =>
    host.importSkill(id, path, replace, target => shell.trashItem(target)),
  );
  handle('trivium:customizeSkill', (id: AppId, path: string) =>
    host.customizeSkill(id, path),
  );
  handle('trivium:revealSkill', async (id: AppId, path: string) =>
    shell.showItemInFolder(await host.skillPath(id, path)),
  );
  handle('trivium:revealFile', (file: string) => {
    const target = String(file);
    // Explorer and Finder say nothing about a file that isn't there.
    if (!existsSync(target)) {
      throw new Error(t('{file} is gone.', {file: basename(target)}));
    }
    shell.showItemInFolder(target);
  });
  handle('trivium:deleteSkill', (id: AppId, path: string) =>
    host.deleteSkill(id, path, target => shell.trashItem(target)),
  );
  handle('trivium:exportSession', async (path: string) => {
    const info = host.exportInfo(path);
    const result = await dialog.showSaveDialog(window!, {
      title: t('Export session'),
      defaultPath: join(
        app.getPath('downloads'),
        `${exportFileName(info.title)}.md`,
      ),
      filters: [
        {name: 'Markdown', extensions: ['md']},
        {name: 'pi session file', extensions: ['jsonl']},
      ],
    });
    if (result.canceled || !result.filePath) {
      return undefined;
    }
    // The session file itself, which pi can open again, or a readable copy of the conversation.
    if (/\.jsonl$/i.test(result.filePath)) {
      await copyFile(path, result.filePath);
    } else {
      await writeFile(result.filePath, sessionMarkdown(info));
    }
    return result.filePath;
  });
  handle('trivium:copyText', (text: string) => clipboard.writeText(text), true);
  handle('trivium:deleteSessions', (paths: string[]) =>
    host.deleteSessions(paths, path => shell.trashItem(path)),
  );
  handle('trivium:archiveSessions', (paths: string[], archived: boolean) =>
    host.archiveSessions(paths, archived),
  );
  handle('trivium:renameSession', (path: string, name: string) =>
    host.renameSession(path, name),
  );
  handle('trivium:providers', () =>
    listProviders(
      host.runtime,
      new Set(readCustomProviders(getAgentDir()).map(provider => provider.id)),
      isBuiltIn,
    ),
  );
  handle('trivium:login', (providerId: string, type: 'api_key' | 'oauth') => {
    // The flow reports progress through events; the call returns at once.
    void login.start(host.runtime, providerId, type);
  });
  handle('trivium:answerLogin', (id: string, value: string | undefined) =>
    login.answer(id, value),
  );
  handle('trivium:logout', async (providerId: string) => {
    await host.runtime.logout(providerId);
    quotas.clear();
  });
  handle('trivium:customProviders', () => readCustomProviders(getAgentDir()));
  handle(
    'trivium:fetchModels',
    (endpoint: Pick<CustomProvider, 'baseUrl' | 'api' | 'apiKey'>) =>
      fetchModels(endpoint),
  );
  // pi reads models.json again on refresh; network catalogs stay as they are.
  handle(
    'trivium:saveCustomProvider',
    async (provider: CustomProvider, previousId?: string) => {
      await saveCustomProvider(getAgentDir(), provider, previousId);
      await host.runtime.refresh({allowNetwork: false});
      return readCustomProviders(getAgentDir());
    },
  );
  handle('trivium:removeCustomProvider', async (id: string) => {
    await removeCustomProvider(getAgentDir(), id);
    await host.runtime.refresh({allowNetwork: false});
    return readCustomProviders(getAgentDir());
  });
  handle('trivium:agents', () => agents.list());
  handle('trivium:registryAgents', () => agents.registryAgents());
  handle('trivium:installAgent', (id: string) => agents.install(String(id)));
  handle('trivium:saveAgent', (input: AgentInput, id?: string) =>
    agents.save(input, id),
  );
  handle('trivium:checkAgent', (id: string) => agents.check(String(id)));
  handle('trivium:removeAgent', (id: string) => agents.remove(String(id)));
  handle('trivium:signInAgent', (id: string, method: string) =>
    agents.signIn(String(id), String(method)),
  );
  handle(
    'trivium:agentTerminal',
    (id: string, method: string, cols: number, rows: number) =>
      agents.terminal(String(id), String(method), Number(cols), Number(rows)),
  );
  handle('trivium:connectors', () => connectors.view());
  handle('trivium:checkConnectors', () => connectors.check());
  handle(
    'trivium:saveConnector',
    (input: ConnectorInput, previousName?: string) =>
      connectors.save(input, previousName),
  );
  handle('trivium:importConnectors', (json: string, name?: string) =>
    connectors.import(json, name),
  );
  handle('trivium:removeConnector', (name: string) => connectors.remove(name));
  handle(
    'trivium:setConnector',
    (name: string, patch: {enabled?: boolean; exposure?: McpExposure}) =>
      connectors.set(name, patch),
  );
  handle(
    'trivium:setToolExposure',
    (name: string, tool: string, exposure: McpExposure) =>
      connectors.setToolExposure(name, tool, exposure),
  );
  handle('trivium:signInConnector', (name: string) => connectors.signIn(name));
  handle('trivium:signOutConnector', (name: string) =>
    connectors.signOut(name),
  );
  handle('trivium:presetProvider', (id: string) => {
    const {mainApi: _mainApi, ...preset} = readPresetProvider(
      getAgentDir(),
      host.runtime,
      id,
    );
    const prefix = `${id}/`;
    const hidden = settings
      .get()
      .hiddenModels.filter(key => key.startsWith(prefix))
      .map(key => key.slice(prefix.length));
    return {...preset, hidden};
  });
  handle('trivium:fetchPresetModels', (id: string, baseUrl: string) =>
    fetchPresetModels(getAgentDir(), host.runtime, id, baseUrl),
  );
  handle(
    'trivium:savePresetProvider',
    async (id: string, changes: PresetProviderChanges) => {
      await savePresetProvider(getAgentDir(), host.runtime, id, changes);
      const prefix = `${id}/`;
      const others = settings
        .get()
        .hiddenModels.filter(key => !key.startsWith(prefix));
      await settings.update({
        hiddenModels: [
          ...others,
          ...changes.hidden.map(model => prefix + model),
        ],
      });
      await host.runtime.refresh({allowNetwork: false});
    },
  );
  handle('trivium:setDefaultModel', async (key: string, level: string) => {
    const slash = key.indexOf('/');
    const manager = SettingsManager.create(homedir(), getAgentDir());
    manager.setDefaultModelAndProvider(
      key.slice(0, slash),
      key.slice(slash + 1),
    );
    manager.setDefaultThinkingLevel(
      level as Parameters<SettingsManager['setDefaultThinkingLevel']>[0],
    );
    await manager.flush();
  });
  handle('trivium:appInfo', () => {
    const manager = SettingsManager.create(homedir(), getAgentDir());
    const provider = manager.getDefaultProvider();
    const model = manager.getDefaultModel();
    return {
      version: app.getVersion(),
      piVersion: VERSION,
      electron: process.versions.electron,
      node: process.versions.node,
      agentDir: getAgentDir(),
      sessionsDir: join(getAgentDir(), 'sessions'),
      triviumDir,
      defaultModel: provider && model ? `${provider}/${model}` : undefined,
      defaultThinkingLevel: manager.getDefaultThinkingLevel(),
    };
  });
  handle('trivium:updateStatus', () => updater.get());
  handle('trivium:checkForUpdates', () => updater.check());
  handle('trivium:installUpdate', () => updater.install());
  handle('trivium:previousReleases', () => updater.previousReleases());
  handle('trivium:whatsNew', async () => {
    const {showWhatsNew, seenVersion} = settings.get();
    const releases = whatsNew(
      await readFile(join(assets, CHANGELOG_FILES[getLocale()]), 'utf8'),
      app.getVersion(),
      seenVersion,
    );
    if (showWhatsNew || !releases.length) {
      return releases;
    }
    // Counts as seen while turned off, so that turning it back on waits for the next version.
    await settings.update({seenVersion: app.getVersion()});
    return [];
  });
  handle('trivium:dismissWhatsNew', async () => {
    await settings.update({seenVersion: app.getVersion()});
  });
  handle('trivium:installRelease', (version: unknown) => {
    if (typeof version !== 'string') {
      throw new TypeError('A version is required.');
    }
    return updater.installPrevious(version);
  });
  handle('trivium:openPath', async (path: string) => {
    mkdirSync(path, {recursive: true});
    const error = await shell.openPath(path);
    if (error) {
      throw new Error(error);
    }
  });
  handle('trivium:memoryOverview', () => memory.overview());
  handle('trivium:memoryFile', (target: MemoryTarget) => memory.file(target));
  handle('trivium:memoryDays', () => memory.days());
  handle('trivium:memoryDeleted', () => memory.deleted());
  handle(
    'trivium:memoryAdd',
    (
      target: MemoryTarget,
      category: MemoryCategory | undefined,
      text: string,
    ) => memory.add(target, category, text),
  );
  handle(
    'trivium:memoryEdit',
    (
      target: MemoryTarget,
      entry: MemoryEntryRef,
      category: MemoryCategory | undefined,
      text: string,
    ) => memory.edit(target, entry, category, text),
  );
  handle(
    'trivium:memoryDelete',
    (target: MemoryTarget, entry: MemoryEntryRef) =>
      memory.delete(target, entry),
  );
  handle(
    'trivium:memoryMoveToTop',
    (target: MemoryTarget, entry: MemoryEntryRef) =>
      memory.moveToTop(target, entry),
  );
  handle('trivium:memoryRestore', (id: string) => memory.restore(id));
  handle('trivium:setMemoryConsent', (cwd: string, allowed: boolean) =>
    memory.setConsent(cwd, allowed),
  );
  handle('trivium:keepMemoryLocal', (cwd: string) => memory.keepLocal(cwd));
  handle('trivium:usage', async () =>
    usage.report(await host.listSessions(), provider =>
      host.runtime.isUsingOAuth(provider),
    ),
  );
  handle('trivium:modelPrice', (provider: string, model: string) => {
    const cost = host.runtime.getModel(provider, model)?.cost;
    return cost
      ? {
          input: cost.input,
          output: cost.output,
          cacheRead: cost.cacheRead,
          cacheWrite: cost.cacheWrite,
        }
      : undefined;
  });
  handle('trivium:quota', (key: string, again: boolean) => {
    const slash = key.indexOf('/');
    return quotas.read(key.slice(0, slash), key.slice(slash + 1), again);
  });
  handle('trivium:quotas', (again: boolean) => quotas.all(again));
  handle('trivium:proxyStatus', () => proxy.status());
  handle('trivium:setProxyEnabled', (on: boolean) =>
    proxy.setEnabled(Boolean(on)),
  );
  handle('trivium:saveProxyOptions', (patch: Partial<ProxyOptions>) =>
    proxy.saveOptions(patch),
  );
  handle(
    'trivium:saveProxyKey',
    (
      id: string | undefined,
      name: string,
      value: string,
      purpose?: ProxyKeyPurpose,
    ) =>
      proxy.saveKey(
        id || undefined,
        String(name),
        String(value ?? ''),
        purpose,
      ),
  );
  handle('trivium:setProxyKeyEnabled', (id: string, enabled: boolean) =>
    proxy.setKeyEnabled(id, enabled),
  );
  handle('trivium:removeProxyKey', (id: string) => proxy.removeKey(id));
  handle('trivium:saveProxyAliases', (aliases: ProxyAlias[]) =>
    proxy.saveAliases(aliases),
  );
  handle('trivium:proxyLog', async () => {
    await proxy.log.loaded;
    return proxy.log.list();
  });
  handle('trivium:proxyExchange', async (id: string) => {
    await proxy.log.loaded;
    return proxy.log.get(String(id));
  });
  handle('trivium:clearProxyLog', () => proxy.log.clear());
  // Settings, keys, sessions, chats, sign-ins and change snapshots are left alone.
  handle('trivium:clearLogs', async () => {
    await Promise.all([
      proxy.log.clear(),
      services.clearLogs(),
      usage.clearCache(),
      browser.clearCache(),
      electronSession.defaultSession.clearCache(),
    ]);
  });
  handle('trivium:openFile', async (file: string) => {
    const error = await shell.openPath(file);
    if (error) {
      throw new Error(error);
    }
  });
  handle('trivium:readChangedFile', (path: string, file: string) =>
    host.readChangedFile(path, file),
  );
  handle('trivium:openReader', async (path: string, file: string) => {
    const target = await host.previewTarget(path, file);
    return reader.open(target.file, target.root, target.rel);
  });
  handle('trivium:pickReaderFile', async (path: string) => {
    const result = await dialog.showOpenDialog(window!, {
      title: t('Preview a file'),
      defaultPath: host.cwdOf(path),
      properties: ['openFile'],
    });
    const file = result.filePaths[0];
    if (result.canceled || !file) {
      return undefined;
    }
    // A file the user picked may come from anywhere; its page loads only from its own folder.
    const target = await host
      .previewTarget(path, file)
      .catch(() => ({file, root: dirname(file), rel: file}));
    return reader.open(target.file, target.root, target.rel);
  });
  handle('trivium:reloadReader', (id: string) => reader.reload(id));
  handle('trivium:setReaderScripts', (id: string, on: boolean) =>
    reader.setScripts(id, Boolean(on)),
  );
  handle('trivium:closeReader', (id: string) => reader.close(id));
  handle('trivium:renderPlantUml', (code: string) =>
    renderPlantUml(String(code)),
  );
  handle('trivium:imageData', (path: string, id: string) => {
    const image = host.image(path, id);
    return `data:${image.mimeType};base64,${image.data}`;
  });
  handle(
    'trivium:saveImage',
    async (path: string, id: string, name: string) => {
      const image = host.image(path, id);
      const result = await dialog.showSaveDialog(window!, {
        title: t('Save image'),
        defaultPath: join(app.getPath('downloads'), basename(name)),
      });
      if (result.canceled || !result.filePath) {
        return false;
      }
      await writeFile(result.filePath, Buffer.from(image.data, 'base64'));
      return true;
    },
  );
  handle(
    'trivium:saveDiagram',
    async (name: string, format: 'svg' | 'png', data: string) => {
      const png = format === 'png';
      const result = await dialog.showSaveDialog(window!, {
        title: t('Save diagram'),
        defaultPath: join(
          app.getPath('downloads'),
          `${exportFileName(String(name))}.${png ? 'png' : 'svg'}`,
        ),
        filters: [
          png
            ? {name: t('PNG image'), extensions: ['png']}
            : {name: t('SVG image'), extensions: ['svg']},
        ],
      });
      if (result.canceled || !result.filePath) {
        return undefined;
      }
      await writeFile(
        result.filePath,
        png ? Buffer.from(String(data), 'base64') : String(data),
      );
      return result.filePath;
    },
  );
  handle('trivium:gitStatus', (path: string) => host.gitStatus(path));
  handle('trivium:services', () => services.list());
  handle('trivium:stopService', (id: string) => services.stop(id));
  // The Terminal tab's calls: only the window's own page makes them.
  handle(
    'trivium:terminalOpen',
    (
      session: string,
      cwd: string,
      cols: number,
      rows: number,
      restart?: boolean,
    ) =>
      terminals.open(
        String(session),
        String(cwd),
        Number(cols),
        Number(rows),
        Boolean(restart),
      ),
  );
  handle('trivium:terminalWrite', (session: string, data: string) =>
    terminals.write(String(session), String(data)),
  );
  handle(
    'trivium:terminalResize',
    (session: string, cols: number, rows: number) =>
      terminals.resize(String(session), Number(cols), Number(rows)),
  );
  handle('trivium:terminalKill', (session: string) =>
    terminals.kill(String(session)),
  );
  // The Browser tabs' calls. A page is only taken from a webview of the window's own, on the browser's storage.
  handle('trivium:browserTabs', () => browser.list());
  handle('trivium:browserOpen', (session: string, url?: string) =>
    browser.open(String(session), url ? String(url) : undefined),
  );
  handle('trivium:browserAttach', (id: string, webContentsId: number) =>
    browser.attach(String(id), Number(webContentsId), window!.webContents),
  );
  handle('trivium:browserGo', (id: string, url: string) =>
    browser.go(String(id), String(url)),
  );
  handle(
    'trivium:browserCommand',
    (
      id: string,
      command: 'back' | 'forward' | 'reload' | 'stop' | 'devtools' | 'external',
    ) => browser.command(String(id), command),
  );
  handle('trivium:browserClose', (id: string) => browser.close(String(id)));
  handle('trivium:browserClearData', () => browser.clearData());
  // The Launch button's calls: only the window's own page makes them.
  handle('trivium:launchTasks', (path: string) => launcher.list(String(path)));
  handle('trivium:launchTask', (path: string, label: string) =>
    launcher.launch(String(path), String(label)),
  );
  handle('trivium:launchState', () => launcher.state());
  handle('trivium:stopInfra', (project: string) =>
    launcher.stopInfra(String(project)),
  );
  handle('trivium:checkInfra', (project: string) =>
    launcher.checkInfra(String(project)),
  );
  handle('trivium:dismissLaunch', (path: string, label: string) =>
    launcher.dismiss(String(path), String(label)),
  );
  handle(
    'trivium:openExternal',
    async (url: string) => {
      if (!/^https?:\/\//i.test(url)) {
        throw new Error('Only web addresses open in the browser.');
      }
      await shell.openExternal(url);
    },
    true,
  );
  handle(
    'trivium:gitDiff',
    (path: string, file: Pick<GitFile, 'rel' | 'area'>) =>
      host.gitDiff(path, file),
  );
  handle('trivium:gitHistory', (path: string, limit: number) =>
    host.gitHistory(path, limit),
  );
  handle('trivium:gitCommit', (path: string, id: string) =>
    host.gitCommit(path, id),
  );
  handle(
    'trivium:gitCommitDiff',
    (path: string, id: string, file: Pick<GitCommitFile, 'rel' | 'from'>) =>
      host.gitCommitDiff(path, id, file),
  );
  handle('trivium:gitCompareRefs', (path: string) => host.gitCompareRefs(path));
  handle(
    'trivium:gitCompare',
    (path: string, base: GitRef, compare: GitRef, mode: CompareMode) =>
      host.gitCompare(path, base, compare, mode),
  );
  handle(
    'trivium:gitCompareDiff',
    (
      path: string,
      from: string,
      to: string,
      file: Pick<GitCommitFile, 'rel' | 'from'>,
    ) => host.gitCompareDiff(path, from, to, file),
  );
  handle('trivium:gitAction', (path: string, action: GitAction) =>
    host.gitAction(path, action),
  );
  handle('trivium:gitDraftMessage', (path: string) =>
    host.gitDraftMessage(path),
  );
  handle(
    'trivium:rewritePrompt',
    (
      text: string,
      to: {path: string} | {model: string | undefined},
      id: string,
    ) => host.rewritePrompt(text, to, id),
  );
  handle('trivium:cancelRewrite', (id: string) => host.cancelRewrite(id));
  handle('trivium:gitFileAt', (path: string, id: string, rel: string) =>
    host.gitFileAt(path, String(id), String(rel)),
  );
  handle('trivium:projectFiles', (path: string, ignored: boolean) =>
    host.projectFiles(path, Boolean(ignored)),
  );
  handle('trivium:projectFile', (path: string, rel: string) =>
    host.projectFile(path, String(rel)),
  );
  handle('trivium:openInEditor', async (file: string, line?: number) => {
    const target = String(file);
    const command = await vsCodeCommand();
    if (command) {
      try {
        await launch(command, editorArgs(target, Number(line)));
        return;
      } catch {
        // Its link, below, still opens the file once the user allows it.
      }
    }
    if (app.getApplicationNameForProtocol('vscode://')) {
      await shell.openExternal(editorUrl(target, Number(line)));
      return;
    }
    // Without VS Code, the file opens in its default app.
    const error = await shell.openPath(target);
    if (error) {
      throw new Error(error);
    }
  });
}

/**
 * VS Code's own executable, found from what handles its links: Code.exe on Windows, the `code` command inside the
 * app on macOS. Started directly, it opens a file at once; its link first asks the user to allow it, in a window
 * Windows may leave behind the others, so to the user nothing seems to happen.
 */
async function vsCodeCommand(): Promise<string | undefined> {
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    return undefined;
  }
  const info = await app
    .getApplicationInfoForProtocol('vscode://')
    .catch(() => undefined);
  if (!info?.path) {
    return undefined;
  }
  const command =
    process.platform === 'darwin'
      ? join(info.path, 'Contents', 'Resources', 'app', 'bin', 'code')
      : info.path;
  if (process.platform === 'win32' && !/\.exe$/i.test(command)) {
    return undefined;
  }
  return existsSync(command) ? command : undefined;
}

/** Starts another app on its own, so it keeps running whatever Trivium does. */
function launch(command: string, args: string[]): Promise<void> {
  const env = {...process.env};
  // Inherited, this would start VS Code, itself Electron, as plain Node.
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((done, fail) => {
    const child = spawn(command, args, {detached: true, stdio: 'ignore', env});
    child.once('error', fail);
    child.once('spawn', () => {
      child.unref();
      done();
    });
  });
}

/** Development aid: `npm run dev` rebuilds into dist; reload the page, or swap only the stylesheet when that is all that changed. */
function reloadOnRebuild(target: BrowserWindow): void {
  const changed = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const watcher = watch(assets, (_event, file) => {
    if (
      !file ||
      !['renderer.js', 'preload.cjs', 'index.html', 'styles.css'].includes(file)
    ) {
      return;
    }
    changed.add(file);
    // One save can write a file several times; act once it settles.
    clearTimeout(timer);
    timer = setTimeout(() => {
      const styleOnly = [...changed].every(name => name === 'styles.css');
      changed.clear();
      if (target.isDestroyed()) {
        return;
      }
      console.log(styleOnly ? '[dev] updated styles' : '[dev] reloaded window');
      if (styleOnly) {
        void target.webContents
          .executeJavaScript(
            `document.querySelector('link[href^="styles.css"]').href = "styles.css?" + Date.now()`,
          )
          .catch(console.error);
      } else {
        target.webContents.reloadIgnoringCache();
      }
    }, 150);
  });
  target.on('closed', () => watcher.close());
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: windowBackground('chrome'),
    icon: join(
      assets,
      appIconFilename(process.platform === 'win32' ? 'ico' : 'png'),
    ),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(process.platform === 'win32'
      ? {
          frame: false,
          autoHideMenuBar: true,
        }
      : {}),
    trafficLightPosition: {x: 16, y: 18},
    show: false,
    webPreferences: {
      preload: join(assets, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // For Code's Browser tabs; will-attach-webview below decides what a webview may be.
      webviewTag: true,
    },
  });
  setAppIcon();
  // A webview is a Browser tab's page: on the browser's own storage, with no preload, no Node and the sandbox, showing
  // a web page. Anything else the window's page asks for is refused.
  window.webContents.on('will-attach-webview', (event, preferences, params) => {
    delete preferences.preload;
    preferences.nodeIntegration = false;
    preferences.nodeIntegrationInSubFrames = false;
    preferences.contextIsolation = true;
    preferences.sandbox = true;
    preferences.webSecurity = true;
    preferences.allowRunningInsecureContent = false;
    preferences.backgroundThrottling = false;
    preferences.partition = BROWSER_PARTITION;
    if (
      params.partition !== BROWSER_PARTITION ||
      !/^(https?:|about:blank$)/i.test(params.src)
    ) {
      event.preventDefault();
    }
  });
  window.webContents.setWindowOpenHandler(({url}) => {
    if (/^https?:/.test(url)) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== page) {
      event.preventDefault();
    }
  });
  // A previewed page stays on Trivium's files, whose random tokens it cannot guess, or on a local service's
  // pages, and the PDF viewer loads its document; other web links open in the browser.
  window.webContents.on('will-frame-navigate', event => {
    if (
      event.isMainFrame ||
      event.url.startsWith(`${READER_SCHEME}://`) ||
      isLocalPage(event.url) ||
      isPdfViewerLoad(event.url, event.frame?.parent?.url)
    ) {
      return;
    }
    event.preventDefault();
    if (/^https?:/.test(event.url)) {
      void shell.openExternal(event.url);
    }
  });
  watchReaderSelection(window.webContents, reader, selection =>
    send({type: 'reader_selection', selection}),
  );
  window.once('ready-to-show', () => window?.show());
  // Closing the window quits on Windows and Linux; say first that the services will stop.
  window.on('close', event => {
    if (process.platform === 'darwin' || stopConfirmed || !running()) {
      return;
    }
    event.preventDefault();
    void confirmStop().then(ok => ok && window?.close());
  });
  // The custom title bar's maximize button reflects the window state.
  window.on('maximize', () =>
    window?.webContents.send('trivium:maximize-changed', true),
  );
  window.on('unmaximize', () =>
    window?.webContents.send('trivium:maximize-changed', false),
  );
  window.webContents.on('did-finish-load', () =>
    window?.webContents.setZoomFactor(settings.get().textSize),
  );
  // Development aid: TRIVIUM_CAPTURE=/path/shot.png saves a screenshot after the first render.
  const capture = process.env.TRIVIUM_CAPTURE;
  if (capture) {
    window.webContents.on('console-message', event =>
      console.log(`[page] ${event.message}`),
    );
    window.webContents.once('did-finish-load', () => {
      // TRIVIUM_EVAL runs a script in the page first, to put the UI into the state being checked.
      if (process.env.TRIVIUM_EVAL) {
        void window?.webContents
          .executeJavaScript(process.env.TRIVIUM_EVAL)
          .catch(console.error);
      }
      setTimeout(
        async () => {
          const image = await window?.webContents.capturePage();
          if (image) {
            writeFileSync(capture, image.toPNG());
          }
          // The page capture leaves out the native window buttons; tests capture this rectangle of the screen.
          const bounds = window?.getBounds();
          if (bounds) {
            console.log(
              `[bounds] ${bounds.x},${bounds.y},${bounds.width},${bounds.height}`,
            );
          }
        },
        Number(process.env.TRIVIUM_CAPTURE_DELAY ?? 3000),
      );
    });
  }
  if (process.env.TRIVIUM_DEV) {
    reloadOnRebuild(window);
  }
  // Development aid: scripts that drive the app through the main process's inspector reach the browser tool here.
  if (process.env.TRIVIUM_DEV) {
    Object.assign(globalThis, {
      triviumMain: {browser, runBrowserAction, window: () => window},
    });
  }
  void window.loadURL(page);
  window.on('closed', () => {
    window = undefined;
    // A subagent's window belongs to the main one; it would otherwise keep the app open with nothing to return to.
    for (const child of subagentWindows.values()) {
      if (!child.isDestroyed()) {
        child.close();
      }
    }
  });
}

/** Electron names the role menus in the system's language; the one Trivium names follows the setting. */
function setMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {role: 'appMenu'},
      {role: 'editMenu'},
      {
        label: t('View'),
        submenu: [
          {role: 'reload'},
          {role: 'toggleDevTools'},
          {type: 'separator'},
          {role: 'resetZoom'},
          {role: 'zoomIn'},
          {role: 'zoomOut'},
        ],
      },
      {role: 'windowMenu'},
    ]),
  );
}

app.whenReady().then(async () => {
  applyLanguage();
  applyTheme();
  if (process.platform === 'win32') {
    try {
      const portableLauncher = app.isPackaged
        ? process.env.PORTABLE_EXECUTABLE_FILE
        : undefined;
      const repaired = registerWindowsShortcuts(shell, {
        appData: app.getPath('appData'),
        appPath: portableLauncher
          ? dirname(portableLauncher)
          : app.getAppPath(),
        // A portable build extracts its runtime to a temporary directory on each launch.
        // Shortcuts must point to the durable launcher and its embedded icon instead.
        executable: portableLauncher ?? process.execPath,
        icon: portableLauncher ?? join(assets, appIconFilename('ico')),
        packaged: !process.defaultApp && app.isPackaged,
      });
      if (repaired.length) {
        await refreshWindowsIcons();
      }
    } catch (error) {
      console.error('Could not refresh Windows application branding:', error);
    }
  }
  setMenu();
  await host.init();
  // Services a crash left running show again in their sessions.
  void services
    .init()
    .catch((error: unknown) =>
      console.error('Could not check for services left running:', error),
    );
  // And the Compose projects Launch started; apps are never started again.
  void infra
    .init()
    .catch((error: unknown) =>
      console.error('Could not check launched infrastructure:', error),
    );
  // After the host: the proxy answers with the host's models.
  void proxy
    .init()
    .catch((error: unknown) =>
      console.error('Could not start the API proxy:', error),
    );
  agents.start();
  protocol.handle(READER_SCHEME, request => reader.respond(request));
  browser.session();
  registerIpc();
  createWindow();
  void updater
    .start()
    .catch((error: unknown) =>
      console.error('Could not start the update check:', error),
    );
  app.on('activate', () => {
    if (!window) {
      createWindow();
    }
  });
});

/** A page a local service serves, which the Preview panel may show. */
function isLocalPage(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)(:\d+)?(\/|$)/i.test(
    url,
  );
}

/** Set once the user agreed to stop the services, or there were none, so quitting goes ahead. */
let stopConfirmed = false;

/**
 * Whether quitting has anything to stop: services, launches under way, or Compose projects. Or may have: commands
 * that just ended or moved to the background, until a read has looked for what they left.
 */
function running(): boolean {
  return services.unsettled() || services.count() + launcher.count() > 0;
}

/** How long quitting waits for reads of the process list, which take a few seconds each on a busy Windows machine. */
const QUIT_READS_MS = 10_000;

/** How long quitting waits for Docker to stop what Launch started. */
const QUIT_DOCKER_MS = 20_000;

/** The one question and cleanup every way of quitting shares: closing the window, the updater, Quit. */
let quitting: Promise<boolean> | undefined;

function confirmStop(): Promise<boolean> {
  quitting ??= askAndStop().finally(() => {
    quitting = undefined;
  });
  return quitting;
}

function showBox(
  options: Electron.MessageBoxOptions,
): Promise<Electron.MessageBoxReturnValue> {
  return window && !window.isDestroyed()
    ? dialog.showMessageBox(window, options)
    : dialog.showMessageBox(options);
}

/**
 * Asks before quitting while sessions' services, launches or Compose projects run, then stops them all: they would
 * otherwise run on with nothing in Trivium to show or stop them. When Docker can't stop a project in time, the user
 * can try again, quit anyway and keep its record for next time, or stay.
 */
async function askAndStop(): Promise<boolean> {
  await services.settle(QUIT_READS_MS);
  const count = services.count() + launcher.count();
  if (!count) {
    stopConfirmed = true;
    return true;
  }
  const {response} = await showBox({
    type: 'question',
    buttons: [t('Stop and quit'), t('Cancel')],
    defaultId: 0,
    cancelId: 1,
    message:
      count === 1
        ? t('A service started by Trivium is still running')
        : t('{n} services started by Trivium are still running', {n: count}),
    detail: t(
      'Quitting stops them, such as dev servers and watchers your sessions started. To keep one, run it yourself outside Trivium.',
    ),
  });
  if (response !== 0) {
    return false;
  }
  launcher.shutdown();
  // Sessions may have gone on running commands while the question was open.
  await services.settle(QUIT_READS_MS);
  await services.stopAll().catch(() => {});
  for (;;) {
    const left = await launcher.stopInfraForQuit(QUIT_DOCKER_MS);
    if (!left.length) {
      break;
    }
    const {response: choice} = await showBox({
      type: 'warning',
      buttons: [t('Retry'), t('Quit anyway'), t('Cancel')],
      defaultId: 0,
      cancelId: 2,
      message: t("Couldn't stop everything"),
      detail: t(
        'Docker did not stop {names} in time. Quitting anyway leaves them running; Trivium checks them next time it opens.',
        {names: left.join(', ')},
      ),
    });
    if (choice === 1) {
      break;
    }
    if (choice === 2) {
      launcher.resume();
      return false;
    }
  }
  stopConfirmed = true;
  return true;
}

app.on('before-quit', event => {
  if (stopConfirmed || !running()) {
    return;
  }
  event.preventDefault();
  void confirmStop().then(ok => ok && app.quit());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Cleanup is synchronous, so it runs here without holding up the quit.
app.on('will-quit', () => {
  host.dispose();
  agents.dispose();
  updater.dispose();
  // Whatever is left, such as a service that started while the question was open.
  services.dispose();
  terminals.dispose();
  themes.dispose();
  reader.dispose();
  proxy.dispose();
});
