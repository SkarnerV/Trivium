import type {
  ExtensionAPI,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';
import {
  ADD_AGENT_TOOL,
  type AgentInfo,
  type AgentInput,
  agentModels,
} from '../shared/acp-agents.ts';

/** What the tool reaches in Trivium: the agents in Settings. */
export interface AgentToolHost {
  add(input: Omit<AgentInput, 'defaults'>): Promise<AgentInfo>;
}

/** How many of an agent's models the result names. */
const MODELS_NAMED = 10;

const parameters = Type.Object({
  name: Type.String({
    description:
      "The agent's name, as its makers write it. The name of one added before changes that one.",
  }),
  command: Type.Array(Type.String(), {
    minItems: 1,
    description:
      'The program that starts the agent in ACP mode over stdio, then each of its arguments. It runs without a shell.',
  }),
  env: Type.Optional(
    Type.Record(Type.String(), Type.String(), {
      description:
        'Environment variables the agent needs to start. Never a key, token or password: the user enters those in Settings.',
    }),
  ),
});

/** What the check of an agent found, for the model that added it. Throws when the agent doesn't start. */
function outcome(agent: AgentInfo): string {
  const {name, state, error} = agent;
  switch (state) {
    case 'ready': {
      const models = agentModels(agent).map(model => model.name);
      const more = models.length - MODELS_NAMED;
      return (
        `${name} is in Settings → Agent and starts. Its models: ${models.slice(0, MODELS_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}. ` +
        "It hasn't answered a message yet, and an agent can start without the key or sign-in it needs for that."
      );
    }
    case 'needs-auth':
      return `${name} is in Settings → Agent and starts. The user has to sign in to it there first, with its Sign in button.`;
    case 'failed':
      throw new Error(
        `${name} is in Settings → Agent, but can't start: ${error ?? 'it gave no reason'}\nAdd it again under the same name to change its command.`,
      );
    case 'installing':
    case 'checking':
      return `${name} is in Settings → Agent. It was changed there meanwhile and is being checked again.`;
  }
}

/** Rejects once the user stops the run, as starting an agent can take minutes when it is downloaded first. */
async function unlessStopped<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  let stop = () => {};
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = () => reject(new Error('Stopped by the user.'));
    signal?.addEventListener('abort', stop, {once: true});
  });
  try {
    return await Promise.race([work, stopped]);
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * Trivium's own agent's way to Settings → Agent, for the "Ask Trivium" tab there: it adds an agent by its command and
 * says whether that agent runs. The permission gate shows the user the command first.
 */
export function agentTool(host: AgentToolHost) {
  return (pi: ExtensionAPI) => {
    const tool: ToolDefinition<typeof parameters> = {
      name: ADD_AGENT_TOOL,
      label: 'Add agent',
      description:
        'Adds a coding agent that speaks the Agent Client Protocol (ACP) to Trivium, so the user can run sessions on it, then starts it once and says whether it works. ' +
        "Use it only when the user asks to add an agent. Trivium's settings file can't be edited another way.",
      promptSnippet: `${ADD_AGENT_TOOL}: add an ACP agent to Trivium by its command`,
      parameters,
      executionMode: 'sequential',
      async execute(_id, {name, command, env = {}}, signal) {
        const agent = await unlessStopped(
          host.add({name, command, env}),
          signal,
        );
        return {
          content: [{type: 'text', text: outcome(agent)}],
          details: undefined,
        };
      },
    };
    pi.registerTool(tool);
  };
}
