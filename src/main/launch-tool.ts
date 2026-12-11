import type {
  ExtensionAPI,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';

/** What the launch tool reaches in Trivium: the Launch button's manager, for one session. */
export interface LaunchToolHost {
  request(
    path: string,
    label: string,
    options: {restart?: boolean; signal?: AbortSignal},
  ): Promise<string>;
  stopApp(path: string, label: string): Promise<string>;
  status(path: string): Promise<string>;
}

const parameters = Type.Object({
  action: Type.Union(
    [
      Type.Literal('start'),
      Type.Literal('restart'),
      Type.Literal('stop'),
      Type.Literal('status'),
    ],
    {
      description:
        'start or restart a task, stop its app, or list the tasks and what is running.',
    },
  ),
  task: Type.Optional(
    Type.String({
      description:
        "The task's label in .vscode/tasks.json. Needed for start, restart and stop.",
    }),
  ),
});

/**
 * The agent's way to the Launch button: it starts, restarts or stops the app with the same tasks as the button,
 * without the button's confirmation. Whether the user is asked first is the permission gate's call, as for a command.
 */
export function launchTool(
  host: () => LaunchToolHost | undefined,
  sessionPath: () => string,
) {
  return (pi: ExtensionAPI) => {
    const tool: ToolDefinition<typeof parameters> = {
      name: 'launch',
      label: 'Launch',
      description:
        "Starts, restarts or stops the user's app the way the Launch button does: a shell task from .vscode/tasks.json, after the docker-compose task it depends on is healthy. " +
        "Use it whenever the app needs to run: when the user asks, or to check a change works. Don't ask the user to press Launch; start it yourself. " +
        'Start and restart run at once, unless the permission mode asks the user first. ' +
        'Returns how it went: running with its address and latest output, or the exit code and the last output when it failed. ' +
        'Stop ends the app only; its Docker services keep running for the next launch.',
      promptSnippet:
        "launch: start, restart or stop the user's app from .vscode/tasks.json",
      parameters,
      executionMode: 'sequential',
      async execute(_id, params, signal) {
        const launcher = host();
        if (!launcher) {
          throw new Error("Launch isn't available here.");
        }
        const path = sessionPath();
        let text: string;
        if (params.action === 'status') {
          text = await launcher.status(path);
        } else {
          const task = params.task?.trim();
          if (!task) {
            throw new Error(
              `Say which task to ${params.action}. Use action status to list them.`,
            );
          }
          if (params.action === 'stop') {
            text = await launcher.stopApp(path, task);
          } else {
            text = await launcher.request(path, task, {
              restart: params.action === 'restart',
              signal,
            });
          }
        }
        return {content: [{type: 'text', text}], details: undefined};
      },
    };
    pi.registerTool(tool as ToolDefinition<any, any>);
  };
}
