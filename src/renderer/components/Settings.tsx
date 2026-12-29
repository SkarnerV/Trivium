import {isWorkMode, WORK_MODES} from '../../shared/work-modes.ts';
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  isPermissionMode,
  PERMISSION_MODES,
  type PermissionModeId,
} from '../../shared/permissions.ts';
import type {
  AppDetails,
  AppId,
  AppInfo,
  AppSettings,
  ConnectorInfo,
  ConnectorsView,
  CustomProvider,
  ExtensionInfo,
  ExtensionSource,
  McpExposure,
  ModelPrice,
  PermissionSettings,
  ProviderInfo,
  ProxyKeyInfo,
  ProxyKeyPurpose,
  ProxyOptions,
  ProxyStatus,
  SessionUsage,
  SkillInfo,
  SkillSource,
  UsageReport,
} from '../../shared/protocol.ts';
import {EXPOSURES, joinCommand} from '../../shared/connectors.ts';
import {
  type CalendarDay,
  cacheShare,
  calendar,
  firstTokenOf,
  reprice,
  speedOf,
  summarize,
  type Tally,
  tokensOf,
  type UsageBar,
  type UsageRange,
} from '../../shared/usage.ts';
import {duration, relativeTime, shortPath, tokens} from '../format.ts';
import {useNow} from '../hooks.ts';
import {IS_WINDOWS, keyName} from '../platform.ts';
import {IDLE_DAYS} from '../threads.ts';
import {packageName} from '../../shared/packages.ts';
import {RECOMMENDED} from '../../shared/recommended.ts';
import {
  BackIcon,
  BookIcon,
  BotIcon,
  ChartIcon,
  Chevron,
  CloseIcon,
  CodeIcon,
  CopyIcon,
  FolderIcon,
  GaugeIcon,
  GearIcon,
  InfoIcon,
  KeyboardIcon,
  KeyIcon,
  PaletteIcon,
  PlugIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  SlidersIcon,
  TriviumIcon,
  UploadIcon,
} from '../icons.tsx';
import {
  askConfirm,
  getState,
  attempt,
  closeSettings,
  installUpdate,
  notify,
  openSession,
  openSettings,
  refreshModels,
  type SettingsSection,
  setState,
  showPermissionMode,
  showSettings,
  trivium,
  updateSettings,
  useStore,
} from '../store.ts';
import {THEMES} from '../theme.ts';
import {t, tx} from '../i18n.tsx';
import {
  getLocale,
  type Language,
  LOCALE_NAMES,
  LOCALES,
} from '../../shared/i18n.ts';
import {AddExtensionDialog} from './AddExtensionDialog.tsx';
import {AgentsGroup} from './AgentsGroup.tsx';
import {ConnectorDialog} from './ConnectorDialog.tsx';
import {CredentialsGroup} from './CredentialsGroup.tsx';
import {CustomProviderDialog} from './CustomProviderDialog.tsx';
import {Dropdown, type DropdownOption} from './Dropdown.tsx';
import {LimitsPage} from './LimitsPage.tsx';
import {LoginDialog} from './LoginDialog.tsx';
import {ModelSelect} from './ModelSelect.tsx';
import {PresetModelsDialog} from './PresetModelsDialog.tsx';
import {PreviousVersions} from './PreviousVersions.tsx';
import {NavItem, NavMeta, PageHeader, ProviderTile} from './PageParts.tsx';
import {ProxyKeyDialog} from './ProxyKeyDialog.tsx';
import {ProxyRequests} from './ProxyRequests.tsx';
import {SkillDialog} from './SkillDialog.tsx';
import {ThemePage} from './ThemePage.tsx';

/* Building blocks */

/** A button that reads as a word until it is pointed at. */
const QUIET =
  's-btn border-transparent bg-transparent text-ink-3 hover:bg-tray hover:text-ink';

/** What says where an item comes from, or how it runs, beside its name. */
const ASIDE = 'text-sm text-ink-3';

function Switch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="switch"
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

/** Rows under a title, ruled apart. */
function Group({
  title,
  description,
  aside,
  footer,
  children,
}: {
  /** Left out where the page's own header already names the rows. */
  title?: string;
  description?: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="s-group">
      {(title || description || aside) && (
        <div className="s-group-head">
          <div>
            {title && <h3>{title}</h3>}
            {description && <p>{description}</p>}
          </div>
          {aside}
        </div>
      )}
      <div className="border-t border-line">{children}</div>
      {footer && <p className="s-foot">{footer}</p>}
    </section>
  );
}

/** Where a page stands, in a line under its header. */
function Stats({items}: {items: Array<string | false>}) {
  return (
    <p className="m-0 text-sm text-ink-3">
      {items.filter(Boolean).join(' · ')}
    </p>
  );
}

/** One row: a label with an optional hint on the left, a control on the right. */
function Item({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="s-row py-3">
      <div className="s-row-text">
        <span className="s-label">{label}</span>
        {hint && <span className="s-hint">{hint}</span>}
      </div>
      {children && <div className="s-row-control">{children}</div>}
    </div>
  );
}

const openFolder = (path: string) => void attempt(() => trivium.openPath(path));

async function clearLogs(): Promise<void> {
  const ok = await askConfirm({
    title: t('Clear logs and caches?'),
    message: t(
      "Recorded proxy requests, the logs of finished background commands, the usage cache and the Browser's cache are deleted. Sessions, settings, keys and sign-ins are kept. This can't be undone.",
    ),
    confirmLabel: t('Clear'),
  });
  if (!ok) {
    return;
  }
  const cleared = await attempt(() => trivium.clearLogs().then(() => true));
  if (cleared) {
    notify(t('Logs and caches cleared'), 'info');
  }
}

/* General */

function General() {
  const settings = useStore(s => s.settings);
  const [info, setInfo] = useState<AppInfo>();
  useEffect(() => {
    void attempt(() => trivium.appInfo()).then(setInfo);
  }, []);
  if (!settings) return null;
  const folder = (label: string, path: string | undefined) =>
    path && (
      <Item
        label={label}
        hint={
          <span className="mono s-path" title={path}>
            {shortPath(path)}
          </span>
        }
      >
        <button
          type="button"
          className="s-icon-btn"
          aria-label={t(
            IS_WINDOWS
              ? 'Open {name} in File Explorer'
              : 'Open {name} in Finder',
            {name: label},
          )}
          title={t(IS_WINDOWS ? 'Open in File Explorer' : 'Open in Finder')}
          onClick={() => openFolder(path)}
        >
          <FolderIcon size={15} />
        </button>
      </Item>
    );
  return (
    <>
      <PageHeader
        title={t('General')}
        subtitle={t(
          'How Trivium looks, keeps sessions and gets your attention.',
        )}
      />
      <Group title={t('Appearance')}>
        <Item
          label={t('Language')}
          hint={t("System follows your computer's language")}
        >
          <Dropdown
            label={t('Language')}
            value={settings.language ?? 'system'}
            options={[
              {value: 'system', label: t('System')},
              ...LOCALES.map(locale => ({
                value: locale,
                label: LOCALE_NAMES[locale],
              })),
            ]}
            align="right"
            onChange={value =>
              void updateSettings({language: value as Language})
            }
          />
        </Item>
        <Item label={t('Text size')} hint={t('Scales the whole window')}>
          <Dropdown
            label={t('Text size')}
            value={String(settings.textSize)}
            options={[0.9, 1, 1.1, 1.25].map(size => ({
              value: String(size),
              label: `${Math.round(size * 100)}%`,
            }))}
            align="right"
            onChange={value => void updateSettings({textSize: Number(value)})}
          />
        </Item>
        <Item
          label={t('Conversation width')}
          hint={t('The widest the conversation and message box can grow')}
        >
          <Dropdown
            label={t('Conversation width')}
            value={String(settings.conversationWidth)}
            options={[
              {value: '720', label: t('Standard')},
              {value: '900', label: t('Wide')},
              {value: '1100', label: t('Extra wide')},
              {value: '0', label: t('Full width')},
            ]}
            align="right"
            onChange={value =>
              void updateSettings({conversationWidth: Number(value)})
            }
          />
        </Item>
      </Group>
      <Group title={t('Sessions')}>
        <Item
          label={t('Unload idle sessions')}
          hint={t(
            'Frees memory. An unloaded session reloads from disk when you open it.',
          )}
        >
          <Dropdown
            label={t('Unload idle sessions after')}
            value={String(settings.idleMinutes)}
            options={[
              {value: '10', label: t('After 10 minutes')},
              {value: '30', label: t('After 30 minutes')},
              {value: '120', label: t('After 2 hours')},
              {value: '0', label: t('Never')},
            ]}
            align="right"
            onChange={value =>
              void updateSettings({idleMinutes: Number(value)})
            }
          />
        </Item>
      </Group>
      <Group
        title={t('Notifications')}
        description={t('Only while Trivium is in the background.')}
      >
        <Item label={t('A run finishes')}>
          <Switch
            on={settings.notifyDone}
            label={t('Notify when a run finishes')}
            onChange={on => void updateSettings({notifyDone: on})}
          />
        </Item>
        <Item
          label={t('A session needs your answer')}
          hint={t('A question or an approval from an extension')}
        >
          <Switch
            on={settings.notifyWaiting}
            label={t('Notify when a session is waiting')}
            onChange={on => void updateSettings({notifyWaiting: on})}
          />
        </Item>
      </Group>
      <Group
        title={t('Storage')}
        description={t(
          "Sessions, logins and settings are pi's own, shared with the pi CLI.",
        )}
      >
        {folder(t('Agent folder'), info?.agentDir)}
        {folder(t('Session files'), info?.sessionsDir)}
        {folder(t('Trivium data'), info?.triviumDir)}
        <Item
          label={t('Logs and caches')}
          hint={t(
            'Proxy requests, background command logs, the usage cache and the Browser cache',
          )}
        >
          <button
            type="button"
            className="s-btn"
            onClick={() => void clearLogs()}
          >
            {t('Clear…')}
          </button>
        </Item>
      </Group>
      <Group
        title={t('Beta')}
        description={t('Still being tried out, so it may change or go away.')}
      >
        <Item
          label={t('Thread inbox')}
          hint={t(
            "Shows your conversations from every project as threads in one list, newest first. Settle a thread when you're done with it, and a new message brings it back. After {n} days without one, it settles itself.",
            {n: IDLE_DAYS},
          )}
        >
          <Switch
            on={settings.threadInbox}
            label={t('Thread inbox')}
            onChange={on => void updateSettings({threadInbox: on})}
          />
        </Item>
      </Group>
    </>
  );
}

/* Models and logins */

const loginLabel = (type: 'api_key' | 'oauth', configured: boolean) =>
  t(
    type === 'oauth'
      ? configured
        ? 'Log in again'
        : 'Log in'
      : configured
        ? 'Replace key'
        : 'Add API key',
  );

function ProviderRow({
  provider,
  onLogin,
  onLogout,
  onModels,
}: {
  provider: ProviderInfo;
  onLogin: (type: 'api_key' | 'oauth') => void;
  onLogout: () => void;
  /** Opens its models, offered once it is connected. */
  onModels: () => void;
}) {
  return (
    <div className="s-row s-provider">
      <ProviderTile id={provider.id} name={provider.name} />
      <div className="s-row-text">
        <span className="s-label">{provider.name}</span>
        {provider.configured && (
          <span className="s-hint">
            <span className="s-ok-dot" />
            {provider.how}
            {provider.models
              ? ` · ${t('{n} models', {n: provider.models})}`
              : ''}
          </span>
        )}
      </div>
      <div className="s-row-control">
        {provider.configured && provider.preset && (
          <button type="button" className="s-btn" onClick={onModels}>
            {t('Models')}
          </button>
        )}
        {provider.logins.map(option => (
          <button
            key={option.type}
            type="button"
            className={`s-btn${provider.configured ? '' : ' soft'}`}
            title={option.label}
            onClick={() => onLogin(option.type)}
          >
            {loginLabel(option.type, provider.configured)}
          </button>
        ))}
        {provider.canLogout && (
          <button type="button" className="s-btn" onClick={onLogout}>
            {t('Log out')}
          </button>
        )}
      </div>
    </div>
  );
}

const PROVIDERS_SHOWN = 8;

const API_NAMES: Record<CustomProvider['api'], string> = {
  'openai-completions': 'OpenAI-compatible',
  'openai-responses': 'OpenAI Responses',
  'anthropic-messages': 'Anthropic',
  'google-generative-ai': 'Gemini',
};

function CustomProviderRow({
  provider,
  onEdit,
}: {
  provider: CustomProvider;
  onEdit: () => void;
}) {
  let host = provider.baseUrl;
  try {
    host = new URL(provider.baseUrl).host;
  } catch {
    // Shown as written.
  }
  return (
    <div className="s-row s-provider">
      <ProviderTile id={provider.id} name={provider.name} />
      <div className="s-row-text">
        <span className="s-label">{provider.name}</span>
        <span className="s-hint">
          <span className="mono s-path" title={provider.baseUrl}>
            {host}
          </span>
          · {t(API_NAMES[provider.api])} ·{' '}
          {t(provider.models.length === 1 ? '{n} model' : '{n} models', {
            n: provider.models.length,
          })}
        </span>
      </div>
      <div className="s-row-control">
        <button type="button" className="s-btn" onClick={onEdit}>
          {t('Edit')}
        </button>
      </div>
    </div>
  );
}

