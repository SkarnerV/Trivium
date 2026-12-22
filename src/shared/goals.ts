/** What the user set a session to work toward. Trivium keeps it going when a run ends early; see src/main/goals.ts. */
export interface SessionGoal {
  text: string;
  status: 'active' | 'paused' | 'complete';
  /** Why it is paused. */
  reason?: GoalReason;
  /** What the agent said when it finished the goal or got stuck, or the error that paused it. */
  note?: string;
  /** How often Trivium has continued it by itself since the user last had a say. */
  continuations: number;
}

export const GOAL_REASONS = [
  'user',
  'stopped',
  'limit',
  'blocked',
  'error',
  'interrupted',
  'forked',
] as const;

export type GoalReason = (typeof GOAL_REASONS)[number];

/** What an active goal waits for while nothing works on it. */
export type GoalWaiting = 'background' | 'plan';

export type GoalUpdate =
  | {action: 'set'; text: string}
  | {action: 'pause'}
  | {action: 'resume'}
  | {action: 'clear'};

/**
 * How often in a row a goal goes on by itself after the agent ended its turn. It limits neither model requests nor
 * tool calls: one continuation can hold many of both.
 */
export const GOAL_CONTINUATIONS = 5;

/** The tool the agent marks a goal complete or blocked with. */
export const GOAL_TOOL = 'update_goal';

/** Whether a message is /goal, which is handled at once rather than queued. */
export const isGoalCommand = (text: string): boolean =>
  /^\/goal(?:\s|$)/.test(text);

export function isSessionGoal(value: unknown): value is SessionGoal {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const {
    text,
    status,
    reason,
    note,
    continuations,
  }: Partial<Record<keyof SessionGoal, unknown>> = value;
  return (
    typeof text === 'string' &&
    text.trim() !== '' &&
    (status === 'active' || status === 'paused' || status === 'complete') &&
    (reason === undefined || GOAL_REASONS.some(each => each === reason)) &&
    (note === undefined || typeof note === 'string') &&
    Number.isInteger(continuations)
  );
}
