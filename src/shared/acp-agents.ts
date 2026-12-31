import type {ModelOption} from './protocol.ts';

/**
 * Agents other than pi, which run sessions over the Agent Client Protocol (ACP). The user adds each one, from the ACP
 * Registry or by a command, and it says itself what it can do, so nothing here is about any one of them.
 */

/** The ACP Registry's list of agents. */
export const REGISTRY_URL =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';

/** What the agent that ships with Trivium, pi, is called beside the others. */
export const BUILT_IN_AGENT = 'Trivium';

/** The tool with which Trivium's own agent adds another, in a chat. */
export const ADD_AGENT_TOOL = 'add_agent';

/** The tool with which pi's main agent gives another agent a task. */
export const AGENT_TASK_TOOL = 'agent_task';
/** The tool with which it looks at the tasks that go on in the background, or stops one. */
export const AGENT_TASK_STATUS_TOOL = 'agent_task_status';

/** One value of an option, such as a model. */
export interface AgentChoice {
  value: string;
  name: string;
  description?: string;
  /** The heading the agent lists it under, such as a model's provider. */
  group?: string;
}

/** Something an agent lets people choose for a session. */
export interface AgentOption {
  id: string;
  name: string;
  description?: string;
  /** What ACP says it is for. "model", "thought_level" and "mode" have controls of their own; the rest show in Edit. */
  category?: string;
  value: string;
  choices: AgentChoice[];
}

/** The id of the option made of an agent's session modes, which ACP lists and sets apart from its options. */
export const SESSION_MODES = 'session/set_mode';

/** A way to sign in that an agent offers. */
export interface AgentSignIn {
  id: string;
  name: string;
  /** Runs the agent in a terminal, with these added to its command. Without it, the agent signs in by itself, usually in the browser. */
  terminal?: {args: string[]; env: Record<string, string>};
}

/** An agent as settings.json keeps it. */
export interface AgentConfig {
  /** Its id in the ACP Registry, or "custom." and a slug of its name for one added by command. */
  id: string;
  name: string;
  description?: string;
  /** The version installed, for one from the registry. */
  version?: string;
  command: string;
  args: string[];
  /** Variables the registry sets for it. */
  registryEnv?: Record<string, string>;
  /** The user's own variables, each a value, ${NAME} or !command. */
  env: Record<string, string>;
  /** What new sessions start with, by option id. The agent decides the rest. */
  defaults: Record<string, string>;
  /** How the last check went; unset until one has ended. */
  state?: 'ready' | 'needs-auth' | 'failed';
  error?: string;
  /** What it said of itself when it last started, to show before it starts again. */
  signIn: AgentSignIn[];
  options: AgentOption[];
  /** The thinking levels of each model used so far, which can differ, by the model's id; null for one without any. */
  levels: Record<string, AgentOption | null>;
  /** It takes images in a message. */
  images: boolean;
  /** Sessions on pi may give it tasks. That sends it what they say of the project, so it is off until the user allows it. */
  tasks?: boolean;
}

/** An agent as Settings and the model menu show it. */
export interface AgentInfo extends Omit<AgentConfig, 'state'> {
  state: 'installing' | 'checking' | NonNullable<AgentConfig['state']>;
  /** The newer version the registry has. */
  update?: string;
  /** Its logo as SVG text, drawn in currentColor. */
  logo?: string;
}

/** What the form for adding or editing an agent sends. Name and command count only for one added by command. */
export interface AgentInput {
  name: string;
  /** The program and its arguments. */
  command: string[];
  env: Record<string, string>;
  defaults: Record<string, string>;
  /** Left as it was when unset. */
  tasks?: boolean;
}

/** An agent in the ACP Registry that this computer can run. */
export interface RegistryAgent {
  id: string;
  name: string;
  description: string;
  logo?: string;
}

/** The agent that runs a session, with the options that session has. */
export interface SessionAgent {
  id: string;
  name: string;
  options: AgentOption[];
}

const KEY = /^agent:([^/]+)\/(.*)$/s;

/** A model's key: the agent that runs it, then the agent's own id for it. */
export const agentModelKey = (agent: string, model: string): string =>
  `agent:${agent}/${model}`;

/** The agent and the model a key names, or undefined for one of pi's models, whose providers have no colon. */
export function parseAgentKey(
  key: string | undefined,
): {agent: string; model: string} | undefined {
  const match = key === undefined ? null : KEY.exec(key);
  return match ? {agent: match[1] ?? '', model: match[2] ?? ''} : undefined;
}

/** The option of one of the kinds that have a control of their own in the message box. */
export const optionFor = (
  options: AgentOption[],
  category: 'model' | 'thought_level' | 'mode',
): AgentOption | undefined =>
  options.find(option => option.category === category);

/** An agent's models as the model menu lists them. One that offers no choice has a single entry, named after it. */
export function agentModels(
  agent: Pick<AgentConfig, 'id' | 'name' | 'options' | 'levels' | 'images'>,
): ModelOption[] {
  const usual = optionFor(agent.options, 'thought_level');
  const models: AgentChoice[] = optionFor(agent.options, 'model')?.choices ?? [
    {value: '', name: agent.name},
  ];
  return models.map(model => {
    const thinking = Object.hasOwn(agent.levels, model.value)
      ? agent.levels[model.value]
      : usual;
    const levels = thinking?.choices ?? [];
    return {
      key: agentModelKey(agent.id, model.value),
      agent: agent.id,
      provider: model.group ?? '',
      id: model.value,
      name: model.name,
      reasoning: levels.length > 0,
      thinkingLevels: levels.map(level => level.value),
      levelNames: Object.fromEntries(
        levels.map(level => [level.value, level.name]),
      ),
      defaultLevel: thinking?.value,
      images: agent.images,
    };
  });
}

/** The models a session can change to: its agent's own, with the thinking levels it has now for the one in use. */
export function sessionModels(
  agent: SessionAgent,
  known: Pick<AgentConfig, 'levels' | 'images'> | undefined,
): ModelOption[] {
  const now = optionFor(agent.options, 'model')?.value ?? '';
  return agentModels({
    ...agent,
    levels: {
      ...known?.levels,
      [now]: optionFor(agent.options, 'thought_level') ?? null,
    },
    images: known?.images ?? false,
  });
}