function Models({
  providers,
  reload,
}: {
  providers: ProviderInfo[];
  reload: () => void;
}) {
  const [info, setInfo] = useState<AppInfo>();
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const login = useStore(s => s.login);
  const [custom, setCustom] = useState<CustomProvider[]>([]);
  /** The endpoint being edited: a provider, or null for a new one. */
  const [editing, setEditing] = useState<CustomProvider | null>();
  /** The built-in provider whose models are open. */
  const [presetId, setPresetId] = useState<string>();
  const loadCustom = useCallback(() => {
    void attempt(() => trivium.customProviders()).then(
      list => list && setCustom(list),
    );
  }, []);
  useEffect(() => {
    void attempt(() => trivium.appInfo()).then(setInfo);
    loadCustom();
  }, [loadCustom]);
  // Refresh once a login finishes, whatever the outcome.
  const loginDone = login?.events.some(event => event.type === 'done');
  useEffect(() => {
    if (loginDone) {
      reload();
      void refreshModels();
    }
  }, [loginDone, reload]);

  const startLogin = (provider: ProviderInfo, type: 'api_key' | 'oauth') => {
    setState({
      login: {providerId: provider.id, name: provider.name, events: []},
    });
    void attempt(() => trivium.login(provider.id, type));
  };
  const logout = async (provider: ProviderInfo) => {
    await attempt(() => trivium.logout(provider.id));
    reload();
    void refreshModels();
  };
  // Custom endpoints have a group of their own, edited instead of logged in to.
  const connected = providers.filter(
    provider => provider.configured && !provider.custom,
  );
  const others = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rest = providers.filter(
      provider => !provider.configured && !provider.custom,
    );
    return q
      ? rest.filter(
          provider =>
            provider.name.toLowerCase().includes(q) || provider.id.includes(q),
        )
      : rest;
  }, [providers, query]);
  const visible = query || showAll ? others : others.slice(0, PROVIDERS_SHOWN);
  const row = (provider: ProviderInfo) => (
    <ProviderRow
      key={provider.id}
      provider={provider}
      onLogin={type => startLogin(provider, type)}
      onLogout={() => void logout(provider)}
      onModels={() => setPresetId(provider.id)}
    />
  );
  return (
    <>
      <PageHeader
        title={t('Models and logins')}
        subtitle={tx('Shared with the pi CLI through {path}', {
          path: (
            <span className="mono">
              {info ? shortPath(info.agentDir) : '~/.pi/agent'}
            </span>
          ),
        })}
      />
      <Group
        title={`${t('Connected')}${connected.length ? ` · ${connected.length}` : ''}`}
      >
        {connected.length ? (
          connected.map(row)
        ) : (
          <div className="s-empty py-4">
            {t(
              'No provider is connected yet. Add one below to start a session.',
            )}
          </div>
        )}
      </Group>
      <Group
        title={t('Custom endpoints')}
        description={t(
          'Local servers, proxies and anything else that speaks an API pi knows.',
        )}
        aside={
          <button
            type="button"
            className="s-btn accent text-(--on-accent)"
            onClick={() => setEditing(null)}
          >
            <PlusIcon size={12} width={2.6} />
            {t('Add')}
          </button>
        }
      >
        {custom.length ? (
          custom.map(provider => (
            <CustomProviderRow
              key={provider.id}
              provider={provider}
              onEdit={() => setEditing(provider)}
            />
          ))
        ) : (
          <div className="s-empty py-4">
            {t(
              'None yet. Add Ollama, LM Studio, vLLM or a proxy, and Trivium can fetch its models.',
            )}
          </div>
        )}
      </Group>
      <Group
        title={t('Add a provider')}
        aside={
          <label className="s-search">
            <SearchIcon size={13} />
            <span className="sr-only">{t('Search providers')}</span>
            <input
              value={query}
              placeholder={t('Search providers')}
              onChange={event => setQuery(event.target.value)}
            />
          </label>
        }
        footer={
          !query && others.length > PROVIDERS_SHOWN ? (
            <button
              type="button"
              className="s-link"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll
                ? t('Show fewer')
                : t('Show all {n} providers', {n: others.length})}
            </button>
          ) : undefined
        }
      >
        {visible.length ? (
          visible.map(row)
        ) : (
          <div className="s-empty py-4">
            {t('No provider matches “{query}”.', {query})}
          </div>
        )}
      </Group>
      {login && <LoginDialog />}
      {presetId && (
        <PresetModelsDialog
          providerId={presetId}
          onClose={() => setPresetId(undefined)}
          onSaved={() => {
            reload();
            void refreshModels();
          }}
        />
      )}
      {editing !== undefined && (
        <CustomProviderDialog
          provider={editing ?? undefined}
          takenIds={providers.map(provider => provider.id)}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            loadCustom();
            reload();
            void refreshModels();
          }}
        />
      )}
    </>
  );
}

/* Connectors */

const CONNECTOR_STATES: Record<
  NonNullable<ConnectorInfo['state']>,
  {label: string; tone: string}
> = {
  connected: {label: 'Connected', tone: 'ok'},
  'needs-auth': {label: 'Needs sign-in', tone: 'warn'},
  failed: {label: "Can't connect", tone: 'error'},
  disabled: {label: 'Off', tone: ''},
};

const exposureOptions = (): DropdownOption[] =>
  EXPOSURES.map(({value, label}) => ({value, label: t(label)}));

/** The command a local server runs, or the address of a remote one. */
function serverAddress(server: ConnectorInfo): string {
  if (server.transport === 'stdio')
    return joinCommand([server.command, ...server.args]);
  try {
    const url = new URL(server.url);
    return `${url.host}${url.pathname.replace(/\/$/, '')}`;
  } catch {
    return server.url;
  }
}

