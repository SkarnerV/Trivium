import {agentSteps} from '../shared/agent-counts.ts';
import type {Run, SubagentChild} from '../shared/protocol.ts';

/** A subagent whose own session can be opened: its session file, and enough to title it before it loads. */
export interface SubagentTarget {
  file: string;
  agent: string;
  label?: string;
  task: string;
}

/** A subagent of the session, and whether it was started to run in the background. */
export interface SessionSubagent {
  /** The same for as long as the session shows it. */
  key: string;
  child: SubagentChild;
  background: boolean;
}

/** The session's subagents as the control center lists them. */
export interface SessionSubagents {
  /** Those started since the user's last message, then earlier ones that still work in the background. */
  now: SessionSubagent[];
  /** The others, the latest run first. */
  earlier: SessionSubagent[];
  /** How many are at work: not those that wait to start, or for the main agent's answer. */
  working: number;
}

/**
 * Every subagent the session started. A background child's step ends at launch; how it ended comes from its result,
 * or from the host's read of its run.
 */
export function sessionSubagents(runs: Run[]): SessionSubagents {
  const resolved = new Map(agentSteps(runs).map(step => [step.id, step]));
  const list: SessionSubagents = {now: [], earlier: [], working: 0};
  // A run that a background result started goes on with what the user asked for.
  const asked = runs.findLastIndex(run => !run.notice);
  for (const [at, run] of [...runs.entries()].toReversed()) {
    for (const step of run.steps) {
      if (!step.subagent) {
        continue;
      }
      const background = Boolean(step.subagent.background);
      const shown = resolved.get(step.id) ?? step;
      const {children} = shown.subagent ?? step.subagent;
      for (const [index, reported] of children.entries()) {
        // Nothing has said a background child ended, so it is still working on its own.
        const child: SubagentChild =
          background && shown === step
            ? {...reported, status: 'running'}
            : reported;
        // Children of a call that failed never started, whatever they last said.
        const live =
          step.status !== 'error' &&
          (child.status === 'running' || child.status === 'pending');
        if (live && child.status === 'running' && !child.waitingOn) {
          list.working += 1;
        }
        (live || at >= asked ? list.now : list.earlier).push({
          key: `${step.id}:${index}`,
          child,
          background,
        });
      }
    }
  }
  return list;
}

/** Background children, and those their calls left running, by session file, with how they did as their results reported it. */
export function backgroundSubagents(
  runs: Run[],
): ReadonlyMap<string, SubagentChild> {
  const {now, earlier} = sessionSubagents(runs);
  return new Map(
    [...now, ...earlier].flatMap(({child, background}) =>
      child.sessionFile && (background || child.detached)
        ? [[child.sessionFile, child] as const]
        : [],
    ),
  );
}
