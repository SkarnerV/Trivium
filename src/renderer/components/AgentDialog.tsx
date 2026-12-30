import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {AgentInfo, RegistryAgent} from '../../shared/acp-agents.ts';
import {
  formatPairs,
  joinCommand,
  parsePairs,
  splitCommand,
} from '../../shared/connectors.ts';
import {t, tx} from '../i18n.tsx';
import {CloseIcon, TrashIcon} from '../icons.tsx';
import {commandKey} from '../platform.ts';
import {
  askToAddAgent,
  attempt,
  errorText,
  trivium,
  useStore,
} from '../store.ts';
import {Dropdown} from './Dropdown.tsx';
import {AgentTile} from './PageParts.tsx';
import {ProgramTerminal} from './TerminalPanel.tsx';

export const BUTTON =
  'inline-flex min-h-7.5 flex-none items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-base font-medium whitespace-nowrap text-ink hover:bg-tray';
export const PRIMARY =
  'inline-flex min-h-7.5 flex-none items-center rounded-lg border border-transparent bg-accent px-3.5 text-base font-medium whitespace-nowrap text-(--on-accent)';
export const QUIET =
  'inline-flex min-h-7.5 flex-none items-center gap-2 rounded-lg border-0 bg-transparent px-3 text-base font-medium whitespace-nowrap text-ink-3 hover:bg-tray hover:text-ink';
const INPUT =
  'w-full rounded-lg border border-edge bg-surface px-2.5 text-ink outline-none placeholder:text-ink-4 focus:border-accent';
const HELP = 'text-sm text-ink-3';

/** A dialog over the page, which keeps the keyboard inside. Escape closes it, and so does a click outside unless it is `kept`. */
function Modal({
  title,
  note,
  kept = false,
  onClose,
  children,
}: {
  title: string;
  note?: string;
  kept?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opener] = useState(() => document.activeElement);
  // Before the fields in it take the keyboard, which they can't until it shows.
  useLayoutEffect(() => {
    if (!kept) {
      dialog.current?.setAttribute('closedby', 'any');
    }
    dialog.current?.showModal();
  }, [kept]);
  useEffect(
    () => () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    },
    [opener],
  );
  return (
    <dialog
      ref={dialog}
      className="m-auto max-h-11/12 w-150 flex-col gap-4.5 overflow-y-auto rounded-xl border border-line bg-surface p-5.5 text-base text-ink backdrop:bg-scrim/30 open:flex"
      aria-labelledby={heading}
      onClose={onClose}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2.5">
          <h2 id={heading} className="m-0 flex-1 text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-tab"
            aria-label={t('Close')}
            onClick={onClose}
          >
            <CloseIcon size={15} width={2} />
          </button>
        </div>
        {note && <p className="m-0 text-ink-3">{note}</p>}
      </div>
      {children}
    </dialog>
  );
}

