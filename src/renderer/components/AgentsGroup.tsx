import {useCallback, useState} from 'react';
import type {AgentInfo, AgentSignIn} from '../../shared/acp-agents.ts';
import {joinCommand} from '../../shared/connectors.ts';
import {t} from '../i18n.tsx';
import {PlusIcon} from '../icons.tsx';
import {
  askConfirm,
  attempt,
  showSettings,
  trivium,
  useStore,
} from '../store.ts';
import {
  AddAgentDialog,
  AgentSignInDialog,
  BUTTON,
  EditAgentDialog,
  PRIMARY,
  QUIET,
} from './AgentDialog.tsx';
import {ContextMenu} from './ContextMenu.tsx';
import type {GroupFrame} from './CredentialsGroup.tsx';
import {AgentTile} from './PageParts.tsx';

/** Where an agent stands, and the color that says so. */
function standing(state: AgentInfo['state']): {label: string; ink: string} {
  switch (state) {
    case 'installing':
      return {label: t('Downloading…'), ink: 'text-ink-3'};
    case 'checking':
      return {label: t('Starting…'), ink: 'text-ink-3'};
    case 'ready':
      return {label: t('Ready'), ink: 'text-add'};
    case 'needs-auth':
      return {label: t('Needs sign-in'), ink: 'text-warn'};
    default:
      return {label: t("Can't start"), ink: 'text-del'};
  }
}

/** Signs in to an agent. One with several ways to asks which first. */
function SignInButton({
  agent,
  onPick,
}: {
  agent: AgentInfo;
  /** Resolves once the way that was picked is over, or shows somewhere else. */
  onPick: (method: AgentSignIn) => Promise<void>;
}) {
  const [menu, setMenu] = useState<{x: number; y: number}>();
  const [waiting, setWaiting] = useState(false);
  const pick = async (method: AgentSignIn) => {
    setWaiting(!method.terminal);
    await onPick(method);
    setWaiting(false);
  };
  const close = useCallback(() => setMenu(undefined), []);
  const [only, ...others] = agent.signIn;
  return (
    <>
      <button
        type="button"
        className={PRIMARY}
        disabled={waiting}
        aria-haspopup={others.length ? 'menu' : undefined}
        aria-label={
          waiting ? undefined : t('Sign in to {agent}', {agent: agent.name})
        }
        onClick={event => {
          if (only && !others.length) {
            void pick(only);
            return;
          }
          const {right, bottom} = event.currentTarget.getBoundingClientRect();
          setMenu({x: right, y: bottom + 6});
        }}
      >
        {waiting ? t('Waiting for browser…') : t('Sign in')}
      </button>
      {menu && (
        <ContextMenu
          {...menu}
          align="right"
          label={t('Sign in to {agent}', {agent: agent.name})}
          entries={agent.signIn.map(method => ({
            label: method.name,
            onSelect: () => void pick(method),
          }))}
          onClose={close}
        />
      )}
    </>
  );
}

function AgentRow({
  agent,
  onEdit,
  onSignIn,
}: {
  agent: AgentInfo;
  onEdit: () => void;
  onSignIn: (method: AgentSignIn) => Promise<void>;
}) {
  const {id, name, state, update, version} = agent;
  const {label, ink} = standing(state);
  const command = joinCommand([agent.command, ...agent.args]);
  const isBusy = state === 'installing' || state === 'checking';
  return (
    <div className="flex min-h-14 items-center gap-3.5 border-t border-line py-3.5 first:border-t-0">
      <AgentTile agent={agent} className="size-5.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.75">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium text-ink">{name}</span>
          <span className={`flex-none text-xs font-medium ${ink}`}>
            {label}
          </span>
        </div>
        {state === 'failed' ? (
          <span className="wrap-anywhere whitespace-pre-wrap text-ink-3">
            {agent.error}
          </span>
        ) : version ? (
          <span className="line-clamp-2 text-ink-3">{agent.description}</span>
        ) : (
          <span
            className="truncate font-mono text-sm text-ink-3"
            title={command}
          >
            {command}
          </span>
        )}
      </div>
      <div className="flex flex-none items-center gap-1.5">
        {state === 'needs-auth' ? (
          <SignInButton agent={agent} onPick={onSignIn} />
        ) : isBusy ? null : update ? (
          <button
            type="button"
            className={BUTTON}
            onClick={() => void attempt(() => trivium.installAgent(id))}
          >
            {t('Update to {version}', {version: update})}
          </button>
        ) : (
          state === 'failed' && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => void attempt(() => trivium.checkAgent(id))}
            >
              {t('Try again')}
            </button>
          )
        )}
        <button
          type="button"
          className={QUIET}
          aria-label={t('Edit {name}', {name})}
          onClick={onEdit}
        >
          {t('Edit')}
        </button>
      </div>
    </div>
  );
}

/** What is open over the page: adding an agent, changing one, or signing in to one in a terminal. */
type Shown =
  | {type: 'add'}
  | {type: 'edit'; id: string}
  | {type: 'sign-in'; id: string; method: string};

/** The agents other than pi in Settings → Agent. They are added here, and then picked with a model. */
export function AgentsGroup({Frame}: {Frame: GroupFrame}) {
  const agents = useStore(s => s.agents);
  const [shown, setShown] = useState<Shown>();
  const close = useCallback(() => setShown(undefined), []);
  const agent =
    shown && shown.type !== 'add'
      ? agents.find(other => other.id === shown.id)
      : undefined;

  const signIn = async (id: string, method: AgentSignIn) => {
    if (method.terminal) {
      setShown({type: 'sign-in', id, method: method.id});
      return;
    }
    await attempt(() => trivium.signInAgent(id, method.id));
  };
  const remove = async ({id, name}: AgentInfo) => {
    close();
    const isSure = await askConfirm({
      title: t('Remove {name}?', {name}),
      message: t(
        'Its sessions stay here to read. To go on with one, add the agent again.',
      ),
      confirmLabel: t('Remove'),
    });
    if (!isSure) {
      setShown({type: 'edit', id});
      return;
    }
    await attempt(async () => {
      await trivium.removeAgent(id);
      // New sessions no longer start on it, if they did.
      showSettings(await trivium.getSettings());
    });
  };
  return (
    <Frame
      title={t('Other agents')}
      description={t(
        "Run sessions with any agent that supports the Agent Client Protocol (ACP). Each uses its own sign-in, tools and permissions, so Trivium's rules, such as blocking .env files, don't apply.",
      )}
      aside={
        <button
          type="button"
          className={BUTTON}
          onClick={() => setShown({type: 'add'})}
        >
          <PlusIcon size={14} />
          {t('Add agent')}
        </button>
      }
    >
      {agents.map(each => (
        <AgentRow
          key={each.id}
          agent={each}
          onEdit={() => setShown({type: 'edit', id: each.id})}
          onSignIn={method => signIn(each.id, method)}
        />
      ))}
      {!agents.length && (
        <p className="m-0 py-4 text-ink-3">{t('No other agents yet.')}</p>
      )}
      {shown?.type === 'add' && <AddAgentDialog onClose={close} />}
      {shown?.type === 'edit' && agent && (
        <EditAgentDialog
          agent={agent}
          onClose={close}
          onRemove={() => void remove(agent)}
        />
      )}
      {shown?.type === 'sign-in' && agent && (
        <AgentSignInDialog
          agent={agent}
          method={shown.method}
          onClose={isDone => {
            close();
            // The user may have closed it once signed in, with the program still there.
            if (!isDone) {
              void attempt(() => trivium.checkAgent(agent.id));
            }
          }}
        />
      )}
    </Frame>
  );
}
