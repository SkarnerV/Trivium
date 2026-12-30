import {
  type CSSProperties,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type AgentInfo,
  agentModels,
  BUILT_IN_AGENT,
  parseAgentKey,
  type SessionAgent,
  sessionModels,
} from '../../shared/acp-agents.ts';
import type {ModelOption} from '../../shared/protocol.ts';
import {useStore} from '../store.ts';
import {useMenu} from '../hooks.ts';
import {TriviumIcon} from '../icons.tsx';
import {
  Dropdown,
  type DropdownOption,
  menuPlacement,
  OptionList,
} from './Dropdown.tsx';
import {AgentTile} from './PageParts.tsx';
import {t} from '../i18n.tsx';

const EFFORT_LABELS: Record<string, string> = {
  off: 'No thinking',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

/** What a thinking level is called: by the agent that runs the model, or for pi's by Trivium. */
export const effortLabel = (level: string, model: ModelOption | undefined) =>
  model?.levelNames?.[level] ??
  (EFFORT_LABELS[level] ? t(EFFORT_LABELS[level]) : level);

function levelsOf(model: ModelOption | undefined): string[] {
  return model?.reasoning && model.thinkingLevels.length
    ? model.thinkingLevels
    : [];
}

/** The level to keep when switching models: the current one if the new model has it, else its own or a sensible middle. */
export function levelFor(
  model: ModelOption | undefined,
  current: string | undefined,
): string {
  const levels = levelsOf(model);
  if (!levels.length) return 'off';
  if (current && levels.includes(current)) return current;
  if (model?.defaultLevel) {
    return model.defaultLevel;
  }
  return levels.includes('medium') ? 'medium' : levels[levels.length - 1]!;
}

/** The models a session can change to: pi's, or those of the other agent that runs it. */
export function useSessionModels(
  agent: SessionAgent | undefined,
): ModelOption[] {
  const own = useStore(s => s.models);
  const known = useStore(s => s.agents.find(other => other.id === agent?.id));
  return useMemo(
    () => (agent ? sessionModels(agent, known) : own),
    [agent, known, own],
  );
}

export function modelOptions(
  models: ModelOption[],
  value: string | undefined,
  emptyLabel?: string,
): DropdownOption[] {
  const known = models.some(m => m.key === value);
  return [
    ...(emptyLabel !== undefined ? [{value: '', label: emptyLabel}] : []),
    ...(value && !known
      ? [
          {
            value,
            label: t('{model} (unavailable)', {
              model: value.split('/').pop() ?? value,
            }),
          },
        ]
      : []),
    ...models.map(m => ({
      value: m.key,
      label: m.name,
      group: m.provider,
    })),
  ];
}

/**
 * Model and thinking effort as two separate dropdowns, for forms. The effort
 * dropdown only appears for models that can think.
 */
export function ModelSelect({
  value,
  level,
  emptyLabel,
  withAgents = false,
  variant = 'soft',
  align = 'right',
  onChange,
}: {
  value?: string;
  level?: string;
  /** Offers a "no choice" entry with this label, such as "pi's default". */
  emptyLabel?: string;
  /** Offers other agents' models after pi's, for a choice that a new session starts with. */
  withAgents?: boolean;
  variant?: 'ghost' | 'soft';
  align?: 'left' | 'right';
  onChange: (key: string | undefined, level: string) => void;
}) {
  const own = useStore(s => s.models);
  const agents = useStore(s => s.agents);
  const used = parseAgentKey(value)?.agent;
  const others = agents.filter(
    agent => withAgents && (agent.state === 'ready' || agent.id === used),
  );
  const models = [
    ...own,
    ...others.flatMap(agent =>
      agentModels(agent).map(option => ({
        ...option,
        provider: [agent.name, option.provider].filter(Boolean).join(' · '),
      })),
    ),
  ];
  const model = models.find(m => m.key === value);
  const levels = levelsOf(model);
  const effort = levels.includes(level ?? '') ? level! : levelFor(model, level);
  return (
    <div className="model-select">
      <Dropdown
        label={t('Model')}
        value={value ?? ''}
        options={modelOptions(models, value, emptyLabel)}
        variant={variant}
        align={align}
        placeholder={emptyLabel ?? t('Choose a model')}
        onChange={key => {
          const next = models.find(m => m.key === key);
          onChange(key || undefined, levelFor(next, level));
        }}
      />
      {levels.length > 0 && (
        <Dropdown
          label={t('Thinking effort')}
          value={effort}
          options={levels.map(l => ({value: l, label: effortLabel(l, model)}))}
          variant={variant}
          align={align}
          onChange={next => onChange(value, next)}
        />
      )}
    </div>
  );
}

/** What the agent built into Trivium, pi, is called. */

/** Scrolls a long strip to a logo. */
const reveal = (logo: HTMLButtonElement | null): void => {
  logo?.scrollIntoView({block: 'nearest'});
};

/** The agents a session can run on, pi first, each a logo that shows its models. */
function AgentStrip({
  agents,
  shown,
  only,
  onShow,
}: {
  agents: AgentInfo[];
  /** The agent whose models show, by id; pi when unset. */
  shown: string | undefined;
  /** The rest can't be picked now, which `why` tells. */
  only?: {id: string | undefined; why: string};
  onShow: (id: string | undefined) => void;
}) {
  const logo = (name: string, mark: ReactNode, id?: string) => {
    const isShown = id === shown;
    const isOff = only !== undefined && only.id !== id;
    return (
      <button
        key={id ?? BUILT_IN_AGENT}
        ref={isShown ? reveal : undefined}
        type="button"
        aria-label={name}
        title={isOff ? `${name}: ${only.why}` : name}
        aria-pressed={isShown}
        disabled={isOff}
        className={`relative grid h-9 w-full flex-none place-items-center rounded-lg border-0 p-0 text-ink-2 ${isShown ? 'bg-soft' : 'bg-transparent enabled:hover:bg-tab disabled:opacity-40'}`}
        onClick={() => onShow(id)}
      >
        {mark}
        {isShown && (
          <span
            className="absolute inset-y-2 -right-1 w-0.75 rounded-l-sm bg-accent"
            aria-hidden="true"
          />
        )}
      </button>
    );
  };
  return (
    <div
      role="group"
      aria-label={t('Agent')}
      className="absolute inset-y-0 left-0 flex w-11.25 flex-col gap-1 overflow-y-auto rounded-l-xl border-r border-line bg-tray p-1"
    >
      {logo(BUILT_IN_AGENT, <TriviumIcon size={20} />)}
      {agents.map(agent =>
        logo(
          agent.name,
          <AgentTile agent={agent} className="size-5" />,
          agent.id,
        ),
      )}
    </div>
  );
}

/**
 * Search models and adjust the active model's thinking effort in one menu. Once another agent is ready, the agent is
 * picked here too, with the model. In a session that has begun, that one takes over from the next message on.
 */
export function ModelMenu({
  value,
  level,
  agent,
  busy = false,
  onChange,
}: {
  value?: string;
  level?: string;
  /** The other agent that runs the session, whose models are those it has there. */
  agent?: SessionAgent;
  /** A run is going, in the middle of which no other agent can take over. */
  busy?: boolean;
  onChange: (key: string, level: string) => void;
}) {
  const own = useSessionModels(agent);
  const builtIn = useStore(s => s.models);
  const agents = useStore(s => s.agents);
  const used = agent?.id ?? parseAgentKey(value)?.agent;
  const known = agents.find(other => other.id === used);
  const user = known ?? agent;
  const ready = agents.filter(
    other => other.state === 'ready' || (agent && other.id === used),
  );
  const [picked, setPicked] = useState<string>();
  const showsUsed = picked === used;
  const shown = ready.find(other => other.id === picked);
  const models =
    agent && showsUsed ? own : shown ? agentModels(shown) : builtIn;
  const model = (known && !agent ? agentModels(known) : own).find(
    m => m.key === value,
  );
  const levels = levelsOf(model);
  const effort = levels.includes(level ?? '') ? level! : levelFor(model, level);
  const {open, setOpen, root} = useMenu();
  const [placement, setPlacement] = useState<'up' | 'down'>('up');
  const trigger = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const name =
    model?.name ?? (value ? value.split('/').pop()! : t('Choose a model'));
  // The logo that shows the agent says nothing to a screen reader.
  const spoken = user && user.name !== name ? `${name} (${user.name})` : name;

  const show = () => {
    setPlacement(menuPlacement(trigger.current));
    setPicked(used);
    setOpen(true);
  };

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) {
      trigger.current?.focus();
    }
  };

  const chooseModel = (key: string) => {
    if (key !== value) {
      const next = models.find(m => m.key === key);
      onChange(key, levelFor(next, level));
    }
    close();
  };

  const index = Math.max(0, levels.indexOf(effort));
  const last = levels.length - 1;
  const names = levels.map(l => effortLabel(l, model));
  const from = shown ?? (showsUsed ? agent : undefined);
  return (
    <div ref={root} className={`dd dd-ghost model-menu${open ? ' open' : ''}`}>
      <button
        ref={trigger}
        type="button"
        className="dd-trigger min-h-7 gap-1.5 text-base text-ink hover:bg-tray aria-expanded:bg-tray"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          levels.length
            ? t('Model: {model}, thinking: {effort}', {
                model: spoken,
                effort: names[index] ?? '',
              })
            : t('Model: {model}', {model: spoken})
        }
        title={t('Model and thinking effort')}
        onClick={() => (open ? close() : show())}
      >
        {user && <AgentTile agent={user} className="size-3.75" />}
        <span className="dd-value">{name}</span>
        {levels.length > 0 && (
          <span className="text-muted @max-sm:hidden">
            {effort === 'off' && !user ? t('Off') : names[index]}
          </span>
        )}
      </button>
      {open && (
        <div
          className={`dd-menu right ${ready.length ? 'h-80 w-87 max-w-none justify-between pl-12.25 @max-sm:w-71' : 'max-h-80 w-76 @max-sm:w-60'} ${placement}`}
          role="dialog"
          aria-label={t('Model and thinking effort')}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (
              event.key === 'Escape' ||
              (event.key === 'Enter' && event.target === slider.current)
            ) {
              event.preventDefault();
              close();
            }
          }}
        >
          {ready.length > 0 && (
            <AgentStrip
              agents={ready}
              shown={picked}
              only={
                busy
                  ? {
                      id: used,
                      why: t('wait for the run to finish, or stop it'),
                    }
                  : undefined
              }
              onShow={setPicked}
            />
          )}
          <OptionList
            key={picked}
            value={value ?? ''}
            options={modelOptions(models, showsUsed ? value : undefined)}
            label={t('Model')}
            searchThreshold={1}
            searchLabel={
              from
                ? t('Search {agent} models', {agent: from.name})
                : t('Search models or providers')
            }
            closeOnTab={false}
            onChoose={option => chooseModel(option.value)}
            onClose={close}
          />
          {levels.length > 0 && showsUsed && (
            <div className="mm-effort-pane">
              <div className="flex w-full justify-between text-sm text-muted">
                {t('Thinking effort')}
                <span className="font-medium text-accent-text">
                  {names[index]}
                </span>
              </div>
              <div
                className="mm-scale"
                style={{'--mm-fill': last ? index / last : 0} as CSSProperties}
              >
                <div className="mm-ticks" aria-hidden="true">
                  {levels.map((l, i) => (
                    <span key={l} className={i <= index ? 'on' : ''} />
                  ))}
                </div>
                <input
                  ref={slider}
                  type="range"
                  min={0}
                  max={last}
                  step={1}
                  value={index}
                  aria-label={t('Thinking effort')}
                  aria-valuetext={names[index]}
                  onChange={event =>
                    onChange(value!, levels[Number(event.target.value)]!)
                  }
                />
              </div>
              <div className="mm-ends" aria-hidden="true">
                <span>{names[0]}</span>
                <span>{names[last]}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