/** The agents in the ACP Registry that run on this computer, to add with a click. */
function RegistryList({
  onAdd,
  onAsk,
}: {
  onAdd: (id: string) => void;
  /** Has Trivium add the one that was searched for, which the registry doesn't list. */
  onAsk: (name: string) => void;
}) {
  const added = useStore(s => s.agents);
  const [agents, setAgents] = useState<RegistryAgent[]>();
  const [error, setError] = useState<string>();
  const [tries, setTries] = useState(0);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);
  useEffect(() => {
    let isShown = true;
    void trivium.registryAgents().then(
      found => isShown && setAgents(found),
      (thrown: unknown) => isShown && setError(errorText(thrown)),
    );
    return () => {
      isShown = false;
    };
  }, [tries]);
  const words = query.trim().toLowerCase();
  const found = agents?.filter(({name, description}) =>
    `${name} ${description}`.toLowerCase().includes(words),
  );
  const retry = () => {
    setError(undefined);
    setTries(tries + 1);
  };
  return (
    <div className="flex min-h-0 flex-col gap-2.5">
      <input
        ref={search}
        className={`${INPUT} h-8.5 flex-none`}
        aria-label={t('Search agents')}
        placeholder={
          agents
            ? t('Search {count} agents', {count: agents.length})
            : t('Search agents')
        }
        value={query}
        spellCheck={false}
        onChange={event => setQuery(event.target.value)}
      />
      <div className="h-79.5 overflow-y-auto rounded-xl border border-edge">
        {found?.map(agent => (
          <div
            key={agent.id}
            className="flex min-h-13.25 items-center gap-3 border-t border-line px-3 py-1.75 first:border-t-0"
          >
            <AgentTile agent={agent} className="size-5.5" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{agent.name}</span>
              <span className="truncate text-ink-3" title={agent.description}>
                {agent.description}
              </span>
            </div>
            {added.some(({id}) => id === agent.id) ? (
              <span className="flex-none px-3 text-ink-3">{t('Added')}</span>
            ) : (
              <button
                type="button"
                className={BUTTON}
                aria-label={t('Add {name}', {name: agent.name})}
                onClick={() => onAdd(agent.id)}
              >
                {t('Add')}
              </button>
            )}
          </div>
        ))}
        {!found?.length && (
          <div className="flex items-center gap-4 px-4 py-3.5 text-ink-3">
            <span className="min-w-0 flex-1" role="status">
              {error && !agents
                ? error
                : agents
                  ? t('Nothing matches. Trivium can look for it and add it.')
                  : t('Loading…')}
            </span>
            {agents && (
              <button
                type="button"
                className={BUTTON}
                onClick={() => onAsk(query.trim())}
              >
                {t('Ask Trivium')}
              </button>
            )}
            {error && !agents && (
              <button type="button" className={BUTTON} onClick={retry}>
                {t('Try again')}
              </button>
            )}
          </div>
        )}
      </div>
      <p className={`${HELP} m-0`}>
        {t(
          'From the ACP Registry, an open list of agents. Adding one downloads it and runs it on this computer.',
        )}
      </p>
    </div>
  );
}

