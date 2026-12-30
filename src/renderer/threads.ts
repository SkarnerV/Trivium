import type {DialogRequest, SessionSummary} from '../shared/protocol.ts';

/** What was last said of a session in the thread inbox, done with or not after all, and when. */
export interface ThreadMark {
  settled: boolean;
  at: number;
}

/** A session settled in the thread inbox, and since when. */
export interface SettledThread {
  session: SessionSummary;
  at: number;
}

export interface ThreadList {
  /** The unfinished ones that are the user's turn: finished, asking something or not started yet. */
  active: SessionSummary[];
  /** The unfinished ones whose agent is at work, which need nothing from the user until it is done. */
  working: SessionSummary[];
  settled: SettledThread[];
}

/** After this many days without a message a session settles by itself. */
export const IDLE_DAYS = 7;

const DAY_MS = 24 * 60 * 60_000;

/** Work under way and a question for the user keep a session active. */
const isBusy = ({running, needsYou}: SessionSummary) =>
  running || needsYou === true;

/** Whether the user can settle a session. One without a message yet is new for as long as it is open. */
export function canSettle(session: SessionSummary): boolean {
  return !isBusy(session) && session.messageCount > 0;
}

/**
 * Since when a session is settled, or undefined while it is active. It is read from the session's latest message, so
 * whatever adds one brings the session back, the user or not.
 */
function settledAt(
  session: SessionSummary,
  mark: ThreadMark | undefined,
  now: number,
): number | undefined {
  if (isBusy(session)) {
    return undefined;
  }
  if (mark?.settled && mark.at >= session.modified) {
    return mark.at;
  }
  const last = Math.max(session.modified, mark?.at ?? 0);
  return now - last >= IDLE_DAYS * DAY_MS ? last : undefined;
}

/**
 * The sessions of the thread inbox. One leaves the active ones while its agent works, and comes back first once it is
 * done, as they start with the latest message, or the latest to be brought back. Before those come pinned ones, and
 * before all of them the ones that ask something: `asking` has those a question is on screen for, as the list of
 * sessions hears of it later. Settled ones start with the latest.
 */
export function threadList(
  sessions: SessionSummary[],
  marks: Record<string, ThreadMark>,
  pinned: Record<string, boolean>,
  asking: ReadonlySet<string>,
  now: number,
): ThreadList {
  const asks = ({path, needsYou}: SessionSummary) =>
    needsYou === true || asking.has(path);
  const active: SessionSummary[] = [];
  const working: SessionSummary[] = [];
  const settled: SettledThread[] = [];
  for (const session of sessions) {
    if (session.archived) {
      continue;
    }
    const at =
      pinned[session.path] || asks(session)
        ? undefined
        : settledAt(session, marks[session.path], now);
    if (at === undefined) {
      (session.running && !asks(session) ? working : active).push(session);
    } else {
      settled.push({session, at});
    }
  }
  const isPinned = ({path}: SessionSummary) => Number(pinned[path] ?? false);
  const latest = ({path, modified}: SessionSummary) =>
    Math.max(modified, marks[path]?.at ?? 0);
  active.sort(
    (a, b) =>
      Number(asks(b)) - Number(asks(a)) ||
      isPinned(b) - isPinned(a) ||
      latest(b) - latest(a),
  );
  // Messages arrive while they work, so these go by when they were started, and keep their places.
  working.sort((a, b) => isPinned(b) - isPinned(a) || b.created - a.created);
  settled.sort((a, b) => b.at - a.at);
  return {active, working, settled};
}

/**
 * Where to go when an active session leaves the list: the one below it, or the first after the last. One at work has
 * nothing for the user yet, so it comes only when there is no other.
 */
export function nextThread(
  {active, working}: Pick<ThreadList, 'active' | 'working'>,
  path: string,
): string | undefined {
  const index = active.findIndex(session => session.path === path);
  return [...active.slice(index + 1), ...active.slice(0, index), ...working].at(
    0,
  )?.path;
}

/** The sessions with a question for the user on screen. */
export const askingPaths = (
  dialogs: readonly DialogRequest[],
): ReadonlySet<string> => new Set(dialogs.map(dialog => dialog.sessionPath));
