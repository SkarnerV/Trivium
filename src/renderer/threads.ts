import type {SessionSummary} from '../shared/protocol.ts';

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
  active: SessionSummary[];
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
 * The sessions of the thread inbox. Active ones keep their places while they work: pinned first, then the newest,
 * where one that was settled counts from when it came back. Settled ones start with the latest.
 */
export function threadList(
  sessions: SessionSummary[],
  marks: Record<string, ThreadMark>,
  pinned: Record<string, boolean>,
  now: number,
): ThreadList {
  const active: SessionSummary[] = [];
  const settled: SettledThread[] = [];
  for (const session of sessions) {
    if (session.archived) {
      continue;
    }
    const at = pinned[session.path]
      ? undefined
      : settledAt(session, marks[session.path], now);
    if (at === undefined) {
      active.push(session);
    } else {
      settled.push({session, at});
    }
  }
  const since = ({path, created}: SessionSummary) =>
    Math.max(created, marks[path]?.at ?? 0);
  active.sort(
    (a, b) =>
      Number(pinned[b.path] ?? false) - Number(pinned[a.path] ?? false) ||
      since(b) - since(a),
  );
  settled.sort((a, b) => b.at - a.at);
  return {active, settled};
}

/** Where to go when an active session leaves the list: the one below it, or the first after the last. */
export function nextThread(
  active: SessionSummary[],
  path: string,
): string | undefined {
  const index = active.findIndex(session => session.path === path);
  return [...active.slice(index + 1), ...active.slice(0, index)].at(0)?.path;
}