/** Has Trivium find an agent and add it. One box takes whatever the user has, as a name, a link and a folder all say which. */
function AskForm({
  about: given,
  onClose,
}: {
  about: string;
  onClose: () => void;
}) {
  const [about, setAbout] = useState(given);
  const [starting, setStarting] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  const ask = async () => {
    setStarting(true);
    // The chat takes the place of Settings, and of this dialog with it.
    if (!(await askToAddAgent(about))) {
      setStarting(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-4.5"
      onSubmit={event => {
        event.preventDefault();
        void ask();
      }}
    >
      <label className="flex flex-col gap-1.25">
        {t('Which agent?')}
        <textarea
          ref={box}
          className={`${INPUT} min-h-18 resize-y py-2`}
          rows={3}
          value={about}
          placeholder={t('Its name, or a link to it')}
          spellCheck={false}
          onChange={event => setAbout(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && commandKey(event)) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <span className={HELP}>
          {t(
            'An install command or a folder on this computer works too. Trivium finds out how to start the agent in a new session, and asks you before it adds it.',
          )}
        </span>
      </label>
      <div className="flex items-center gap-2">
        <button type="button" className={`${QUIET} ml-auto`} onClick={onClose}>
          {t('Cancel')}
        </button>
        <button
          type="submit"
          className={PRIMARY}
          disabled={starting || !about.trim()}
        >
          {starting ? t('Starting…') : t('Ask Trivium')}
        </button>
      </div>
    </form>
  );
}

/** What an agent is started with, and what its new sessions start with. */
function AgentForm({
  agent,
  onClose,
  onRemove,
}: {
  /** Unset for one to add by its command. */
  agent?: AgentInfo;
  onClose: () => void;
  onRemove?: () => void;
}) {
  const byCommand = !agent?.version;
  const [name, setName] = useState(agent?.name ?? '');
  const [command, setCommand] = useState(
    agent ? joinCommand([agent.command, ...agent.args]) : '',
  );
  const [env, setEnv] = useState(formatPairs(agent?.env ?? {}, '='));
  const [defaults, setDefaults] = useState(agent?.defaults ?? {});
  const [tasks, setTasks] = useState(agent?.tasks ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current
      ?.querySelector<HTMLElement>('input, textarea, button')
      ?.focus();
  }, []);
  // The model menu has these two.
  const options = (agent?.options ?? []).filter(
    ({category}) => category !== 'model' && category !== 'thought_level',
  );
  const save = async () => {
    setError(undefined);
    setSaving(true);
    try {
      await trivium.saveAgent(
        {
          name: name.trim(),
          command: splitCommand(command),
          env: parsePairs(env, '='),
          defaults,
          tasks,
        },
        agent?.id,
      );
      onClose();
    } catch (thrown) {
      setError(errorText(thrown));
      setSaving(false);
    }
  };
  return (
    <form
      ref={form}
      className="flex flex-col gap-4.5"
      onSubmit={event => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-3.5">
        {byCommand && (
          <>
            <label className="flex flex-col gap-1.25">
              {t('Name')}
              <input
                className={`${INPUT} h-8.5`}
                value={name}
                placeholder={t('My agent')}
                spellCheck={false}
                onChange={event => setName(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.25">
              {t('Command')}
              <input
                className={`${INPUT} h-8.5 font-mono text-sm`}
                value={command}
                placeholder={COMMAND_EXAMPLE}
                spellCheck={false}
                onChange={event => setCommand(event.target.value)}
              />
              <span className={HELP}>
                {tx(
                  'The command that starts the agent in ACP mode, run without a shell. {home} is your home folder.',
                  {home: <span className="font-mono">~/</span>},
                )}
              </span>
            </label>
          </>
        )}
        <label className="flex flex-col gap-1.25">
          {t('Environment')}
          <textarea
            className={`${INPUT} min-h-18 resize-y py-2 font-mono text-sm`}
            rows={3}
            value={env}
            placeholder={ENV_EXAMPLE}
            spellCheck={false}
            onChange={event => setEnv(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && commandKey(event)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <span className={HELP}>
            {tx(
              "One {pair} per line. {env} reads your environment, {command} a command's output.",
              {
                pair: <span className="font-mono">NAME=value</span>,
                env: <span className="font-mono">{'${NAME}'}</span>,
                command: <span className="font-mono">!command</span>,
              },
            )}
          </span>
        </label>
        {options.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-0.5">
              <h3 className="m-0 text-base font-semibold">{t('Options')}</h3>
              <p className="m-0 text-ink-3">
                {t('What this agent offers. New sessions start with these.')}
              </p>
            </div>
            <div>
              {options.map(option => {
                const chosen = defaults[option.id];
                return (
                  <div
                    key={option.id}
                    className="flex min-h-11.75 items-center gap-4 border-t border-line"
                    title={option.description}
                  >
                    <span className="min-w-0 flex-1">{t(option.name)}</span>
                    <Dropdown
                      label={t(option.name)}
                      value={
                        option.choices.some(({value}) => value === chosen)
                          ? (chosen ?? '')
                          : option.value
                      }
                      options={option.choices.map(choice => ({
                        value: choice.value,
                        label: choice.name,
                        description: choice.description,
                      }))}
                      align="right"
                      onChange={value =>
                        setDefaults(current => {
                          const {[option.id]: _, ...rest} = current;
                          // The agent's own choice stays its own, should it change.
                          return value === option.value
                            ? rest
                            : {...rest, [option.id]: value};
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {agent && (
          <div className="flex items-center gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-base font-semibold">
                {t('Takes tasks from Trivium')}
              </span>
              <span className={HELP}>
                {t(
                  "In a session on Trivium's own agent, ask for {agent} by name and it works as a subagent. It sees the task and your project, and uses its own plan.",
                  {agent: agent.name},
                )}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={tasks}
              aria-label={t('Takes tasks from Trivium')}
              className={`relative h-5.5 w-9 flex-none rounded-full border-0 p-0 ${tasks ? 'bg-accent' : 'bg-line'}`}
              onClick={() => setTasks(!tasks)}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-4.5 rounded-full bg-surface motion-safe:transition-transform ${tasks ? 'translate-x-3.5' : ''}`}
              />
            </button>
          </div>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="m-0 rounded-lg bg-del-bg px-3 py-2.5 wrap-anywhere whitespace-pre-wrap text-del"
        >
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        {onRemove && (
          <button
            type="button"
            className="inline-flex min-h-7.5 items-center gap-2 rounded-lg border-0 bg-transparent px-3 text-base font-medium text-del hover:bg-tray"
            onClick={onRemove}
          >
            <TrashIcon size={14} />
            {t('Remove agent')}
          </button>
        )}
        <button type="button" className={`${QUIET} ml-auto`} onClick={onClose}>
          {t('Cancel')}
        </button>
        <button
          type="submit"
          className={PRIMARY}
          disabled={saving || (byCommand && !(name.trim() && command.trim()))}
        >
          {saving ? t('Saving…') : t('Save')}
        </button>
      </div>
    </form>
  );
}

const COMMAND_EXAMPLE = 'my-agent acp';
const ENV_EXAMPLE = 'API_KEY=${MY_API_KEY}';

/** Adds an agent, from the ACP Registry, by its command, or by having Trivium find out how. */
export function AddAgentDialog({onClose}: {onClose: () => void}) {
  const [way, setWay] = useState<'registry' | 'command' | 'ask'>('registry');
  const [about, setAbout] = useState('');
  const tab = (label: string, its: typeof way) => (
    <button
      type="button"
      role="tab"
      aria-selected={way === its}
      className={`min-h-7 rounded-md border-0 px-2.5 text-sm ${
        way === its
          ? 'bg-surface font-medium text-ink'
          : 'bg-transparent text-ink-3'
      }`}
      onClick={() => setWay(its)}
    >
      {label}
    </button>
  );
  return (
    <Modal title={t('Add an agent')} onClose={onClose}>
      <div
        role="tablist"
        aria-label={t('How to add it')}
        className="flex flex-none gap-0.5 self-start rounded-lg bg-tab p-0.5"
      >
        {tab(t('ACP Registry'), 'registry')}
        {tab(t('Command'), 'command')}
        {tab(t('Ask Trivium'), 'ask')}
      </div>
      {way === 'command' ? (
        <AgentForm onClose={onClose} />
      ) : way === 'ask' ? (
        <AskForm about={about} onClose={onClose} />
      ) : (
        <RegistryList
          onAdd={id => {
            onClose();
            void attempt(() => trivium.installAgent(id));
          }}
          onAsk={name => {
            setAbout(name);
            setWay('ask');
          }}
        />
      )}
    </Modal>
  );
}

/** Changes how an agent is started and what its new sessions start with, or removes it. */
export function EditAgentDialog({
  agent,
  onClose,
  onRemove,
}: {
  agent: AgentInfo;
  onClose: () => void;
  onRemove: () => void;
}) {
  return (
    <Modal
      title={t('Edit {name}', {name: agent.name})}
      note={
        agent.version &&
        t('Version {version}, from the ACP Registry', {version: agent.version})
      }
      onClose={onClose}
    >
      <AgentForm agent={agent} onClose={onClose} onRemove={onRemove} />
    </Modal>
  );
}

/** Runs an agent's own sign-in, which asks its questions in a terminal. */
export function AgentSignInDialog({
  agent,
  method,
  onClose,
}: {
  agent: AgentInfo;
  /** The id of the way to sign in. */
  method: string;
  /** `isDone` says that the sign-in ran to its end, rather than being closed by the user. */
  onClose: (isDone: boolean) => void;
}) {
  const {id, name} = agent;
  const run = useCallback(
    (cols: number, rows: number) =>
      trivium.agentTerminal(id, method, cols, rows),
    [id, method],
  );
  const done = useCallback(() => onClose(true), [onClose]);
  return (
    <Modal
      title={t('Sign in to {agent}', {agent: name})}
      note={t(
        "This agent signs in through a terminal. This window closes when it's done.",
      )}
      kept
      onClose={() => onClose(false)}
    >
      <div className="flex h-80 flex-none flex-col overflow-hidden rounded-lg border border-edge">
        <ProgramTerminal name={id} run={run} onDone={done} />
      </div>
    </Modal>
  );
}
