import {t} from '../shared/i18n.ts';
import type {AppId, DialogRequest, SessionSummary} from '../shared/protocol.ts';
import {baseName} from './format.ts';

export interface WorkspaceGroup {
  cwd: string;
  name: string;
  /** Conversations started without a project. */
  chat: boolean;
  sessions: SessionSummary[];
}

/** What the folder a session ran in is called in a list. */
export function workspaceName({
  chat,
  cwd,
}: Pick<SessionSummary, 'chat' | 'cwd'>): string {
  return chat ? t('Chats') : baseName(cwd) || t('No project');
}

/** Sessions by the folder they ran in. Workspaces come in the order their first session does, and sessions keep theirs. */
export function byWorkspace(sessions: SessionSummary[]): WorkspaceGroup[] {
  const groups = new Map<string, WorkspaceGroup>();
  for (const session of sessions) {
    let group = groups.get(session.cwd);
    if (!group) {
      group = {
        cwd: session.cwd,
        name: workspaceName(session),
        chat: session.chat,
        sessions: [],
      };
      groups.set(session.cwd, group);
    }
    group.sessions.push(session);
  }
  return [...groups.values()];
}

/** The sessions with something going on: those waiting for the user's answer, and the others that are running. */
export function activeSessions(
  sessions: SessionSummary[],
  dialogs: DialogRequest[],
  app: AppId,
): {waiting: SessionSummary[]; running: SessionSummary[]} {
  const asking = new Set(dialogs.map(dialog => dialog.sessionPath));
  const mine = sessions.filter(
    session => session.app === app && !session.archived,
  );
  return {
    waiting: mine.filter(session => asking.has(session.path)),
    running: mine.filter(
      session => session.running && !asking.has(session.path),
    ),
  };
}
