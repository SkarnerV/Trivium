import type {AppId} from './protocol.ts';

export interface Recommendation {
  /** npm package name; installed as "npm:<name>". */
  name: string;
  /** What it adds, in the user's terms. */
  adds: string;
  /** Why it suits this app. */
  why: string;
  /** What works differently in Trivium, or what installing it does, when that matters. */
  note?: string;
  /** Ships with Trivium and loads in this app unless removed. */
  builtIn?: true;
}

/**
 * pi gallery packages suited to each app, checked against their source: each is an MIT-licensed pi package,
 * and what it relies on works in Trivium unless the note says otherwise. Built-in ones are Trivium dependencies,
 * pinned in package.json; the rest install from npm when chosen.
 */
export const RECOMMENDED: Record<AppId, Recommendation[]> = {
  code: [
    {
      name: '@pify/memory',
      builtIn: true,
      adds: 'memory_write, memory_search, memory_read and /memory',
      why: 'Remembers how each project builds and runs, and the corrections you give, across sessions.',
      note: "Keeps each project's memory in .pi/memory/MEMORY.md, and asks once per project before loading it. Refuses to save secrets.",
    },
    {
      name: 'pi-lens',
      adds: 'Type-checking, linters and language-server diagnostics after each edit',
      why: 'The agent sees the errors its edits caused right away, instead of finishing with broken code.',
      note: 'A large download, about 25 MB.',
    },
    {
      name: '@narumitw/pi-plan-mode',
      builtIn: true,
      adds: 'A read-only /plan mode',
      why: 'Agree on an approach before any file changes, then implement it in this session or a fresh one.',
      note: "Its status indicator doesn't show in Trivium; /plan itself works.",
    },
    {
      name: 'pi-subagents',
      builtIn: true,
      adds: 'A subagent tool with scout, reviewer and researcher agents',
      why: "Hands side tasks such as exploring the codebase or reviewing a change to a separate agent, keeping this session's context focused.",
      note: "Its live progress widget doesn't show in Trivium.",
    },
    {
      name: 'pi-simplify',
      adds: 'A /simplify review of uncommitted, staged or chosen changes',
      why: 'Checks recent changes for clarity and consistency before you keep them.',
    },
  ],
};

/** Packages Trivium ships for an app, by npm name. */
export const builtInPackages = (app: AppId): string[] =>
  RECOMMENDED[app].filter(item => item.builtIn).map(item => item.name);
