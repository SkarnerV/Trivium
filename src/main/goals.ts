import {readFileSync} from 'node:fs';
import {rename, writeFile} from 'node:fs/promises';
import type {
  AgentActivityOutcome,
  AgentBeforeSettleEvent,
  BoundaryResult,
  EventBus,
  ExtensionAPI,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';
import {
  GOAL_CONTINUATIONS,
  GOAL_TOOL,
  type GoalReason,
  type GoalWaiting,
  isSessionGoal,
  type SessionGoal,
} from '../shared/goals.ts';

/** The hidden message a continuation begins with. pi saves it and hands it to the model as a user message. */
export const GOAL_MESSAGE = 'trivium-goal';

/** Why an active goal does not go on by itself when a run ends. "queued": messages of the user's go first. */
export type GoalHold = GoalWaiting | 'queued';

export function pausedGoal(
  goal: SessionGoal,
  reason: GoalReason,
  note?: string,
): SessionGoal {
  const {text, continuations} = goal;
  return {
    text,
    status: 'paused',
    reason,
    ...(note ? {note} : {}),
    continuations,
  };
}

/** What each run is told of the goal. Without one the prompt stays as it is. */
export function goalPrompt(
  systemPrompt: string,
  goal: SessionGoal | undefined,
  planning: boolean,
): string {
  if (!goal) {
    return systemPrompt;
  }
  if (goal.status === 'complete') {
    return `${systemPrompt}\n\nThe session goal the user set earlier is complete; do not take it up again unless they ask: ${goal.text}`;
  }
  if (goal.status === 'paused') {
    return `${systemPrompt}\n\nThe user set a session goal, which is paused. Do what they ask now, and do not take the goal up again on your own: ${goal.text}`;
  }
  if (planning) {
    return `${systemPrompt}\n\nThe user set a session goal, which waits while Plan mode is on. Plan with it in mind: ${goal.text}`;
  }
  return `${systemPrompt}

The user set this goal for the session:
<session_goal>
${goal.text}
</session_goal>
Keep working until it is reached and you have checked that it is. Then call ${GOAL_TOOL} with status "complete" and say in a sentence what was done. If you can't go on without the user, such as for a decision or access only they can give, call it with status "blocked" and say what you need.
If you end your turn without either, Trivium asks you to go on, at most ${GOAL_CONTINUATIONS} times in a row. It does not while subagents or background commands of yours are still at work: end your turn to wait for those.`;
}

/**
 * The message a continuation begins with. It stays in the conversation once the goal has changed or gone, so it points
 * at the goal in the system prompt, and repeats it only for a run that was not told of it.
 */
export function nudgeText(count: number, objective?: string): string {
  const start = `[Trivium] Automatic continuation ${count} of ${GOAL_CONTINUATIONS}.`;
  const end = `When it is reached, or you can't go on without the user, call ${GOAL_TOOL} with status "complete" or "blocked".`;
  return objective === undefined
    ? `${start} Keep working toward the session goal in your instructions. ${end} If your instructions hold no session goal, ignore this message.`
    : `${start} The session goal is now the one below, in place of any earlier one. Keep working toward it. ${end}\n<session_goal>\n${objective}\n</session_goal>`;
}

/** What becomes of a goal as a run ends, and the message to go on with, if it does. Undefined leaves both alone. */
export function settleGoal(
  goal: SessionGoal,
  run: {
    outcome: AgentActivityOutcome;
    /** Another extension already has the run go on. */
    continuing: boolean;
    hold: GoalHold | undefined;
    /** The goal the model was last told of. */
    told: string | undefined;
  },
): {goal: SessionGoal; nudge?: string} | undefined {
  if (goal.status !== 'active' || run.outcome === 'aborted') {
    return undefined;
  }
  if (run.outcome === 'error') {
    return {goal: pausedGoal(goal, 'error')};
  }
  if (run.continuing || run.hold) {
    return undefined;
  }
  if (goal.continuations >= GOAL_CONTINUATIONS) {
    return {goal: pausedGoal(goal, 'limit')};
  }
  const continuations = goal.continuations + 1;
  return {
    goal: {...goal, continuations},
    nudge: nudgeText(
      continuations,
      run.told === goal.text ? undefined : goal.text,
    ),
  };
}

/**
 * Whether another extension's workflow has the session to itself, as Plan mode does while it plans and while its plan
 * waits for the user. Asked over the event bus with the protocol it documents ("Workflow coexistence" in the
 * @narumitw/pi-plan-mode README): whoever holds the group sets `busy` before emit() returns.
 */
export function workflowHeld(events: EventBus, session: object): boolean {
  const attempt = {session, group: 'agent-workflow', busy: false};
  events.emit('workflow:mutex:v1', attempt);
  return attempt.busy;
}

/** What the goal extension reaches in the host, for one session. */
export interface GoalControl {
  get(): SessionGoal | undefined;
  set(goal: SessionGoal): void;
  hold(): GoalHold | undefined;
}

const parameters = Type.Object({
  status: Type.Union([Type.Literal('complete'), Type.Literal('blocked')], {
    description:
      'complete: the goal is reached and checked. blocked: only the user can clear the way.',
  }),
  summary: Type.String({
    description:
      'One sentence for the user: what was done, or what you need from them.',
  }),
});

/**
 * Tells each run of the goal, lets the agent finish it, and has a run that ends early go on. pi asks as a run is about
 * to settle, so a continuation is part of the same run: the transcript, the queue and notifications see one.
 *
 * A session without an active goal is left as it was: no tool, and no handler at the end of its runs, for which pi
 * would build the whole context again.
 */
export function goalExtension(control: GoalControl): {
  factory: (pi: ExtensionAPI) => void;
  /** The host calls this whenever the goal changed. */
  changed: () => void;
} {
  let api: ExtensionAPI | undefined;
  /** The goal the model was last told of. A user can change it at any time; what the agent says is about this one. */
  let told: string | undefined;
  let offered = false;
  let unsubscribe: (() => void) | undefined;

  const active = () => {
    const goal = control.get();
    return goal?.status === 'active' ? goal : undefined;
  };

  const tool: ToolDefinition<typeof parameters> = {
    name: GOAL_TOOL,
    label: 'Goal',
    description:
      "Ends work on the session goal: complete once it is reached and checked, blocked when only the user can clear the way. Don't call it for progress.",
    promptSnippet: `${GOAL_TOOL}: mark the session goal complete or blocked`,
    parameters,
    execute(_id, {status, summary}) {
      const goal = control.get();
      if (!goal) {
        throw new Error(
          'The user cleared the session goal. Nothing was marked. Finish what you are doing and end your turn.',
        );
      }
      if (goal.status === 'complete') {
        throw new Error('The session goal is already complete.');
      }
      if (goal.text !== told) {
        throw new Error(
          `The user changed the session goal, so nothing was marked. It is now: ${goal.text}`,
        );
      }
      const note = summary.trim();
      control.set(
        status === 'complete'
          ? {
              text: goal.text,
              status,
              ...(note ? {note} : {}),
              continuations: goal.continuations,
            }
          : pausedGoal(goal, status, note),
      );
      const text =
        status === 'complete'
          ? 'The goal is marked complete. Tell the user briefly what was done, then end your turn.'
          : 'The goal is paused until the user resumes it. Tell them what you need, then end your turn.';
      return Promise.resolve({
        content: [{type: 'text', text}],
        details: undefined,
      });
    },
  };

  /** pi adds a direct tool as it is registered and withdraws one registered again as hidden. */
  const offer = (pi: ExtensionAPI, wanted: boolean) => {
    if (wanted !== offered) {
      offered = wanted;
      pi.registerTool({...tool, exposure: wanted ? 'direct' : 'hidden'});
    }
  };

  const beforeSettle = (
    pi: ExtensionAPI,
    event: AgentBeforeSettleEvent,
  ): BoundaryResult | undefined => {
    const goal = active();
    if (!goal) {
      return undefined;
    }
    const hold = control.hold();
    if (hold === 'plan') {
      // Plan mode refuses the tool, so the model must not see it.
      offer(pi, false);
    }
    const next = settleGoal(goal, {
      outcome: event.outcome,
      continuing: event.continue,
      hold,
      told,
    });
    if (!next) {
      return undefined;
    }
    control.set(next.goal);
    if (next.nudge === undefined) {
      return undefined;
    }
    told = goal.text;
    offer(pi, true);
    return {
      // What is returned replaces what the extensions before this one asked for.
      entries: [
        ...event.entries,
        {
          type: 'custom_message',
          customType: GOAL_MESSAGE,
          content: next.nudge,
          display: false,
        },
      ],
      continue: true,
    };
  };

  return {
    factory: pi => {
      api = pi;
      pi.on('before_agent_start', event => {
        const goal = control.get();
        const planning = goal !== undefined && control.hold() === 'plan';
        const working = goal?.status === 'active' && !planning;
        told = working ? goal.text : undefined;
        offer(pi, working);
        return goal
          ? {systemPrompt: goalPrompt(event.systemPrompt, goal, planning)}
          : undefined;
      });
    },
    changed: () => {
      const pi = api;
      if (!active()) {
        unsubscribe?.();
        unsubscribe = undefined;
      } else if (pi) {
        unsubscribe ??= pi.on('agent_before_settle', event =>
          beforeSettle(pi, event),
        );
      }
    },
  };
}

/** Each session's goal, in a small index beside session-apps.json, like its work mode. */
export class GoalIndex {
  private readonly goals = new Map<string, SessionGoal>();
  private saving = Promise.resolve();
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    try {
      const saved: unknown = JSON.parse(readFileSync(file, 'utf8'));
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [id, goal] of Object.entries(saved)) {
          if (isSessionGoal(goal)) {
            this.goals.set(id, goal);
          }
        }
      }
    } catch {
      /* Missing or damaged, it only loses the goals; the sessions stay in pi's storage. */
    }
  }

  get(id: string): SessionGoal | undefined {
    return this.goals.get(id);
  }

  set(id: string, goal: SessionGoal): Promise<void> {
    this.goals.set(id, goal);
    return this.save();
  }

  async delete(id: string): Promise<void> {
    if (this.goals.delete(id)) {
      await this.save();
    }
  }

  /** Nothing works on the goal of a session that was not loaded, so it waits for the user to resume it. */
  async loaded(id: string): Promise<void> {
    const goal = this.get(id);
    if (goal?.status === 'active') {
      await this.set(id, pausedGoal(goal, 'interrupted'));
    }
  }

  /**
   * A fork gets the goal paused, so that two sessions never work on one at once. A finished one too: the fork leaves
   * from an earlier point, where it may not have been.
   */
  async forked(from: string, to: string): Promise<void> {
    const goal = this.get(from);
    if (goal) {
      await this.set(to, pausedGoal({...goal, continuations: 0}, 'forked'));
    }
  }

  /** As WorkModeIndex.reopened: a session unloaded before it had a file gets a new id when it is opened again. */
  async reopened(id: string, goal: SessionGoal | undefined): Promise<void> {
    if (goal) {
      await this.set(id, goal);
    }
  }

  private save(): Promise<void> {
    const text = JSON.stringify(Object.fromEntries(this.goals), null, 2);
    this.saving = this.saving
      .catch(() => {})
      .then(async () => {
        await writeFile(`${this.file}.tmp`, text, {mode: 0o600});
        await rename(`${this.file}.tmp`, this.file);
      });
    return this.saving;
  }
}