function ConnectorRow({
  server,
  checking,
  signingIn,
  onToggle,
  onExposure,
  onToolExposure,
  onEdit,
  onSignIn,
  onSignOut,
}: {
  server: ConnectorInfo;
  checking: boolean;
  signingIn: boolean;
  onToggle: () => void;
  onExposure: (exposure: McpExposure) => void;
  onToolExposure: (tool: string, exposure: McpExposure) => void;
  onEdit: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const state = server.state && CONNECTOR_STATES[server.state];
  const off = server.tools.filter(tool => tool.exposure === 'hidden').length;
  const counts = server.tools.length
    ? `${t(server.tools.length === 1 ? '{n} tool' : '{n} tools', {n: server.tools.length})}${off ? ` · ${t('{n} off', {n: off})}` : ''}`
    : t('Details');
  const address = serverAddress(server);
  return (
    <div className={`s-row s-ext${server.enabled ? '' : ' off'}`}>
      <div className="s-row-text">
        <div className="s-ext-title">
          <span className="s-label">{server.name}</span>
          <span
            className={ASIDE}
            title={t(
              server.transport === 'stdio'
                ? 'Runs on this computer'
                : 'Reached over HTTP',
            )}
          >
            {t(server.transport === 'stdio' ? 'Local' : 'Remote')}
          </span>
          {server.enabled && checking && !state ? (
            <span className={ASIDE}>{t('Checking…')}</span>
          ) : (
            state &&
            server.enabled && (
              <span className={`s-tag ${state.tone}`}>{t(state.label)}</span>
            )
          )}
        </div>
        <span className="s-ext-desc">
          {server.description || (
            <span className="mono" title={address}>
              {address}
            </span>
          )}
        </span>
        <button
          type="button"
          className="s-ext-more"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {counts}
          <Chevron open={open} size={10} />
        </button>
        {open && (
          <div className="cn-details">
            <div className="cn-reach">
              <div className="cn-reach-text">
                <span className="cn-head">{t('Tools reach the agent')}</span>
                <span>
                  {t(
                    EXPOSURES.find(entry => entry.value === server.exposure)
                      ?.hint ?? '',
                  )}
                </span>
              </div>
              <Dropdown
                label={t("How {name}'s tools reach the agent", {
                  name: server.name,
                })}
                value={server.exposure}
                options={exposureOptions()}
                align="right"
                onChange={value => onExposure(value as McpExposure)}
              />
            </div>
            {server.tools.length > 0 ? (
              <div className="cn-tools border-y border-line">
                {server.tools.map(tool => (
                  <div
                    key={tool.name}
                    className={`cn-tool py-px pr-1 ${tool.exposure === 'hidden' ? 'off' : ''}`}
                  >
                    <span className="mono">{tool.name}</span>
                    <Dropdown
                      label={t('How {name} reaches the agent', {
                        name: tool.name,
                      })}
                      value={tool.exposure}
                      options={exposureOptions()}
                      align="right"
                      variant="ghost"
                      onChange={value =>
                        onToolExposure(tool.name, value as McpExposure)
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="cn-none">
                {t(
                  !server.enabled
                    ? 'Turn it on to see its tools.'
                    : server.state === 'connected'
                      ? 'This server offers no tools.'
                      : server.state
                        ? 'Its tools show once it connects.'
                        : 'Check connections to see its tools.',
                )}
              </p>
            )}
            <dl className="s-ext-details">
              <div>
                <dt>{t(server.transport === 'stdio' ? 'Runs' : 'URL')}</dt>
                <dd
                  className="mono s-path"
                  title={server.transport === 'stdio' ? address : server.url}
                >
                  {server.transport === 'stdio' ? address : server.url}
                </dd>
              </div>
              {server.resources && (
                <div>
                  <dt>{t('Resources')}</dt>
                  <dd>{t("Readable through pi's resource tools")}</dd>
                </div>
              )}
            </dl>
            {server.oauth && server.state === 'connected' && (
              <button
                type="button"
                className="s-link cn-signout"
                onClick={onSignOut}
              >
                {t('Sign out')}
              </button>
            )}
          </div>
        )}
        {server.error && (
          <pre className="s-error mono cn-error">{server.error}</pre>
        )}
      </div>
      <div className="s-row-control">
        {server.enabled && server.state === 'needs-auth' && (
          <button
            type="button"
            className="s-btn accent text-(--on-accent)"
            disabled={signingIn}
            onClick={onSignIn}
          >
            {t(signingIn ? 'Waiting for browser…' : 'Sign in')}
          </button>
        )}
        <button type="button" className={QUIET} onClick={onEdit}>
          {t('Edit')}
        </button>
        <Switch
          on={server.enabled}
          label={t('Connect to {name}', {name: server.name})}
          onChange={onToggle}
        />
      </div>
    </div>
  );
}

function Connectors({onCount}: {onCount: (count: number) => void}) {
  const [view, setView] = useState<ConnectorsView>();
  const [checking, setChecking] = useState(false);
  const [touched, setTouched] = useState(false);
  /** The server being edited: a server, or null for a new one. */
  const [editing, setEditing] = useState<ConnectorInfo | null>();
  const [signingIn, setSigningIn] = useState<string>();
  const show = useCallback(
    (next: ConnectorsView) => {
      setView(next);
      onCount(next.servers.length);
    },
    [onCount],
  );
  const check = useCallback(async () => {
    setChecking(true);
    const next = await attempt(() => trivium.checkConnectors());
    setChecking(false);
    if (next) show(next);
  }, [show]);
  useEffect(() => {
    void attempt(() => trivium.connectors()).then(next => {
      if (!next) return;
      show(next);
      // Connecting starts every local server, so it happens once a run unless asked for again.
      if (!next.checked && next.servers.some(server => server.enabled))
        void check();
    });
  }, [show, check]);

  const change = async (fn: () => Promise<ConnectorsView>) => {
    const next = await attempt(fn);
    if (!next) return undefined;
    show(next);
    setTouched(true);
    return next;
  };
  const toggle = async (server: ConnectorInfo) => {
    const next = await change(() =>
      trivium.setConnector(server.name, {enabled: !server.enabled}),
    );
    if (next && !server.enabled) void check();
  };
  const signIn = async (name: string) => {
    setSigningIn(name);
    await change(() => trivium.signInConnector(name));
    setSigningIn(undefined);
  };
  const reload = async () => {
    const reloaded = await attempt(() => trivium.reloadApp('code'));
    const count = reloaded?.length ?? 0;
    notify(
      count
        ? t(
            count === 1
              ? 'Reloaded {n} idle session'
              : 'Reloaded {n} idle sessions',
            {n: count},
          )
        : t('No idle sessions to reload'),
      'info',
    );
    setTouched(false);
  };

  const servers = view?.servers ?? [];
  const on = servers.filter(server => server.enabled);
  const connected = on.filter(server => server.state === 'connected');
  const waiting = on.filter(server => server.state === 'needs-auth').length;
  const failing = on.filter(server => server.state === 'failed').length;
  const tools = connected.reduce(
    (total, server) =>
      total + server.tools.filter(tool => tool.exposure !== 'hidden').length,
    0,
  );
  return (
    <>
      <PageHeader
        title={t('Connectors')}
        subtitle={tx(
          'MCP servers that give the agent tools. Shared with the pi CLI through {path}',
          {
            path: (
              <span className="mono">
                {view ? shortPath(view.path) : '~/.pi/agent/mcp.json'}
              </span>
            ),
          },
        )}
        actions={
          servers.length > 0 && (
            <button
              type="button"
              className={QUIET}
              disabled={checking}
              onClick={() => void check()}
            >
              {t(checking ? 'Checking…' : 'Check connections')}
            </button>
          )
        }
      />

      {view && servers.length > 0 && (
        <Stats
          items={[
            t('{on} of {total} servers on', {
              on: on.length,
              total: servers.length,
            }),
            Boolean(view.checked) && t('{n} connected', {n: connected.length}),
            Boolean(view.checked) &&
              t(tools === 1 ? '{n} tool available' : '{n} tools available', {
                n: tools,
              }),
            waiting > 0 &&
              t(waiting === 1 ? '{n} needs sign-in' : '{n} need sign-in', {
                n: waiting,
              }),
            failing > 0 && t("{n} can't connect", {n: failing}),
          ]}
        />
      )}

      {touched && (
        <div className="s-notice">
          <span>
            {t(
              'Open sessions keep the servers and tools they started with. Changes apply the next time a session loads.',
            )}
          </span>
          <button
            type="button"
            className="s-btn"
            onClick={() => void reload()}
            title={t('Running sessions keep their setup until they finish')}
          >
            {t('Reload idle sessions')}
          </button>
        </div>
      )}

      <Group
        title={t('MCP servers')}
        description={t(
          "Each server's tools are named mcp__server__tool. Expand a server to choose how its tools reach the agent.",
        )}
        aside={
          <button
            type="button"
            className="s-btn accent text-(--on-accent)"
            onClick={() => setEditing(null)}
          >
            <PlusIcon size={12} width={2.6} />
            {t('Add')}
          </button>
        }
        footer={tx(
          "A project's own servers in {file} load in its sessions once you trust the project, and replace a server here with the same name.",
          {file: <span className="mono">.pi/mcp.json</span>},
        )}
      >
        {!view && <div className="s-empty py-4">{t('Loading…')}</div>}
        {view && !servers.length && (
          <div className="s-empty py-4">
            {tx(
              'No MCP servers yet. Add one, or paste the {key} block from Claude, Cursor or VS Code.',
              {
                key: <span className="mono">mcpServers</span>,
              },
            )}
          </div>
        )}
        {servers.map(server => (
          <ConnectorRow
            key={server.name}
            server={server}
            checking={checking}
            signingIn={signingIn === server.name}
            onToggle={() => void toggle(server)}
            onExposure={exposure =>
              void change(() => trivium.setConnector(server.name, {exposure}))
            }
            onToolExposure={(tool, exposure) =>
              void change(() =>
                trivium.setToolExposure(server.name, tool, exposure),
              )
            }
            onEdit={() => setEditing(server)}
            onSignIn={() => void signIn(server.name)}
            onSignOut={() =>
              void change(() => trivium.signOutConnector(server.name))
            }
          />
        ))}
      </Group>

      {view && view.errors.length > 0 && (
        <Group
          title={t('Skipped entries')}
          description={t("pi leaves these out until they're fixed.")}
        >
          <div className="s-row py-3">
            <pre className="s-error mono cn-error">
              {view.errors.join('\n')}
            </pre>
          </div>
        </Group>
      )}

      {editing !== undefined && (
        <ConnectorDialog
          server={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSaved={(next, names) => {
            show(next);
            setTouched(true);
            if (names.length) void check();
          }}
        />
      )}
    </>
  );
}

/* API proxy */

function ProxyUrl({
  label,
  hint,
  url,
}: {
  label: string;
  hint: string;
  url: string;
}) {
  const copy = async () => {
    await attempt(() => trivium.copyText(url));
    notify(t('Copied'), 'info');
  };
  return (
    <Item label={label} hint={hint}>
      <div className="px-url">
        <input
          className="cm-input mono"
          readOnly
          value={url}
          aria-label={label}
          onFocus={event => event.target.select()}
        />
        <button
          type="button"
          className="s-icon-btn"
          aria-label={t('Copy {name}', {name: label})}
          title={t('Copy')}
          disabled={!url}
          onClick={() => void copy()}
        >
          <CopyIcon size={15} />
        </button>
      </div>
    </Item>
  );
}

/**
 * What an agent needs to read the request log: the three routes at this proxy's address. It stays in English, as
 * agents read it. It asks for a key only when the proxy requires one, and never holds one: the person adds it,
 * since a key is shown only when it is made.
 */
const agentPrompt = (base: string, requireKey: boolean) =>
  [
    'You can look up the requests you sent through the Trivium API proxy, and what came back, in its request log.',
    '',
    `Base URL: ${base}`,
    ...(requireKey
      ? [
          'Send one of the proxy API keys on every call, as "Authorization: Bearer <key>" or "x-api-key: <key>".',
        ]
      : []),
    '',
    'Each reply the proxy gives to a model request carries two headers:',
    '- x-trivium-request-id: the id of that request',
    '- x-trivium-conversation-id: the id of the conversation it belongs to',
    '',
    'Three GET routes answer with JSON. URL-encode the ids.',
    `1. GET ${base}/trivium/v1/conversations/{conversationId}/requests`,
    '   The requests in a conversation, oldest first:',
    '   {"conversation": "...", "requests": [{"id", "time", "path", "model", "status", "durationMs"}]}',
    `2. GET ${base}/trivium/v1/requests/{requestId}/request`,
    '   What was sent: {"method", "path", "headers", "body"}. Keys in it are masked.',
    `3. GET ${base}/trivium/v1/requests/{requestId}/response`,
    '   What came back: {"status", "headers", "body"}. A streamed reply is its stream as sent.',
    '',
    'Notes:',
    '- Only model requests (chat completions and messages) are recorded, and only while Record requests is on.',
    '- The log keeps the newest 200 requests, across restarts of Trivium. An id no longer kept answers 404.',
    ...(requireKey
      ? ['- 401 means the key is missing, wrong or turned off.']
      : []),
  ].join('\n');

/** The prompt that teaches an agent the request log's routes, to copy into its instructions. */
function AgentPrompt({base, requireKey}: {base: string; requireKey: boolean}) {
  const prompt = agentPrompt(base, requireKey);
  const copy = async () => {
    await attempt(() => trivium.copyText(prompt));
    notify(t('Copied'), 'info');
  };
  return (
    <Group
      title={t('Let an agent read the requests')}
      description={t(
        "Paste this into your agent's instructions, and it can look up what it sent and got back.",
      )}
      aside={
        <button type="button" className="s-btn" onClick={() => void copy()}>
          <CopyIcon size={13} />
          {t('Copy prompt')}
        </button>
      }
    >
      <pre className="m-0 max-h-80 overflow-auto py-3 font-mono text-sm/relaxed wrap-break-word whitespace-pre-wrap text-ink-2">
        {prompt}
      </pre>
    </Group>
  );
}

type ProxyView = 'setup' | 'requests';

const PROXY_VIEWS: Array<{value: ProxyView; label: string}> = [
  {value: 'setup', label: 'Setup'},
  {value: 'requests', label: 'Requests'},
];

/** What Group requests by takes, as an example in the empty box. */
const GROUP_EXAMPLE = ['metadata.trace_id', 'header:x-session-id'].join('\n');

/** Group requests by: one field per line, saved when the box is left. */
function GroupFields({
  saved,
  onSave,
}: {
  saved: string[];
  onSave: (lines: string[]) => Promise<void>;
}) {
  const text = saved.join('\n');
  const [draft, setDraft] = useState(text);
  // What was saved last, so a change from elsewhere replaces the box's text.
  const [shown, setShown] = useState(text);
  if (shown !== text) {
    setShown(text);
    setDraft(text);
  }
  return (
    <textarea
      className="cm-input cm-textarea mono w-64"
      rows={3}
      value={draft}
      spellCheck={false}
      aria-label={t('Group requests by')}
      placeholder={GROUP_EXAMPLE}
      onChange={event => setDraft(event.target.value)}
      onBlur={() => {
        if (draft.trim() !== text) {
          void onSave(draft.split('\n'));
        }
      }}
    />
  );
}

function ApiProxy({
  view,
  setView,
}: {
  view: ProxyView;
  setView: (view: ProxyView) => void;
}) {
  const status = useStore(s => s.proxy);
  const models = useStore(s => s.models);
  const now = useNow(30_000);
  const [port, setPort] = useState('');
  /** The key being edited: a key, or null for a new one. */
  const [editing, setEditing] = useState<ProxyKeyInfo | null>();
  /** What was switched on with no key to let anyone in; it turns on along with a new one. */
  const [purpose, setPurpose] = useState<ProxyKeyPurpose>();
  const [alias, setAlias] = useState('');
  const [aliasModel, setAliasModel] = useState('');
  const savedPort = status?.port;
  useEffect(() => {
    void attempt(() => trivium.proxyStatus()).then(
      next => next && setState({proxy: next}),
    );
  }, []);
  useEffect(() => {
    if (savedPort) setPort(String(savedPort));
  }, [savedPort]);
  if (!status) return null;

  const hasKey = status.keys.some(key => key.enabled);
  const apply = async (fn: () => Promise<ProxyStatus>) => {
    const next = await attempt(fn);
    if (next) setState({proxy: next});
    return next;
  };
  const saveOptions = async (patch: Partial<ProxyOptions>) => {
    const next = await apply(() => trivium.saveProxyOptions(patch));
    // A port that didn't take goes back to the one in use.
    if (!next && patch.port !== undefined)
      setPort(String(getState().proxy?.port ?? status.port));
  };
  /** Asks for the key that what was switched on needs. Keys that are only off can be turned on instead. */
  const askForKey = async (then: ProxyKeyPurpose) => {
    if (status.keys.length) {
      const add = await askConfirm({
        title: t('Every API key is off'),
        message: t(
          'Apps need a key that is on to connect. Turn on one of the keys below and try again, or add a new one now.',
        ),
        confirmLabel: t('Add a key'),
      });
      if (!add) return;
    }
    setPurpose(then);
    setEditing(null);
  };
  const toggle = (on: boolean) => {
    if (on && status.requireKey && !hasKey) return void askForKey('start');
    void apply(() => trivium.setProxyEnabled(on));
  };
  const toggleRequireKey = (on: boolean) => {
    if (on && !hasKey) return void askForKey('require');
    void saveOptions({requireKey: on});
  };
  const commitPort = () => {
    const value = Number(port);
    if (value !== status.port) void saveOptions({port: value});
  };
  const addAlias = async () => {
    const next = await apply(() =>
      trivium.saveProxyAliases([
        ...status.aliases,
        {alias: alias.trim(), model: aliasModel},
      ]),
    );
    if (!next) return;
    setAlias('');
    setAliasModel('');
  };

  const host = status.lan ? status.addresses[0] : '127.0.0.1';
  const base = host ? `http://${host}:${status.port}` : '';
  const modelOptions: DropdownOption[] = models.map(model => ({
    value: model.key,
    label: model.name,
    group: model.provider,
  }));
  const modelName = (key: string) =>
    models.find(model => model.key === key)?.name;
  const state = status.running
    ? t(
        status.lan
          ? 'Running on port {port}, open to your network'
          : 'Running on port {port}, on this computer only',
        {port: status.port},
      )
    : status.enabled
      ? t("Couldn't start")
      : t('Off');
  const head = (
    <>
      <PageHeader
        title={t('API proxy')}
        subtitle={t(
          'Lets other apps use the models you set up in Trivium, through an OpenAI- or Anthropic-style API on this computer.',
        )}
        actions={
          <Segmented
            label={t('API proxy')}
            value={view}
            options={PROXY_VIEWS}
            onChange={setView}
          />
        }
      />

      {status.error && <pre className="s-error mono">{status.error}</pre>}
    </>
  );
  if (view === 'requests') {
    return (
      <>
        {head}
        <ProxyRequests recording={status.record} />
      </>
    );
  }
  return (
    <>
      {head}

      <Group title={t('Server')}>
        <Item label={t('Run the proxy')} hint={state}>
          <Switch
            on={status.enabled}
            label={t('Run the proxy')}
            onChange={toggle}
          />
        </Item>
        <Item label={t('Port')} hint={t('From 1024 to 65535')}>
          <input
            className="cm-input mono px-port"
            inputMode="numeric"
            aria-label={t('Port')}
            value={port}
            onChange={event =>
              setPort(event.target.value.replace(/\D/g, '').slice(0, 5))
            }
            onBlur={commitPort}
            onKeyDown={event =>
              event.key === 'Enter' && event.currentTarget.blur()
            }
          />
        </Item>
        <Item
          label={t('OpenAI format')}
          hint={<span className="mono">/v1/chat/completions</span>}
        >
          <Switch
            on={status.openai}
            label={t('OpenAI format')}
            onChange={on => void saveOptions({openai: on})}
          />
        </Item>
        <Item
          label={t('Anthropic format')}
          hint={<span className="mono">/v1/messages</span>}
        >
          <Switch
            on={status.anthropic}
            label={t('Anthropic format')}
            onChange={on => void saveOptions({anthropic: on})}
          />
        </Item>
      </Group>

      <Group
        title={t('Connect')}
        description={t(
          status.requireKey
            ? 'Give an app the base URL for the format it speaks, one of the keys below, and a model name.'
            : 'Give an app the base URL for the format it speaks and a model name. If it insists on a key, any text will do.',
        )}
        footer={
          status.lan &&
          (status.addresses.length
            ? status.addresses.length > 1 &&
              t('This computer has other addresses too: {list}', {
                list: status.addresses.slice(1).join(', '),
              })
            : t(
                'This computer has no address on a network right now. Check its connection.',
              ))
        }
      >
        {status.openai && (
          <ProxyUrl
            label={t('OpenAI base URL')}
            hint={t('For apps that ask for an OpenAI-compatible endpoint')}
            url={base && `${base}/v1`}
          />
        )}
        {status.anthropic && (
          <ProxyUrl
            label={t('Anthropic base URL')}
            hint={t(
              'For apps that ask for an Anthropic endpoint, such as Claude Code',
            )}
            url={base}
          />
        )}
      </Group>

      <Group
        title={t('Access')}
        description={t(
          status.requireKey
            ? "Each provider's login and key stay in Trivium. Apps connect with a key you create below."
            : "Each provider's login and key stay in Trivium. Apps connect without a key unless you require one.",
        )}
        footer={
          status.lan &&
          !status.requireKey &&
          t(
            'Any device on your network can use your models, at your cost. Require an API key to choose which apps can.',
          )
        }
      >
        <Item
          label={t('Allow other devices on your network')}
          hint={t(
            'Listens on every network this computer is on, over plain HTTP. Use it on networks you trust; your firewall may still block it.',
          )}
        >
          <Switch
            on={status.lan}
            label={t('Allow other devices on your network')}
            onChange={on => void saveOptions({lan: on})}
          />
        </Item>
        <Item
          label={t('Require an API key')}
          hint={t(
            status.requireKey
              ? 'Only apps with one of the keys below can connect.'
              : "Off: requests need no key if they arrive with localhost or this computer's IP address as their Host, which a reverse proxy may rewrite it to. Those with another Host, or from other sites' web pages, are refused without one.",
          )}
        >
          <Switch
            on={status.requireKey}
            label={t('Require an API key')}
            onChange={toggleRequireKey}
          />
        </Item>
      </Group>

      <Group
        title={`${t('API keys')}${status.keys.length ? ` · ${status.keys.length}` : ''}`}
        description={t(
          status.requireKey
            ? "A key is shown in full only when it is made. Turn one off or remove it, and its app can't connect."
            : 'No key is required right now. These let in requests that arrive with another Host, and decide who can connect once you require one.',
        )}
        aside={
          <button
            type="button"
            className="s-btn accent text-(--on-accent)"
            onClick={() => setEditing(null)}
          >
            <PlusIcon size={12} width={2.6} />
            {t('Add')}
          </button>
        }
        footer={
          status.requireKey &&
          status.keys.length > 0 &&
          !hasKey &&
          t(
            'Every key is off, so no app can connect. Turn one on or add another.',
          )
        }
      >
        {!status.keys.length && (
          <div className="s-empty py-4">
            {t(
              status.requireKey
                ? 'No keys yet. Apps need one to connect.'
                : 'No keys yet. Apps can connect without one.',
            )}
          </div>
        )}
        {status.keys.map(key => (
          <div
            key={key.id}
            className={`s-row s-ext${key.enabled ? '' : ' off'}`}
          >
            <div className="s-row-text">
              <div className="s-ext-title">
                <span className="s-label">{key.name}</span>
                <span className="mono text-sm text-ink-3">{key.hint}</span>
              </div>
              <span className="s-ext-desc">
                {key.lastUsedAt
                  ? t('Last used {when}', {
                      when: relativeTime(key.lastUsedAt, now),
                    })
                  : t('Not used yet')}
                {' · '}
                {t('Added {when}', {
                  when: new Date(key.createdAt).toLocaleDateString(
                    getLocale(),
                    {year: 'numeric', month: 'short', day: 'numeric'},
                  ),
                })}
              </span>
            </div>
            <div className="s-row-control">
              <button
                type="button"
                className={QUIET}
                onClick={() => setEditing(key)}
              >
                {t('Edit')}
              </button>
              <Switch
                on={key.enabled}
                label={t('Let {name} connect', {name: key.name})}
                onChange={on =>
                  void apply(() => trivium.setProxyKeyEnabled(key.id, on))
                }
              />
            </div>
          </div>
        ))}
      </Group>

      <Group
        title={t('Model names')}
        description={tx(
          'Apps ask for a model as {form}, the way {path} lists them. Give a model another name for an app that asks for one of its own.',
          {
            form: <span className="mono">provider/id</span>,
            path: <span className="mono">/v1/models</span>,
          },
        )}
        footer={t(
          status.models === 1
            ? "{n} model on offer: the one in Trivium's model picker."
            : "{n} models on offer: the ones in Trivium's model picker.",
          {n: status.models},
        )}
      >
        {status.aliases.map(entry => (
          <div key={entry.alias} className="s-row py-3">
            <div className="s-row-text">
              <span className="s-label mono">{entry.alias}</span>
              <span className="s-hint">
                {modelName(entry.model) ? (
                  <>
                    {modelName(entry.model)}
                    <span className="mono s-path">{entry.model}</span>
                  </>
                ) : (
                  t('{model} (unavailable)', {model: entry.model})
                )}
              </span>
            </div>
            <div className="s-row-control">
              <button
                type="button"
                className={QUIET}
                onClick={() =>
                  void apply(() =>
                    trivium.saveProxyAliases(
                      status.aliases.filter(
                        other => other.alias !== entry.alias,
                      ),
                    ),
                  )
                }
              >
                {t('Remove')}
              </button>
            </div>
          </div>
        ))}
        <div className="s-row px-alias py-3">
          <input
            className="cm-input mono"
            value={alias}
            spellCheck={false}
            aria-label={t('Name an app asks for')}
            placeholder={t('Name an app asks for, such as gpt-4o')}
            onChange={event => setAlias(event.target.value)}
          />
          <Dropdown
            label={t('The model it stands for')}
            value={aliasModel}
            options={modelOptions}
            placeholder={t('Choose a model')}
            onChange={setAliasModel}
          />
          <button
            type="button"
            className="s-btn"
            disabled={!alias.trim() || !aliasModel}
            onClick={() => void addAlias()}
          >
            {t('Add')}
          </button>
        </div>
      </Group>

      <Group title={t('Requests')}>
        <Item
          label={t('Record requests')}
          hint={t(
            'Turns on with the proxy. Keeps the last 200 model requests on this computer, with their prompts and replies, until you clear them. Keys are masked.',
          )}
        >
          <Switch
            on={status.record}
            label={t('Record requests')}
            onChange={on => void saveOptions({record: on})}
          />
        </Item>
        <Item
          label={t('Group requests by')}
          hint={t(
            'One per line, tried in order: a body path such as metadata.trace_id, or header: and a header name. Requests that carry none are grouped by their history.',
          )}
        >
          <GroupFields
            saved={status.groupBy}
            onSave={lines => saveOptions({groupBy: lines})}
          />
        </Item>
      </Group>

      <AgentPrompt
        base={base || `http://127.0.0.1:${status.port}`}
        requireKey={status.requireKey}
      />

      {editing !== undefined && (
        <ProxyKeyDialog
          item={editing ?? undefined}
          required={status.requireKey}
          purpose={purpose}
          onClose={() => {
            setEditing(undefined);
            setPurpose(undefined);
          }}
          onChanged={next => setState({proxy: next})}
        />
      )}
    </>
  );
}

/* Apps */

const APP_SUMMARY: Record<AppId, string> = {
  code: 'Builds and fixes software, with a shell and a Changes panel to review every edit.',
};

const SOURCE_HINT: Record<ExtensionSource, string> = {
  App: "In Code's folder",
  Added: 'Added to Code from elsewhere',
  Trivium:
    "Comes with Trivium. Remove it if Code shouldn't have it; Add can bring it back.",
  Global: 'From ~/.pi/agent, loaded by pi everywhere',
  Project: "From the project's .pi folder",
  Package: 'From a pi package',
  'Built-in': 'Built into pi',
  Dev: 'Development only',
};

/** What an extension registers, by kind, as pi names them: "tool x", "/x" and "on x". */
const REGISTER_KINDS = [
  {
    label: 'Tools',
    one: '{n} tool',
    many: '{n} tools',
    match: (item: string) => item.startsWith('tool '),
  },
  {
    label: 'Commands',
    one: '{n} command',
    many: '{n} commands',
    match: (item: string) => item.startsWith('/'),
  },
  {
    label: 'Hooks',
    one: '{n} hook',
    many: '{n} hooks',
    match: (item: string) => item.startsWith('on '),
  },
];

function ExtensionRow({
  extension,
  summary,
  onToggle,
  onRemove,
}: {
  extension: ExtensionInfo;
  /** One line on what it does: Trivium's own words for packages it recommends, else the package's description. */
  summary?: string;
  onToggle: () => void;
  onRemove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const failed = Boolean(extension.error && extension.on);
  const kinds = REGISTER_KINDS.map(kind => ({
    ...kind,
    items: extension.registers.filter(kind.match),
  })).filter(kind => kind.items.length);
  const counts = kinds
    .map(kind =>
      t(kind.items.length === 1 ? kind.one : kind.many, {n: kind.items.length}),
    )
    .join(' · ');
  return (
    <div className={`s-row s-ext${extension.on ? '' : ' off'}`}>
      <div className="s-row-text">
        <div className="s-ext-title">
          <span className="s-label">{extension.name}</span>
          <span
            className={ASIDE}
            title={t(
              extension.source === 'Trivium' && !extension.builtIn
                ? "Comes with Trivium. Turn it off if Code shouldn't have it."
                : SOURCE_HINT[extension.source],
            )}
          >
            {t(extension.source === 'App' ? 'Mode' : extension.source)}
          </span>
          {failed && <span className="s-tag error">{t('Failed to load')}</span>}
        </div>
        {summary && <span className="s-ext-desc">{summary}</span>}
        <button
          type="button"
          className="s-ext-more"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {counts || t('Details')}
          <Chevron open={open} size={10} />
        </button>
        {open && (
          <dl className="s-ext-details">
            {kinds.map(kind => (
              <div key={kind.label}>
                <dt>{t(kind.label)}</dt>
                <dd className="s-chips">
                  {kind.items.map(item => (
                    <span key={item} className="s-chip mono">
                      {item.replace(/^(tool|on) /, '')}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
            <div>
              <dt>{t('From')}</dt>
              <dd className="mono s-path" title={extension.path}>
                {extension.display}
              </dd>
            </div>
          </dl>
        )}
        {failed && (
          <pre className="s-error mono" title={extension.error}>
            {/* pi appends the require stack; the first line says what went wrong. */}
            {extension.error?.split('\n')[0]}
          </pre>
        )}
      </div>
      <div className="s-row-control">
        {onRemove && (
          <button
            type="button"
            className={QUIET}
            title={t('Remove {name} from Code', {
              name: extension.builtIn ?? '',
            })}
            onClick={onRemove}
          >
            {t('Remove')}
          </button>
        )}
        <Switch
          on={extension.on}
          label={t('Load {name}', {name: extension.name})}
          onChange={onToggle}
        />
      </div>
    </div>
  );
}

const SKILL_SOURCE_HINT: Record<SkillSource, string> = {
  App: "In Code's folder. Only Code loads it.",
  Trivium:
    'Comes with Trivium in one of its packages. Updating Trivium replaces it.',
  Global:
    'From ~/.pi/agent/skills or ~/.agents/skills, loaded by Code and the pi CLI',
  Project: "From the project's .pi or .agents folder",
  Package: 'From a pi package. Updating the package replaces it.',
};

/** Skills an update would overwrite; a mode edits its own copy instead. */
const readOnly = (skill: SkillInfo) =>
  skill.source === 'Package' || skill.source === 'Trivium';

function SkillRow({
  skill,
  mode,
  onToggle,
  onEdit,
  onCustomize,
  onReveal,
}: {
  skill: SkillInfo;
  /** The mode's name, as shown. */
  mode: string;
  onToggle: () => void;
  onEdit?: () => void;
  /** For a skill this mode can't edit in place: copies it into the mode's folder to edit there. */
  onCustomize?: () => void;
  onReveal: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`s-row s-ext${skill.on ? '' : ' off'}`}>
      <div className="s-row-text">
        <div className="s-ext-title">
          <span className="s-label mono">{skill.name}</span>
          <span className={ASIDE} title={t(SKILL_SOURCE_HINT[skill.source])}>
            {t(skill.source === 'App' ? 'Mode' : skill.source)}
          </span>
          {skill.manual && (
            <span
              className={ASIDE}
              title={t(
                "The agent isn't told about it; it runs only when you type /skill:{name}.",
                {name: skill.name},
              )}
            >
              {t('Manual')}
            </span>
          )}
          {skill.warnings.length > 0 && (
            <span className="s-tag warn" title={skill.warnings.join('\n')}>
              {t(skill.warnings.length === 1 ? '{n} warning' : '{n} warnings', {
                n: skill.warnings.length,
              })}
            </span>
          )}
        </div>
        <span className="s-ext-desc">{skill.description}</span>
        <button
          type="button"
          className="s-ext-more"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t('Details')}
          <Chevron open={open} size={10} />
        </button>
        {open && (
          <dl className="s-ext-details">
            <div>
              <dt>{t('Command')}</dt>
              <dd className="mono">/skill:{skill.name}</dd>
            </div>
            <div>
              <dt>{t('From')}</dt>
              <dd className="s-skill-from">
                <span className="mono s-path" title={skill.path}>
                  {skill.display}
                </span>
                <button type="button" className={QUIET} onClick={onReveal}>
                  <FolderIcon size={13} />
                  {t('Show in folder')}
                </button>
              </dd>
            </div>
            {skill.replaces && (
              <div>
                <dt>{t('Replaces')}</dt>
                <dd className="mono s-path" title={skill.replaces}>
                  {skill.replaces}
                </dd>
              </div>
            )}
            {skill.warnings.map(warning => (
              <div key={warning}>
                <dt>{t('Warning')}</dt>
                <dd>{warning}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="s-row-control">
        {onEdit && (
          <button type="button" className={QUIET} onClick={onEdit}>
            {t('Edit')}
          </button>
        )}
        {onCustomize && (
          <button
            type="button"
            className={QUIET}
            title={t(
              "Copies it into {mode}'s skills folder to edit. Your copy replaces this one in {mode} only, and updates leave it alone.",
              {mode},
            )}
            onClick={onCustomize}
          >
            {t('Customize')}
          </button>
        )}
        <Switch
          on={skill.on}
          label={t('Load {name}', {name: skill.name})}
          onChange={onToggle}
        />
      </div>
    </div>
  );
}

/** Code's permission mode. Trivium's own gate reads it on every tool call, so running sessions follow it too. */
function PermissionsGroup({
  permissions,
  onChange,
}: {
  permissions: PermissionSettings;
  onChange: (level: PermissionModeId) => void;
}) {
  const mode = PERMISSION_MODES.find(entry => entry.id === permissions.level);
  const options: DropdownOption[] = PERMISSION_MODES.map(entry => ({
    value: entry.id,
    label: t(entry.label),
  }));
  return (
    <Group
      title={t('Permissions')}
      description={t(
        'What Code asks you about before it runs. .env files are always blocked.',
      )}
    >
      <Item label={t('Mode')} hint={mode && t(mode.hint)}>
        <Dropdown
          label={t('Permission mode')}
          value={permissions.level}
          options={options}
          align="right"
          onChange={value => isPermissionMode(value) && onChange(value)}
        />
      </Item>
    </Group>
  );
}

/** What Code loads, as the main process describes it, and how to change it. Each of Code's pages keeps its own. */
function useCodeSetup() {
  const settings = useStore(s => s.settings);
  const [details, setDetails] = useState<AppDetails>();
  const [touched, setTouched] = useState(false);
  const load = useCallback(() => {
    void attempt(() => trivium.appDetails('code')).then(setDetails);
  }, []);
  useEffect(load, [load]);
  const code = settings?.apps.code;
  const saveCode = async (patch: Partial<AppSettings>) => {
    if (!settings || !code) {
      return;
    }
    await updateSettings({
      apps: {...settings.apps, code: {...code, ...patch}},
    });
    setTouched(true);
  };
  const reload = async () => {
    await attempt(() => trivium.reloadApp('code'));
    setTouched(false);
    load();
  };
  return {
    settings,
    code,
    details,
    setDetails,
    touched,
    setTouched,
    saveCode,
    reload,
  };
}

type CodeSetup = ReturnType<typeof useCodeSetup>;

/** After a change: which open sessions still run the previous setup, and a way to reload the idle ones. */
function SetupNotice({setup}: {setup: CodeSetup}) {
  const {details, touched, reload} = setup;
  if (!touched) {
    return null;
  }
  const mode = t(THEMES.code.name);
  return (
    <div className="s-notice">
      <span>
        {details?.loaded
          ? t(
              details.loaded === 1
                ? '{n} open {mode} session still uses the previous setup.'
                : '{n} open {mode} sessions still use the previous setup.',
              {n: details.loaded, mode},
            )
          : t('Changes apply the next time a {mode} session loads.', {mode})}
      </span>
      {Boolean(details?.loaded) && (
        <button
          type="button"
          className="s-btn"
          onClick={() => void reload()}
          title={t('Running sessions keep their setup until they finish')}
        >
          {t('Reload idle sessions')}
        </button>
      )}
    </div>
  );
}

const running = (details: AppDetails) =>
  details.running
    ? t('{n} running', {n: details.running})
    : t('Nothing running');

function AgentPage() {
  const setup = useCodeSetup();
  const {settings, code, details, setDetails, saveCode} = setup;
  const [info, setInfo] = useState<AppInfo>();
  useEffect(() => {
    void attempt(() => trivium.appInfo()).then(setInfo);
  }, []);
  if (!settings || !code) {
    return null;
  }
  const workMode = code.workMode ?? 'default';
  const workModeHint = WORK_MODES.find(entry => entry.id === workMode)?.hint;
  const setPermissionLevel = async (level: PermissionModeId) => {
    const next = await attempt(() => trivium.setPermissionLevel('code', level));
    if (!next) {
      return;
    }
    setDetails(next);
    showPermissionMode(level);
  };
  const setPiDefault = async (key: string | undefined, level: string) => {
    if (!key) {
      return;
    }
    await attempt(() => trivium.setDefaultModel(key, level));
    setInfo(await attempt(() => trivium.appInfo()));
  };
  return (
    <>
      <PageHeader title={t('Agent')} subtitle={t(APP_SUMMARY.code)} />

      {details && (
        <Stats
          items={[
            t('{n} tools', {n: details.tools.length}),
            t('{n} prompts', {n: details.prompts}),
            running(details),
          ]}
        />
      )}

      <SetupNotice setup={setup} />

      <Group title={t('Model')}>
        <Item
          label={t('New {mode} sessions', {mode: t(THEMES.code.name)})}
          hint={t('Open sessions keep the model they use')}
        >
          <ModelSelect
            value={code.model}
            level={code.thinkingLevel}
            emptyLabel={t("pi's default")}
            withAgents
            onChange={(key, level) =>
              void saveCode({
                model: key,
                thinkingLevel: key ? level : undefined,
              })
            }
          />
        </Item>
        <Item
          label={t("pi's default")}
          hint={t('Used when Code has no model of its own, and by the pi CLI')}
        >
          <ModelSelect
            value={info?.defaultModel}
            level={info?.defaultThinkingLevel}
            emptyLabel={t('Not set')}
            onChange={(key, level) => void setPiDefault(key, level)}
          />
        </Item>
        <Item
          label={t('Helper model')}
          hint={t('Names sessions, rewrites prompts and suggests next steps')}
        >
          <ModelSelect
            value={settings.helperModel}
            level={settings.helperThinkingLevel}
            emptyLabel={t("The session's model")}
            onChange={(key, level) =>
              void updateSettings({
                helperModel: key,
                helperThinkingLevel: key ? level : undefined,
              })
            }
          />
        </Item>
      </Group>

      <Group
        title={t('Work mode')}
        description={t(
          'How new Code sessions start. Each session can change it in the message box.',
        )}
      >
        <Item
          label={t('New sessions start in')}
          hint={workModeHint && t(workModeHint)}
        >
          <Dropdown
            label={t('Work mode')}
            align="right"
            value={workMode}
            options={WORK_MODES.map(entry => ({
              value: entry.id,
              label: t(entry.label),
            }))}
            onChange={mode =>
              isWorkMode(mode) &&
              void updateSettings({
                apps: {...settings.apps, code: {...code, workMode: mode}},
              })
            }
          />
        </Item>
      </Group>

      {details?.permissions && (
        <PermissionsGroup
          permissions={details.permissions}
          onChange={level => void setPermissionLevel(level)}
        />
      )}

      <CredentialsGroup Frame={Group} />

      <AgentsGroup Frame={Group} />

      {details && (
        <Group
          title={t('Tools')}
          description={t(
            'What the agent can call in Code. Extensions can add more.',
          )}
        >
          <div className="s-row py-3">
            <div className="s-chips big">
              {details.tools.map(tool => (
                <span key={tool} className="s-chip mono">
                  {tool}
                </span>
              ))}
            </div>
          </div>
        </Group>
      )}

      {details?.systemPrompt && (
        <Group
          title={t('Instructions')}
          description={t("Added to pi's system prompt for every Code session.")}
        >
          <pre className="s-prompt py-4">{details.systemPrompt}</pre>
        </Group>
      )}
    </>
  );
}

function ExtensionsPage() {
  const setup = useCodeSetup();
  const {code, details, setDetails, setTouched, saveCode} = setup;
  const [adding, setAdding] = useState(false);
  if (!code) {
    return null;
  }
  const toggle = async (extension: ExtensionInfo) => {
    const disabled = extension.on
      ? [...code.disabled, extension.path]
      : code.disabled.filter(path => path !== extension.path);
    setDetails(
      current =>
        current && {
          ...current,
          extensions: current.extensions.map(e =>
            e.path === extension.path ? {...e, on: !e.on} : e,
          ),
        },
    );
    await saveCode({disabled});
  };
  /** Removes a package Trivium ships from Code, or brings it back; its extensions' on/off state is kept. */
  const setRemoved = async (name: string, remove: boolean) => {
    const removed = code.removed.filter(entry => entry !== name);
    await saveCode({removed: remove ? [...removed, name] : removed});
    const next = await attempt(() => trivium.appDetails('code'));
    if (next) {
      setDetails(next);
    }
    return next;
  };
  const added = async (next: AppDetails) => {
    setDetails(next);
    setTouched(true);
    showSettings(await trivium.getSettings());
  };
  const extensions = details?.extensions ?? [];
  return (
    <>
      <PageHeader
        title={t('Extensions')}
        subtitle={t(
          "pi's own extensions load first, then Code's folder. Turn off anything Code should skip.",
        )}
        actions={
          details && (
            <>
              <button
                type="button"
                className={QUIET}
                onClick={() => openFolder(details.extensionDir)}
              >
                <FolderIcon size={14} />
                {t('Open folder')}
              </button>
              <button
                type="button"
                className="s-btn accent text-(--on-accent)"
                onClick={() => setAdding(true)}
              >
                <PlusIcon size={12} width={2.6} />
                {t('Add')}
              </button>
            </>
          )
        }
      />

      {details && (
        <Stats
          items={[
            t('{on} of {total} extensions on', {
              on: extensions.filter(e => e.on).length,
              total: extensions.length,
            }),
            running(details),
          ]}
        />
      )}

      <SetupNotice setup={setup} />

      <Group
        footer={
          details &&
          tx(
            "Project extensions come from {path}, Code's most recent project. Changes apply when a session loads.",
            {
              path: (
                <span className="mono">{shortPath(details.projectDir)}</span>
              ),
            },
          )
        }
      >
        {!details && <div className="s-empty py-4">{t('Loading…')}</div>}
        {details && !extensions.length && (
          <div className="s-empty py-4">
            {tx(
              "No extensions yet. Install a pi package, or put {ext} files in Code's folder.",
              {ext: <span className="mono">.ts</span>},
            )}
          </div>
        )}
        {extensions.map(extension => (
          <ExtensionRow
            key={extension.path}
            extension={extension}
            summary={(() => {
              const adds = RECOMMENDED.code.find(
                item =>
                  item.name ===
                  (extension.builtIn ?? packageName(extension.display)),
              )?.adds;
              return adds ? t(adds) : extension.description;
            })()}
            onToggle={() => void toggle(extension)}
            onRemove={
              extension.builtIn
                ? () => void setRemoved(extension.builtIn!, true)
                : undefined
            }
          />
        ))}
      </Group>
      {adding && (
        <AddExtensionDialog
          app="code"
          packages={details?.packages ?? []}
          removed={code.removed}
          onRestore={name => setRemoved(name, false)}
          onClose={() => setAdding(false)}
          onAdded={next => void added(next)}
        />
      )}
    </>
  );
}

/**
 * The paths of files dropped on an element, handed to onDrop, and whether files are being dragged over it now.
 * Dropping is the mouse's shortcut for a button beside it, so the element keeps its own role.
 */
function useFileDrop(
  zone: RefObject<HTMLElement | null>,
  enabled: boolean,
  onDrop: (paths: string[]) => void,
): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onDrop);
  useEffect(() => {
    latest.current = onDrop;
  });
  useEffect(() => {
    const element = zone.current;
    if (!element || !enabled) {
      return;
    }
    const dragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setOver(true);
    };
    const dragLeave = (event: DragEvent) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && element.contains(next))) {
        setOver(false);
      }
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      latest.current(
        [...(event.dataTransfer?.files ?? [])]
          .map(file => trivium.pathForFile(file))
          .filter(Boolean),
      );
    };
    element.addEventListener('dragover', dragOver);
    element.addEventListener('dragleave', dragLeave);
    element.addEventListener('drop', drop);
    return () => {
      element.removeEventListener('dragover', dragOver);
      element.removeEventListener('dragleave', dragLeave);
      element.removeEventListener('drop', drop);
    };
  }, [zone, enabled]);
  return over;
}

function SkillsPage() {
  const setup = useCodeSetup();
  const {code, details, setDetails, setTouched, saveCode} = setup;
  const [editing, setEditing] = useState<SkillInfo | 'new'>();
  const zone = useRef<HTMLDivElement>(null);
  const mode = t(THEMES.code.name);
  const toggleSkill = async (skill: SkillInfo) => {
    if (!code) {
      return;
    }
    const disabledSkills = skill.on
      ? [...code.disabledSkills, skill.path]
      : code.disabledSkills.filter(path => path !== skill.path);
    setDetails(
      current =>
        current && {
          ...current,
          skills: current.skills.map(s =>
            s.path === skill.path ? {...s, on: !s.on} : s,
          ),
        },
    );
    await saveCode({disabledSkills});
  };
  const skillSaved = async (next: AppDetails) => {
    setDetails(next);
    setTouched(true);
    // Deleting a skill that was off also drops it from the settings.
    showSettings(await trivium.getSettings());
  };
  /** Adds a skill from a folder, .md file or archive, asking before it replaces one of the same name. */
  const uploadSkill = async (path: string) => {
    const found = await attempt(() => trivium.inspectSkill('code', path));
    if (!found) {
      return;
    }
    if (found.exists) {
      const ok = await askConfirm({
        title: t('Replace {name}?', {name: found.name}),
        message: t(
          '{mode} already has a skill named {name}. The one there now goes to the Trash.',
          {mode, name: found.name},
        ),
        confirmLabel: t('Replace'),
      });
      if (!ok) {
        return;
      }
    }
    const next = await attempt(() =>
      trivium.importSkill('code', path, found.exists),
    );
    if (!next) {
      return;
    }
    await skillSaved(next);
    notify(t('Added {name}', {name: found.name}), 'info');
  };
  const dropping = useFileDrop(zone, Boolean(details), paths => {
    void (async () => {
      for (const path of paths) {
        await uploadSkill(path);
      }
    })();
  });
  const pickSkill = async () => {
    const path = await attempt(() => trivium.pickSkill());
    if (path) {
      await uploadSkill(path);
    }
  };
  const customizeSkill = async (skill: SkillInfo) => {
    const next = await attempt(() =>
      trivium.customizeSkill('code', skill.path),
    );
    if (!next) {
      return;
    }
    await skillSaved(next);
    const copy = next.skills.find(
      s => s.source === 'App' && s.name === skill.name,
    );
    if (copy) {
      setEditing(copy);
    }
  };
  if (!code) {
    return null;
  }
  const skills = details?.skills ?? [];
  return (
    <>
      <PageHeader
        title={t('Skills')}
        subtitle={t(
          "Instructions the agent follows when a task calls for them. Code's own skills replace pi's skills of the same name.",
        )}
        actions={
          details && (
            <>
              <button
                type="button"
                className={QUIET}
                title={t(
                  'Skills only {mode} loads. The others stay where they come from.',
                  {mode},
                )}
                onClick={() => openFolder(details.skillDir)}
              >
                <FolderIcon size={14} />
                {t('{mode} skills folder', {mode})}
              </button>
              <button
                type="button"
                className={QUIET}
                title={t(
                  "A skill's .md file, or a .zip or .skill archive of its folder. Drop a folder here to add it as it is.",
                )}
                onClick={() => void pickSkill()}
              >
                <UploadIcon size={14} />
                {t('Upload')}
              </button>
              <button
                type="button"
                className="s-btn accent text-(--on-accent)"
                onClick={() => setEditing('new')}
              >
                <PlusIcon size={12} width={2.6} />
                {t('New skill')}
              </button>
            </>
          )
        }
      />

      {details && (
        <Stats
          items={[
            t('{on} of {total} skills on', {
              on: skills.filter(s => s.on).length,
              total: skills.length,
            }),
            running(details),
          ]}
        />
      )}

      <SetupNotice setup={setup} />

      <div
        ref={zone}
        className={
          dropping
            ? 'rounded-lg outline-2 outline-offset-8 outline-accent'
            : undefined
        }
      >
        <Group
          footer={
            details &&
            tx(
              "Drop a skill's folder, .md file or .zip here to add it. Turning a skill off here leaves it on in the pi CLI. Project skills come from {path}.",
              {
                path: (
                  <span className="mono">{shortPath(details.projectDir)}</span>
                ),
              },
            )
          }
        >
          {!details && <div className="s-empty py-4">{t('Loading…')}</div>}
          {details && !skills.length && (
            <div className="s-empty py-4">
              {tx(
                'No skills yet. Create one, upload one, or drop a folder with a {file} here.',
                {file: <span className="mono">SKILL.md</span>},
              )}
            </div>
          )}
          {skills.length > 0 &&
            !skills.some(skill => skill.source === 'App') && (
              <div className="s-empty s-skill-none py-3">
                {t(
                  "{mode} has no skills of its own yet, so its skills folder is empty. The skills below come from pi and Trivium's packages: Show in folder under Details opens each one's file, and Customize copies one here to edit.",
                  {mode},
                )}
              </div>
            )}
          {skills.map(skill => (
            <SkillRow
              key={skill.path}
              skill={skill}
              onToggle={() => void toggleSkill(skill)}
              onReveal={() =>
                void attempt(() => trivium.revealSkill('code', skill.path))
              }
              mode={mode}
              onEdit={readOnly(skill) ? undefined : () => setEditing(skill)}
              onCustomize={
                readOnly(skill) ? () => void customizeSkill(skill) : undefined
              }
            />
          ))}
        </Group>
      </div>
      {editing && (
        <SkillDialog
          app="code"
          skill={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={next => void skillSaved(next)}
        />
      )}
    </>
  );
}

/* Shortcuts */

/** Each entry is a list of alternatives; each alternative is the keys pressed together. */
type Shortcut = [label: string, keys: string[][], hint?: string];

type ShortcutGroup = [
  title: string,
  description: string | undefined,
  rows: Shortcut[],
];

/** The page's two columns, each read from the top. */
const SHORTCUTS: Record<'left' | 'right', ShortcutGroup[]> = {
  left: [
    [
      'Anywhere',
      undefined,
      [
        ['New session', [['⌘', 'N']]],
        ['Search sessions', [['⌘', 'K']]],
        ['Find in the conversation or open file', [['⌘', 'F']]],
        [
          'Rename the session',
          [['F2']],
          'Or the one the keyboard is on in the sidebar',
        ],
        ['Fold or unfold the sidebar', [['⌘', '\\']]],
        [
          'Open or close split view',
          [['⌘', '⇧', '\\']],
          'Or drag a session from the sidebar into the window',
        ],
        ['Open or close Settings', [['⌘', ',']]],
      ],
    ],
    [
      'Side panel',
      undefined,
      [
        [
          'New tab, or jump to its search',
          [
            ['⌘', 'T'],
            ['⌘', 'P'],
          ],
        ],
        ['Reopen the last closed tab', [['⌘', '⇧', 'T']]],
        ['Go to the terminal, or back to the message box', [['⌃', '`']]],
      ],
    ],
    [
      'Dialogs and lists',
      undefined,
      [
        ['Start the new session', [['⌘', '↵']]],
        ['Pick a project in New session', [['⌘', '1'], ['–'], ['⌘', '6']]],
        ['Move through search results and dropdowns', [['↑'], ['↓']]],
        ['Jump to the first or last dropdown option', [['home'], ['end']]],
        ['Close', [['esc']]],
      ],
    ],
  ],
  right: [
    [
      'Message box',
      undefined,
      [
        [
          'Send',
          [['↵']],
          'While a run is going, this queues it for after the run',
        ],
        ['New line', [['⇧', '↵']]],
        [
          "Steer the run that's going",
          [['⌥', '↵']],
          'Reaches the agent after its current tool',
        ],
        ['Stop the run', [['esc']]],
        ['Attach files', [['⌘', 'U']]],
        [
          'Commands',
          [['/']],
          'Prompt templates, skills and extension commands',
        ],
      ],
    ],
    [
      'Command menu',
      undefined,
      [
        ['Move through the list', [['↑'], ['↓']]],
        ['Complete the command or suggestion', [['tab']]],
        ['Complete, or send a command typed in full', [['↵']]],
        ['Close the menu', [['esc']]],
      ],
    ],
    [
      'Questions from the agent',
      'Shown in the conversation when an extension asks something.',
      [
        ['Pick an option', [['1'], ['–'], ['9']]],
        ['Move between options', [['↑'], ['↓']]],
        ['Pick the highlighted option or send an answer', [['↵']]],
        ['Allow, or send a long answer', [['⌘', '↵']]],
        ['Dismiss or decline', [['esc']]],
      ],
    ],
  ],
};

const RANGE = '–';

/** A shortcut's keys, with "or" between alternatives and "to" between the ends of a range. */
function Keys({keys}: {keys: string[][]}) {
  const between = keys.some(([key]) => key === RANGE) ? t('to') : t('or');
  const combos = keys.filter(([key]) => key !== RANGE);
  return (
    <span className="s-keys flex-none">
      {combos.map(combo => (
        <Fragment key={combo.join('+')}>
          {combo !== combos[0] && (
            <span className="text-sm text-ink-3">{between}</span>
          )}
          <span className="inline-flex gap-0.75">
            {combo.map(key => (
              <kbd key={key} className="h-5.5 min-w-5.5 rounded-sm px-1.5">
                {keyName(key)}
              </kbd>
            ))}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function Shortcuts() {
  return (
    <>
      <PageHeader
        title={t('Keyboard shortcuts')}
        subtitle={t('Everything Trivium does from the keyboard.')}
      />
      <div className="@container">
        <div className="grid items-start gap-x-14 gap-y-8 @3xl:grid-cols-2">
          {Object.entries(SHORTCUTS).map(([side, groups]) => (
            <div key={side} className="flex flex-col gap-8">
              {groups.map(([title, description, rows]) => (
                <Group
                  key={title}
                  title={t(title)}
                  description={description && t(description)}
                >
                  {rows.map(([label, keys, hint]) => (
                    <div
                      key={label}
                      className="flex min-h-9 items-center justify-between gap-4 border-line py-1.5 not-first:border-t"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="text-ink-2">{t(label)}</span>
                        {hint && (
                          <span className="text-sm text-ink-3">{t(hint)}</span>
                        )}
                      </span>
                      <Keys keys={keys} />
                    </div>
                  ))}
                </Group>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/* About */

/** What the About page says about updates, and what its button does. */
function UpdateItem() {
  const update = useStore(s => s.update);
  const now = useNow(60_000);
  let hint: string;
  let action: ReactNode = (
    <button
      type="button"
      className="s-btn soft"
      disabled={update.state === 'checking'}
      onClick={() => void attempt(() => trivium.checkForUpdates())}
    >
      {t(update.state === 'checking' ? 'Checking…' : 'Check now')}
    </button>
  );
  switch (update.state) {
    case 'checking':
      hint = t('Asking GitHub for the latest release…');
      break;
    case 'current': {
      const ago = relativeTime(update.checkedAt, now);
      hint = t('You have the latest version · checked {when}', {
        when:
          now - update.checkedAt < 60_000
            ? t('just now')
            : /^\d/.test(ago)
              ? t('{time} ago', {time: ago})
              : ago,
      });
      break;
    }
    case 'available': {
      const available = t('Trivium {version} is available', {
        version: update.release.version,
      });
      hint = update.release.installable
        ? available
        : `${available}. ${update.release.reason}`;
      action = (
        <button
          type="button"
          className="s-btn accent text-(--on-accent)"
          onClick={() => void installUpdate()}
        >
          {t(update.release.installable ? 'Update and restart' : 'Download')}
        </button>
      );
      break;
    }
    case 'downloading':
      hint = t('Downloading {version} · {percent}%', {
        version: update.release.version,
        percent: Math.floor((update.received / (update.total || 1)) * 100),
      });
      action = null;
      break;
    case 'installing':
      hint = t("Installing {version}. Trivium restarts when it's done.", {
        version: update.release.version,
      });
      action = null;
      break;
    case 'ready':
      hint = t('{version} is ready to install', {
        version: update.release.version,
      });
      action = (
        <button
          type="button"
          className="s-btn accent text-(--on-accent)"
          onClick={() => void installUpdate()}
        >
          {t('Restart now')}
        </button>
      );
      break;
    case 'error':
      hint = update.message;
      if (update.release) {
        action = (
          <button
            type="button"
            className="s-btn soft"
            onClick={() => void installUpdate()}
          >
            {t('Try again')}
          </button>
        );
      }
      break;
    default:
      hint = t('Trivium looks for new releases on GitHub');
  }
  const release = 'release' in update ? update.release : undefined;
  return (
    <Item label={t('Status')} hint={hint}>
      {release && (
        <a
          className="s-btn soft"
          href={release.url}
          target="_blank"
          rel="noreferrer"
        >
          {t("What's new")}
        </a>
      )}
      {action}
    </Item>
  );
}

function About() {
  const [info, setInfo] = useState<AppInfo>();
  const settings = useStore(s => s.settings);
  useEffect(() => {
    void attempt(() => trivium.appInfo()).then(setInfo);
  }, []);
  return (
    <>
      <PageHeader
        mark={<TriviumIcon size={44} />}
        title="Trivium"
        subtitle={t('A desktop workspace for coding, built on pi.')}
      />
      {info && (
        <Group title={t('Versions')}>
          <Item label="Trivium">
            <span className="mono s-value">{info.version}</span>
          </Item>
          <Item label="pi" hint="@earendil-works/pi-coding-agent">
            <span className="mono s-value">{info.piVersion}</span>
          </Item>
          <Item label="Electron">
            <span className="mono s-value">{info.electron}</span>
          </Item>
          <Item label="Node">
            <span className="mono s-value">{info.node}</span>
          </Item>
        </Group>
      )}
      <Group title={t('Updates')}>
        <UpdateItem />
        {settings && (
          <Item
            label={t('Check automatically')}
            hint={t('At startup and every few hours')}
          >
            <Switch
              on={settings.checkUpdates}
              label={t('Check for updates automatically')}
              onChange={on => void updateSettings({checkUpdates: on})}
            />
          </Item>
        )}
        {settings && (
          <Item
            label={t('Include beta versions')}
            hint={t('Betas get new features first, and may have more bugs')}
          >
            <Switch
              on={settings.betaUpdates}
              label={t('Offer beta versions as updates')}
              onChange={on => void updateSettings({betaUpdates: on})}
            />
          </Item>
        )}
        {settings && (
          <Item
            label={t("Show what's new")}
            hint={t('The first time a new version opens')}
          >
            <Switch
              on={settings.showWhatsNew}
              label={t("Show what's new after an update")}
              onChange={on => void updateSettings({showWhatsNew: on})}
            />
          </Item>
        )}
      </Group>
      <PreviousVersions Frame={Group} />
      <Group title={t('Project')}>
        <Item
          label={t('Source code')}
          hint={t('Issues and pull requests are welcome')}
        >
          <a
            className="s-btn soft"
            href="https://github.com/SkarnerV/Trivium"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </Item>
        <Item
          label={t('License')}
          hint={t('Plugins you write are yours to license')}
        >
          <span className="s-value">MIT</span>
        </Item>
      </Group>
    </>
  );
}

/* Usage */

const RANGES: {value: UsageRange; label: string}[] = [
  {value: '7', label: '7 days'},
  {value: '30', label: '30 days'},
  {value: 'all', label: 'All time'},
];

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: {value: T; label: string}[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

function money(dollars: number): string {
  if (dollars >= 1000) return `$${Math.round(dollars).toLocaleString()}`;
  if (dollars > 0 && dollars < 0.01) return '<$0.01';
  return `$${dollars.toFixed(2)}`;
}

function dayLabel(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(getLocale(), {
    month: 'short',
    day: 'numeric',
  });
}

/** A cost, or why there is none: replies through a plan login, or a model pi has no price for. */
function Cost({
  dollars,
  providers,
  plans,
}: {
  dollars: number;
  providers: string[];
  plans: string[];
}) {
  if (dollars > 0) return <span className="u-num">{money(dollars)}</span>;
  if (providers.every(provider => plans.includes(provider))) {
    return (
      <span
        className="u-num u-quiet"
        title={t(
          'Logged in through a subscription, so these replies have no price',
        )}
      >
        {t('Plan')}
      </span>
    );
  }
  return (
    <span className="u-num u-quiet" title={t('pi has no price for this model')}>
      —
    </span>
  );
}

/** A model's response count; pointing at it shows how fast the model answered. */
function Speed({tally}: {tally: Tally}) {
  const firstToken = firstTokenOf(tally);
  const speed = speedOf(tally);
  return (
    <span className="u-speed" tabIndex={0}>
      {t(tally.responses === 1 ? '{n} response' : '{n} responses', {
        n: tally.responses.toLocaleString(),
      })}
      <span className="u-speed-card" role="tooltip">
        <span>{t('Time to first token')}</span>
        <b>{firstToken === undefined ? '—' : duration(firstToken)}</b>
        <span>{t('Output speed')}</span>
        <b>
          {speed === undefined
            ? '—'
            : `${speed < 10 ? speed.toFixed(1) : Math.round(speed)} tk/s`}
        </b>
        <small>
          {firstToken === undefined
            ? t('First tokens are timed on new replies.')
            : tally.firstTokens === tally.responses
              ? t('Averaged over every response.')
              : t('First token timed on {timed} of {total} responses.', {
                  timed: tally.firstTokens.toLocaleString(),
                  total: tally.responses.toLocaleString(),
                })}
        </small>
      </span>
    </span>
  );
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="u-stat">
      <span className="u-stat-label">{t(label)}</span>
      <span className="u-stat-value">{value}</span>
      <span className="u-stat-note">{note}</span>
    </div>
  );
}

/** One bar's parts, bottom to top; cache writes count as input. */
const PARTS = [
  {key: 'input', label: 'Input', value: (t: Tally) => t.input + t.cacheWrite},
  {key: 'cached', label: 'Cache read', value: (t: Tally) => t.cacheRead},
  {key: 'output', label: 'Output', value: (t: Tally) => t.output},
] as const;

function UsageChart({
  bars,
  metric,
}: {
  bars: UsageBar[];
  metric: 'tokens' | 'cost';
}) {
  const [hover, setHover] = useState<number>();
  const height = (tally: Tally) =>
    metric === 'tokens' ? tokensOf(tally) : tally.cost;
  const max = Math.max(...bars.map(bar => height(bar.tally)), 0);
  const shown = hover === undefined ? undefined : bars[hover];
  const when = (bar: UsageBar) =>
    bar.from === bar.to
      ? dayLabel(bar.from)
      : `${dayLabel(bar.from)} – ${dayLabel(bar.to)}`;
  return (
    <div className="border-t border-line pt-3">
      <div className="u-readout">
        {shown ? (
          <>
            <span className="u-readout-when">{when(shown)}</span>
            {metric === 'cost'
              ? money(shown.tally.cost)
              : PARTS.map(part =>
                  t(`{n} ${part.label.toLowerCase()}`, {
                    n: tokens(part.value(shown.tally)),
                  }),
                ).join(' · ')}
          </>
        ) : (
          <span className="u-quiet">{t('Point at a bar for its numbers')}</span>
        )}
      </div>
      <div className="u-chart" onMouseLeave={() => setHover(undefined)}>
        {bars.map((bar, index) => (
          <div
            key={bar.from}
            className={`u-bar${hover === index ? ' on' : ''}`}
            onMouseEnter={() => setHover(index)}
            aria-label={`${when(bar)}: ${metric === 'cost' ? money(bar.tally.cost) : t('{n} tokens', {n: tokens(tokensOf(bar.tally))})}`}
          >
            {max > 0 &&
              (metric === 'cost' ? (
                <span
                  className="u-part output"
                  style={{height: `${(bar.tally.cost / max) * 100}%`}}
                />
              ) : (
                PARTS.map(part => (
                  <span
                    key={part.key}
                    className={`u-part ${part.key}`}
                    style={{height: `${(part.value(bar.tally) / max) * 100}%`}}
                  />
                ))
              ))}
          </div>
        ))}
      </div>
      <div className="u-axis">
        <span>{dayLabel(bars[0].from)}</span>
        <span>{t('Today')}</span>
      </div>
    </div>
  );
}

/** Short weekday names, Sunday first, in the user's language. */
const weekdays = () =>
  Array.from({length: 7}, (_, index) =>
    new Date(2026, 0, 4 + index).toLocaleDateString(getLocale(), {
      weekday: 'short',
    }),
  );

function UsageCalendar({report}: {report: UsageReport}) {
  const {weeks, active, streak} = useMemo(() => calendar(report), [report]);
  const [hover, setHover] = useState<CalendarDay>();
  // A month's name goes over the first week that starts in it, unless the one before is too close.
  let named = -3;
  const months = weeks.map((week, index) => {
    const first = week[0]?.day;
    const previous = weeks[index - 1]?.[0]?.day;
    if (
      !first ||
      (previous && previous.slice(0, 7) === first.slice(0, 7)) ||
      index - named < 3
    )
      return '';
    named = index;
    const [year, month] = first.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(getLocale(), {
      month: 'short',
    });
  });
  return (
    <section className="s-group">
      <div className="s-group-head">
        <h3>{t('Last 12 months')}</h3>
        <span className="u-columns">
          {t(active === 1 ? '{n} active day' : '{n} active days', {n: active})}
          {streak > 1 && ` · ${t('{n}-day streak', {n: streak})}`}
        </span>
      </div>
      <div className="border-t border-line pt-3">
        <div className="u-readout">
          {hover ? (
            <>
              <span className="u-readout-when">{dayLabel(hover.day)}</span>
              {hover.tally.responses
                ? `${t('{n} tokens', {n: tokens(tokensOf(hover.tally))})} · ${money(hover.tally.cost)} · ${t(hover.tally.responses === 1 ? '{n} response' : '{n} responses', {n: hover.tally.responses})}`
                : t('No replies')}
            </>
          ) : (
            <span className="u-quiet">
              {t('Point at a day for its numbers')}
            </span>
          )}
        </div>
        <div
          className="u-cal"
          style={{
            gridTemplateColumns: `auto repeat(${weeks.length}, minmax(0, 1fr))`,
          }}
          onMouseLeave={() => setHover(undefined)}
        >
          <span />
          {months.map((month, index) => (
            <span key={`m${index}`} className="u-cal-month">
              {month}
            </span>
          ))}
          {weekdays().map((weekday, row) => (
            <Fragment key={weekday}>
              <span className="u-cal-weekday">{row % 2 ? weekday : ''}</span>
              {weeks.map((week, column) => {
                const day = week[row];
                return day ? (
                  <span
                    key={day.day}
                    className={`u-cal-day l${day.level}${hover?.day === day.day ? ' on' : ''}`}
                    onMouseEnter={() => setHover(day)}
                    aria-label={`${dayLabel(day.day)}: ${t('{n} tokens', {n: tokens(tokensOf(day.tally))})}`}
                  />
                ) : (
                  <span key={`e${column}`} />
                );
              })}
            </Fragment>
          ))}
        </div>
        <div className="u-cal-legend">
          {t('Less')}
          {([0, 1, 2, 3, 4] as const).map(level => (
            <i key={level} className={`u-cal-day l${level}`} />
          ))}
          {t('More')}
        </div>
      </div>
    </section>
  );
}

const PRICE_FIELDS = [
  {key: 'input', label: 'Input'},
  {key: 'output', label: 'Output'},
  {key: 'cacheRead', label: 'Cache read'},
  {key: 'cacheWrite', label: 'Cache write'},
] as const;

/** Sets the price the Usage page costs a model's replies at, in place of pi's. */
function ModelPriceDialog({
  provider,
  model,
  onClose,
}: {
  provider: string;
  model: string;
  onClose: () => void;
}) {
  const key = `${provider}/${model}`;
  const prices = useStore(s => s.settings?.modelPrices);
  const saved = prices?.[key];
  const [listed, setListed] = useState<ModelPrice>();
  /** What was typed, by field; a field left alone shows the saved price, or else pi's. */
  const [typed, setTyped] = useState<Partial<Record<keyof ModelPrice, string>>>(
    {},
  );
  const [error, setError] = useState<string>();
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) =>
      event.key === 'Escape' && onClose();
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);
  useEffect(() => {
    void attempt(() => trivium.modelPrice(provider, model)).then(setListed);
  }, [provider, model]);
  const shown = (field: keyof ModelPrice) =>
    typed[field] ?? String((saved ?? listed)?.[field] ?? '');

  const save = async () => {
    const value = (field: keyof ModelPrice) => Number(shown(field) || 0);
    const price: ModelPrice = {
      input: value('input'),
      output: value('output'),
      cacheRead: value('cacheRead'),
      cacheWrite: value('cacheWrite'),
    };
    if (Object.values(price).some(amount => !(amount >= 0))) {
      setError(t('Enter a price of 0 or more for each kind of token.'));
      return;
    }
    await updateSettings({modelPrices: {...prices, [key]: price}});
    onClose();
  };

  const restorePi = async () => {
    await updateSettings({
      modelPrices: Object.fromEntries(
        Object.entries(prices ?? {}).filter(([priced]) => priced !== key),
      ),
    });
    onClose();
  };

  return (
    <div className="scrim">
      <div
        className="modal cm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mp-title"
      >
        <div className="modal-head">
          <h2 id="mp-title">{t('Price of {model}', {model})}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Close')}
            onClick={onClose}
          >
            <CloseIcon size={15} width={2} />
          </button>
        </div>
        <p className="add-ext-intro">
          {t(
            "Dollars per million tokens. Every reply from this model on this page is costed at this price instead of pi's.",
          )}
        </p>
        <div className="cm-grid">
          {PRICE_FIELDS.map(({key: field, label}, index) => (
            <label key={field} className="cm-field">
              <span>{t(label)}</span>
              <input
                className="cm-input"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                ref={index === 0 ? first : undefined}
                value={shown(field)}
                placeholder="0"
                onChange={event =>
                  setTyped({...typed, [field]: event.target.value})
                }
                onKeyDown={event => event.key === 'Enter' && void save()}
              />
            </label>
          ))}
        </div>
        {error && <div className="run-error">{error}</div>}
        <div className="modal-foot">
          {saved && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => void restorePi()}
            >
              {t("Use pi's price")}
            </button>
          )}
          <span className="btn-row">
            <button type="button" className="btn ghost" onClick={onClose}>
              {t('Cancel')}
            </button>
            <button
              type="button"
              className="btn primary text-(--on-accent)"
              onClick={() => void save()}
            >
              {t('Save')}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

function Usage() {
  const [report, setReport] = useState<UsageReport>();
  const prices = useStore(s => s.settings?.modelPrices);
  /** The model whose price is being set. */
  const [pricing, setPricing] = useState<{provider: string; model: string}>();
  const [range, setRange] = useState<UsageRange>('30');
  const [metric, setMetric] = useState<'tokens' | 'cost'>('tokens');
  useEffect(() => {
    void attempt(() => trivium.usage()).then(setReport);
  }, []);
  const priced = useMemo(
    () => report && reprice(report, prices ?? {}),
    [report, prices],
  );
  const summary = useMemo(
    () => priced && summarize(priced, range),
    [priced, range],
  );
  const header = (
    <PageHeader
      title={t('Usage')}
      subtitle={t(
        'Tokens and estimated cost, counted from your sessions on this computer.',
      )}
      actions={
        <Segmented
          label={t('Time range')}
          value={range}
          options={RANGES}
          onChange={setRange}
        />
      }
    />
  );
  if (!priced || !summary) {
    return (
      <>
        {header}
        <div className="s-empty border-t border-line py-4">
          {t('Counting…')}
        </div>
      </>
    );
  }
  const {total, previous} = summary;
  const {plans} = priced;
  const all = tokensOf(total);
  const before = previous && tokensOf(previous);
  const change = before
    ? Math.round(((all - before) / before) * 100)
    : undefined;
  const share = cacheShare(total);
  const unpriced = summary.models.some(
    model => model.tally.cost === 0 && plans.includes(model.provider),
  );
  const providersOf = (session: SessionUsage) => [
    ...new Set(session.buckets.map(bucket => bucket.provider)),
  ];
  return (
    <>
      {header}
      <div className="u-stats">
        <Stat
          label="Tokens"
          value={tokens(all)}
          note={
            range === 'all'
              ? t('since {date}', {date: dayLabel(summary.from)})
              : change === undefined
                ? t('none the {n} days before', {n: range})
                : t('{change}% on the {n} days before', {
                    change: `${change > 0 ? '+' : ''}${change}`,
                    n: range,
                  })
          }
        />
        <Stat
          label="Estimated cost"
          value={money(total.cost)}
          note={t(
            unpriced ? 'plus replies through a plan' : "from pi's price list",
          )}
        />
        <Stat
          label="From cache"
          value={share === undefined ? '—' : `${Math.round(share * 100)}%`}
          note={t('of input tokens')}
        />
        <Stat
          label="Responses"
          value={total.responses.toLocaleString()}
          note={t(
            summary.sessions === 1 ? 'in {n} session' : 'in {n} sessions',
            {n: summary.sessions},
          )}
        />
      </div>
      {priced.sessions.length > 0 && <UsageCalendar report={priced} />}
      {all === 0 ? (
        <div className="s-empty border-t border-line py-4">
          {t(
            'No replies in this time. Usage shows once a session gets an answer.',
          )}
        </div>
      ) : (
        <>
          <section className="s-group">
            <div className="s-group-head">
              <h3>
                {t(
                  summary.bars[0].from === summary.bars[0].to
                    ? 'Each day'
                    : 'Each week',
                )}
              </h3>
              <div className="u-chart-controls">
                {metric === 'tokens' && (
                  <span className="u-legend">
                    {PARTS.map(part => (
                      <span key={part.key}>
                        <i className={`u-swatch ${part.key}`} />
                        {t(part.label)}
                      </span>
                    ))}
                  </span>
                )}
                <Segmented
                  label={t('Chart shows')}
                  value={metric}
                  options={[
                    {value: 'tokens', label: 'Tokens'},
                    {value: 'cost', label: 'Cost'},
                  ]}
                  onChange={setMetric}
                />
              </div>
            </div>
            <UsageChart bars={summary.bars} metric={metric} />
          </section>
          <Group
            title={t('By model')}
            aside={
              <span className="u-columns">
                <span>{t('Input')}</span>
                <span>{t('Output')}</span>
                <span>{t('Cost')}</span>
                <span className="w-7" />
              </span>
            }
          >
            {summary.models.map(({provider, model, tally}) => (
              <div key={`${provider}/${model}`} className="s-row u-row py-2">
                <div className="s-row-text">
                  <span className="s-label">{model}</span>
                  <span className="s-hint">
                    {provider} · <Speed tally={tally} />
                  </span>
                </div>
                <span className="u-num">
                  {tokens(tally.input + tally.cacheRead + tally.cacheWrite)}
                </span>
                <span className="u-num">{tokens(tally.output)}</span>
                <Cost
                  dollars={tally.cost}
                  providers={[provider]}
                  plans={plans}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Set the price of {model}', {model})}
                  title={t('Set the price of {model}', {model})}
                  onClick={() => setPricing({provider, model})}
                >
                  <GearIcon size={15} />
                </button>
              </div>
            ))}
          </Group>
          <Group title={t('Biggest sessions')}>
            {summary.top.map(({session, last, tally}) => (
              <button
                key={session.path}
                type="button"
                className="group s-row u-row u-session px-0 py-2"
                onClick={() => {
                  closeSettings();
                  void openSession(session.path);
                }}
              >
                <div className="s-row-text">
                  <span className="s-label u-title group-hover:text-accent-text">
                    {session.title}
                  </span>
                  <span className="s-hint">
                    <span className="mono s-path">
                      {session.chat ? t('Chat') : shortPath(session.cwd)}
                    </span>
                    <span className="flex-none">· {dayLabel(last)}</span>
                  </span>
                </div>
                <span className="u-num">{tokens(tokensOf(tally))}</span>
                <Cost
                  dollars={tally.cost}
                  providers={providersOf(session)}
                  plans={plans}
                />
                <Chevron open={false} />
              </button>
            ))}
          </Group>
        </>
      )}
      <p className="s-foot">
        {t(
          "Costs are estimates from pi's price list, or from the price you set for a model with its gear button. Models used through a plan login, like a ChatGPT or GLM Coding Plan, show tokens only until you set one. Subagents count toward the session that started them, and deleted sessions no longer count.",
        )}
      </p>
      {pricing && (
        <ModelPriceDialog
          provider={pricing.provider}
          model={pricing.model}
          onClose={() => setPricing(undefined)}
        />
      )}
    </>
  );
}

/* Page */

export function SettingsPage() {
  const section = useStore(s => s.settingsSection);
  const app = useStore(s => s.app);
  const proxyOn = useStore(s => s.proxy?.running ?? false);
  /** Setup or Requests, kept here since Requests takes the page's whole width. */
  const [proxyView, setProxyView] = useState<ProxyView>('setup');
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  /** Code's extensions that failed to load. */
  const [errors, setErrors] = useState(0);
  const [servers, setServers] = useState<number>();
  const loadProviders = useCallback(() => {
    void attempt(() => trivium.providers()).then(
      list => list && setProviders(list),
    );
  }, []);
  useEffect(() => {
    loadProviders();
    void attempt(() => trivium.connectors()).then(
      view => view && setServers(view.servers.length),
    );
    void attempt(() => trivium.proxyStatus()).then(
      status => status && setState({proxy: status}),
    );
    void attempt(() => trivium.appDetails('code')).then(
      details =>
        details &&
        setErrors(details.extensions.filter(e => e.on && e.error).length),
    );
  }, [loadProviders]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !document.querySelector('.scrim, .dd.open, dialog[open]')
      ) {
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const connected = providers.filter(p => p.configured).length;
  const item = (
    id: SettingsSection,
    label: string,
    icon: ReactNode,
    meta?: ReactNode,
  ) => (
    <NavItem
      icon={icon}
      label={label}
      current={section === id}
      meta={meta}
      onClick={() => openSettings(id)}
    />
  );
  return (
    <>
      <nav className="set-nav drag" aria-label={t('Settings sections')}>
        <button type="button" className="back" onClick={closeSettings}>
          <BackIcon />
          {t('Back to {mode}', {mode: t(THEMES[app].name)})}
        </button>
        <h1 className="text-lg">{t('Settings')}</h1>
        {item('general', t('General'), <SlidersIcon size={16} />)}
        {item('theme', t('Theme'), <PaletteIcon size={16} />)}
        {item('shortcuts', t('Keyboard shortcuts'), <KeyboardIcon size={16} />)}
        <div className="set-nav-head">{t('Code')}</div>
        {item('agent', t('Agent'), <BotIcon size={16} />)}
        {item(
          'extensions',
          t('Extensions'),
          <CodeIcon size={16} />,
          errors ? (
            <NavMeta
              tone="error"
              title={t(
                errors === 1
                  ? '{n} extension failed to load'
                  : '{n} extensions failed to load',
                {n: errors},
              )}
            >
              {t(errors === 1 ? '{n} error' : '{n} errors', {n: errors})}
            </NavMeta>
          ) : undefined,
        )}
        {item('skills', t('Skills'), <BookIcon size={16} />)}
        {item(
          'connectors',
          t('Connectors'),
          <PlugIcon size={16} />,
          servers ? <NavMeta>{servers}</NavMeta> : undefined,
        )}
        <div className="set-nav-head">{t('Models')}</div>
        {item(
          'models',
          t('Models and logins'),
          <KeyIcon size={16} />,
          connected ? (
            <NavMeta>{connected}</NavMeta>
          ) : (
            <NavMeta tone="warn">{t('Set up')}</NavMeta>
          ),
        )}
        {item('limits', t('Limits'), <GaugeIcon size={16} />)}
        {item('usage', t('Usage'), <ChartIcon size={16} />)}
        {item(
          'proxy',
          t('API proxy'),
          <ServerIcon size={16} />,
          proxyOn ? <NavMeta>{t('On')}</NavMeta> : undefined,
        )}
        <span className="flex-1" />
        {item('about', t('About'), <InfoIcon size={16} />)}
      </nav>
      <div className="workspace">
        <main className="card set-card">
          <div
            className={
              section === 'proxy' && proxyView === 'requests'
                ? // Requests fills the page, and its parts scroll on their own.
                  'set-content h-full max-w-none pb-8'
                : section === 'shortcuts'
                  ? // Room for two columns.
                    'set-content max-w-5xl'
                  : 'set-content'
            }
          >
            {section === 'general' && <General />}
            {section === 'theme' && <ThemePage />}
            {section === 'models' && (
              <Models providers={providers} reload={loadProviders} />
            )}
            {section === 'connectors' && <Connectors onCount={setServers} />}
            {section === 'proxy' && (
              <ApiProxy view={proxyView} setView={setProxyView} />
            )}
            {section === 'limits' && <LimitsPage />}
            {section === 'usage' && <Usage />}
            {section === 'shortcuts' && <Shortcuts />}
            {section === 'agent' && <AgentPage />}
            {section === 'extensions' && <ExtensionsPage />}
            {section === 'skills' && <SkillsPage />}
            {section === 'about' && <About />}
          </div>
        </main>
      </div>
    </>
  );
}
