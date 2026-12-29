import {ADD_AGENT_TOOL, REGISTRY_URL} from '../shared/acp-agents.ts';
import {t} from '../shared/i18n.ts';

/**
 * The message that has Trivium's own agent add another, from whatever the user knows about that one: a name, a link, an
 * install command or a folder. It is sent as the user's, so it reads as theirs and is in their language.
 */
export function addAgentPrompt(about: string): string {
  return [
    t('Add this agent to Trivium, so that I can run sessions on it:'),
    '',
    about.trim(),
    '',
    t(
      'It has to speak the Agent Client Protocol (ACP) over stdio, by itself or through an adapter. Find the command that starts it that way:',
    ),
    '',
    `1. ${t('Be sure which agent I mean. If more than one fits, ask me.')}`,
    `2. ${t(
      "Look it up in the ACP Registry, {url}. If it's there, stop and tell me to add it from there in Settings → Agent → Add agent, so that Trivium can keep it up to date.",
      {url: REGISTRY_URL},
    )}`,
    `3. ${t("Go by its makers' own documentation and code, not by articles about it. If only someone else's adapter gives it ACP, ask me before you use that.")}`,
    `4. ${t('See whether it is on this computer already. If not, prefer a command that needs no installation, such as npx or uvx, and ask me before you install anything.')}`,
    `5. ${t("Add it with the {tool} tool, which starts it and says whether that worked. If it didn't, find out why, fix the command and add it again under the same name.", {tool: ADD_AGENT_TOOL})}`,
    '',
    t(
      "Don't ask me for keys or passwords, and don't put any in the command. At the end, tell me briefly what you added, who publishes it and what is left for me to do, such as signing in, or which API key to enter in Settings → Agent → Edit → Environment.",
    ),
  ].join('\n');
}
