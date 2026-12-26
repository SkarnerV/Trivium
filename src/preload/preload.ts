import {contextBridge, ipcRenderer, webUtils} from 'electron';
import type {TriviumApi, HostEvent, TerminalEvent} from '../shared/protocol.ts';

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`trivium:${channel}`, ...args);

const api: TriviumApi = {
  setWorkMode: call('setWorkMode') as TriviumApi['setWorkMode'],
  setWindowChrome: call('setWindowChrome') as TriviumApi['setWindowChrome'],
  windowMinimize: call('windowMinimize') as TriviumApi['windowMinimize'],
  windowToggleMaximize: call(
    'windowToggleMaximize',
  ) as TriviumApi['windowToggleMaximize'],
  windowClose: call('windowClose') as TriviumApi['windowClose'],
  windowIsMaximized: call(
    'windowIsMaximized',
  ) as TriviumApi['windowIsMaximized'],
  listSessions: call('listSessions') as TriviumApi['listSessions'],
  listModels: call('listModels') as TriviumApi['listModels'],
  profiles: call('profiles') as TriviumApi['profiles'],
  recentProjects: call('recentProjects') as TriviumApi['recentProjects'],
  pickFolder: call('pickFolder') as TriviumApi['pickFolder'],
  projectBranch: call('projectBranch') as TriviumApi['projectBranch'],
  openSession: call('openSession') as TriviumApi['openSession'],
  setVisible: call('setVisible') as TriviumApi['setVisible'],
  setQueued: call('setQueued') as TriviumApi['setQueued'],
  updateGoal: call('updateGoal') as TriviumApi['updateGoal'],
  newSession: call('newSession') as TriviumApi['newSession'],
  editMessage: call('editMessage') as TriviumApi['editMessage'],
  messageAttachments: call(
    'messageAttachments',
  ) as TriviumApi['messageAttachments'],
  fork: call('fork') as TriviumApi['fork'],
  deleteSessions: call('deleteSessions') as TriviumApi['deleteSessions'],
  archiveSessions: call('archiveSessions') as TriviumApi['archiveSessions'],
  renameSession: call('renameSession') as TriviumApi['renameSession'],
  pickAttachments: call('pickAttachments') as TriviumApi['pickAttachments'],
  attachPaths: call('attachPaths') as TriviumApi['attachPaths'],
  attachImageData: call('attachImageData') as TriviumApi['attachImageData'],
  dropAttachments: call('dropAttachments') as TriviumApi['dropAttachments'],
  answerTrust: call('answerTrust') as TriviumApi['answerTrust'],
  pathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  send: call('send') as TriviumApi['send'],
  abort: call('abort') as TriviumApi['abort'],
  commands: call('commands') as TriviumApi['commands'],
  completeCommand: call('completeCommand') as TriviumApi['completeCommand'],
  setModel: call('setModel') as TriviumApi['setModel'],
  answerDialog: call('answerDialog') as TriviumApi['answerDialog'],
  keepChanges: call('keepChanges') as TriviumApi['keepChanges'],
  revertChanges: call('revertChanges') as TriviumApi['revertChanges'],
  gitStatus: call('gitStatus') as TriviumApi['gitStatus'],
  gitDiff: call('gitDiff') as TriviumApi['gitDiff'],
  gitHistory: call('gitHistory') as TriviumApi['gitHistory'],
  gitCommit: call('gitCommit') as TriviumApi['gitCommit'],
  gitCommitDiff: call('gitCommitDiff') as TriviumApi['gitCommitDiff'],
  gitCompareRefs: call('gitCompareRefs') as TriviumApi['gitCompareRefs'],
  gitCompare: call('gitCompare') as TriviumApi['gitCompare'],
  gitCompareDiff: call('gitCompareDiff') as TriviumApi['gitCompareDiff'],
  gitAction: call('gitAction') as TriviumApi['gitAction'],
  gitDraftMessage: call('gitDraftMessage') as TriviumApi['gitDraftMessage'],
  rewritePrompt: call('rewritePrompt') as TriviumApi['rewritePrompt'],
  cancelRewrite: call('cancelRewrite') as TriviumApi['cancelRewrite'],
  gitFileAt: call('gitFileAt') as TriviumApi['gitFileAt'],
  projectFiles: call('projectFiles') as TriviumApi['projectFiles'],
  projectFile: call('projectFile') as TriviumApi['projectFile'],
  openInEditor: call('openInEditor') as TriviumApi['openInEditor'],
  services: call('services') as TriviumApi['services'],
  stopService: call('stopService') as TriviumApi['stopService'],
  terminalOpen: call('terminalOpen') as TriviumApi['terminalOpen'],
  terminalWrite: call('terminalWrite') as TriviumApi['terminalWrite'],
  terminalResize: call('terminalResize') as TriviumApi['terminalResize'],
  terminalKill: call('terminalKill') as TriviumApi['terminalKill'],
  browserTabs: call('browserTabs') as TriviumApi['browserTabs'],
  browserOpen: call('browserOpen') as TriviumApi['browserOpen'],
  browserAttach: call('browserAttach') as TriviumApi['browserAttach'],
  browserGo: call('browserGo') as TriviumApi['browserGo'],
  browserCommand: call('browserCommand') as TriviumApi['browserCommand'],
  browserClose: call('browserClose') as TriviumApi['browserClose'],
  browserClearData: call('browserClearData') as TriviumApi['browserClearData'],
  launchTasks: call('launchTasks') as TriviumApi['launchTasks'],
  prepareLaunch: call('prepareLaunch') as TriviumApi['prepareLaunch'],
  startLaunch: call('startLaunch') as TriviumApi['startLaunch'],
  cancelLaunch: call('cancelLaunch') as TriviumApi['cancelLaunch'],
  launchState: call('launchState') as TriviumApi['launchState'],
  stopInfra: call('stopInfra') as TriviumApi['stopInfra'],
  checkInfra: call('checkInfra') as TriviumApi['checkInfra'],
  dismissLaunch: call('dismissLaunch') as TriviumApi['dismissLaunch'],
  openExternal: call('openExternal') as TriviumApi['openExternal'],
  openFile: call('openFile') as TriviumApi['openFile'],
  readChangedFile: call('readChangedFile') as TriviumApi['readChangedFile'],
  openReader: call('openReader') as TriviumApi['openReader'],
  pickReaderFile: call('pickReaderFile') as TriviumApi['pickReaderFile'],
  reloadReader: call('reloadReader') as TriviumApi['reloadReader'],
  setReaderScripts: call('setReaderScripts') as TriviumApi['setReaderScripts'],
  closeReader: call('closeReader') as TriviumApi['closeReader'],
  renderPlantUml: call('renderPlantUml') as TriviumApi['renderPlantUml'],
  imageData: call('imageData') as TriviumApi['imageData'],
  saveImage: call('saveImage') as TriviumApi['saveImage'],
  saveDiagram: call('saveDiagram') as TriviumApi['saveDiagram'],
  getSettings: call('getSettings') as TriviumApi['getSettings'],
  updateSettings: call('updateSettings') as TriviumApi['updateSettings'],
  getTheme: call('getTheme') as TriviumApi['getTheme'],
  saveTheme: call('saveTheme') as TriviumApi['saveTheme'],
  saveThemePreset: call('saveThemePreset') as TriviumApi['saveThemePreset'],
  deleteThemePreset: call(
    'deleteThemePreset',
  ) as TriviumApi['deleteThemePreset'],
  credentialVariables: call(
    'credentialVariables',
  ) as TriviumApi['credentialVariables'],
  setCredentialValues: call(
    'setCredentialValues',
  ) as TriviumApi['setCredentialValues'],
  appDetails: call('appDetails') as TriviumApi['appDetails'],
  addExtension: call('addExtension') as TriviumApi['addExtension'],
  installPackage: call('installPackage') as TriviumApi['installPackage'],
  exportSession: call('exportSession') as TriviumApi['exportSession'],
  copyText: call('copyText') as TriviumApi['copyText'],
  subagentSession: call('subagentSession') as TriviumApi['subagentSession'],
  openSubagentWindow: call(
    'openSubagentWindow',
  ) as TriviumApi['openSubagentWindow'],
  stopSubagent: call('stopSubagent') as TriviumApi['stopSubagent'],
  showSession: call('showSession') as TriviumApi['showSession'],
  setPermissionLevel: call(
    'setPermissionLevel',
  ) as TriviumApi['setPermissionLevel'],
  setSessionPermissions: call(
    'setSessionPermissions',
  ) as TriviumApi['setSessionPermissions'],
  reloadApp: call('reloadApp') as TriviumApi['reloadApp'],
  createSkill: call('createSkill') as TriviumApi['createSkill'],
  readSkill: call('readSkill') as TriviumApi['readSkill'],
  saveSkill: call('saveSkill') as TriviumApi['saveSkill'],
  pickSkill: call('pickSkill') as TriviumApi['pickSkill'],
  inspectSkill: call('inspectSkill') as TriviumApi['inspectSkill'],
  importSkill: call('importSkill') as TriviumApi['importSkill'],
  customizeSkill: call('customizeSkill') as TriviumApi['customizeSkill'],
  revealSkill: call('revealSkill') as TriviumApi['revealSkill'],
  revealFile: call('revealFile') as TriviumApi['revealFile'],
  deleteSkill: call('deleteSkill') as TriviumApi['deleteSkill'],
  providers: call('providers') as TriviumApi['providers'],
  login: call('login') as TriviumApi['login'],
  answerLogin: call('answerLogin') as TriviumApi['answerLogin'],
  logout: call('logout') as TriviumApi['logout'],
  customProviders: call('customProviders') as TriviumApi['customProviders'],
  fetchModels: call('fetchModels') as TriviumApi['fetchModels'],
  saveCustomProvider: call(
    'saveCustomProvider',
  ) as TriviumApi['saveCustomProvider'],
  removeCustomProvider: call(
    'removeCustomProvider',
  ) as TriviumApi['removeCustomProvider'],
  presetProvider: call('presetProvider') as TriviumApi['presetProvider'],
  fetchPresetModels: call(
    'fetchPresetModels',
  ) as TriviumApi['fetchPresetModels'],
  savePresetProvider: call(
    'savePresetProvider',
  ) as TriviumApi['savePresetProvider'],
  setDefaultModel: call('setDefaultModel') as TriviumApi['setDefaultModel'],
  connectors: call('connectors') as TriviumApi['connectors'],
  checkConnectors: call('checkConnectors') as TriviumApi['checkConnectors'],
  saveConnector: call('saveConnector') as TriviumApi['saveConnector'],
  importConnectors: call('importConnectors') as TriviumApi['importConnectors'],
  removeConnector: call('removeConnector') as TriviumApi['removeConnector'],
  setConnector: call('setConnector') as TriviumApi['setConnector'],
  setToolExposure: call('setToolExposure') as TriviumApi['setToolExposure'],
  signInConnector: call('signInConnector') as TriviumApi['signInConnector'],
  signOutConnector: call('signOutConnector') as TriviumApi['signOutConnector'],
  appInfo: call('appInfo') as TriviumApi['appInfo'],
  updateStatus: call('updateStatus') as TriviumApi['updateStatus'],
  checkForUpdates: call('checkForUpdates') as TriviumApi['checkForUpdates'],
  installUpdate: call('installUpdate') as TriviumApi['installUpdate'],
  previousReleases: call('previousReleases') as TriviumApi['previousReleases'],
  installRelease: call('installRelease') as TriviumApi['installRelease'],
  whatsNew: call('whatsNew') as TriviumApi['whatsNew'],
  dismissWhatsNew: call('dismissWhatsNew') as TriviumApi['dismissWhatsNew'],
  openPath: call('openPath') as TriviumApi['openPath'],
  memoryOverview: call('memoryOverview') as TriviumApi['memoryOverview'],
  memoryFile: call('memoryFile') as TriviumApi['memoryFile'],
  memoryDays: call('memoryDays') as TriviumApi['memoryDays'],
  memoryDeleted: call('memoryDeleted') as TriviumApi['memoryDeleted'],
  memoryAdd: call('memoryAdd') as TriviumApi['memoryAdd'],
  memoryEdit: call('memoryEdit') as TriviumApi['memoryEdit'],
  memoryDelete: call('memoryDelete') as TriviumApi['memoryDelete'],
  memoryMoveToTop: call('memoryMoveToTop') as TriviumApi['memoryMoveToTop'],
  memoryRestore: call('memoryRestore') as TriviumApi['memoryRestore'],
  setMemoryConsent: call('setMemoryConsent') as TriviumApi['setMemoryConsent'],
  keepMemoryLocal: call('keepMemoryLocal') as TriviumApi['keepMemoryLocal'],
  usage: call('usage') as TriviumApi['usage'],
  modelPrice: call('modelPrice') as TriviumApi['modelPrice'],
  quota: call('quota') as TriviumApi['quota'],
  quotas: call('quotas') as TriviumApi['quotas'],
  proxyStatus: call('proxyStatus') as TriviumApi['proxyStatus'],
  setProxyEnabled: call('setProxyEnabled') as TriviumApi['setProxyEnabled'],
  saveProxyOptions: call('saveProxyOptions') as TriviumApi['saveProxyOptions'],
  saveProxyKey: call('saveProxyKey') as TriviumApi['saveProxyKey'],
  setProxyKeyEnabled: call(
    'setProxyKeyEnabled',
  ) as TriviumApi['setProxyKeyEnabled'],
  removeProxyKey: call('removeProxyKey') as TriviumApi['removeProxyKey'],
  saveProxyAliases: call('saveProxyAliases') as TriviumApi['saveProxyAliases'],
  proxyLog: call('proxyLog') as TriviumApi['proxyLog'],
  proxyExchange: call('proxyExchange') as TriviumApi['proxyExchange'],
  clearProxyLog: call('clearProxyLog') as TriviumApi['clearProxyLog'],
  clearLogs: call('clearLogs') as TriviumApi['clearLogs'],
  onEvent(listener) {
    const wrapped = (_event: unknown, payload: HostEvent) => listener(payload);
    ipcRenderer.on('trivium:event', wrapped);
    return () => ipcRenderer.removeListener('trivium:event', wrapped);
  },
  onTerminal(listener) {
    const wrapped = (_event: unknown, payload: TerminalEvent) =>
      listener(payload);
    ipcRenderer.on('trivium:terminal', wrapped);
    return () => ipcRenderer.removeListener('trivium:terminal', wrapped);
  },
  onWindowMaximized(listener) {
    const wrapped = (_event: unknown, maximized: boolean) =>
      listener(maximized);
    ipcRenderer.on('trivium:maximize-changed', wrapped);
    return () =>
      ipcRenderer.removeListener('trivium:maximize-changed', wrapped);
  },
};

contextBridge.exposeInMainWorld('trivium', api);
