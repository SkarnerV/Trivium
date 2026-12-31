<div align="center">

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

# Trivium

**A desktop workspace for coding, powered by the pi agent.**

Your pi sessions and logins in one window, with the agent's steps, diffs, terminal and browser in
view.

[![Built on pi](https://img.shields.io/badge/built%20on-pi%20SDK-5457E8?style=flat-square)](https://www.npmjs.com/package/@earendil-works/pi-coding-agent)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-16171B?style=flat-square)](#requirements)
[![Status](https://img.shields.io/badge/status-early%20preview-A65A08?style=flat-square)](#roadmap)
[![License: MIT](https://img.shields.io/badge/license-MIT-0B7A6E?style=flat-square)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/SkarnerV/Trivium?style=flat-square&color=0B7A6E)](https://github.com/SkarnerV/Trivium/stargazers)

[Features](#features) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Extensions](#extensions) · [Roadmap](#roadmap) · [Contributing](#contributing)

<img src="docs/screenshots/hero.png" alt="Trivium's Code mode: a finished bug fix with its steps, the agent's answer, and the Source Control panel with a reviewable diff" width="100%">

</div>

## Why Trivium

Terminal agents are great until you want to see what happened. Trivium keeps the agent's work in
view: every step it took and how long it took, the question it is waiting on, the exact diff it
left behind.

Under the hood it is [pi](https://github.com/earendil-works/pi), embedded through its SDK. Your
sessions are ordinary pi sessions, so you can open them in the pi CLI too, and every pi extension,
skill and provider works here.

## Features

### Code, in one window

Trivium is built for fixing and building software. The agent starts with `read` `bash` `edit`
`write` and `browser`, and a tabbed panel beside the conversation holds Source Control, Files,
Preview, Services, Terminal and Browser. Sessions keep running in the background while you work in
another.

### See the work, not just the answer

- **Steps, folded or detailed.** Progress notes stay in the conversation while the agent works; after the final answer, notes and intermediate steps fold under "Worked for 6.4s · 8 steps · 1 failed". Open it to see each read, search, edit and command with its result and duration.
- **What it's doing now.** One quiet line under "Working" names the current step, with a command's latest line of output.
- **Subagents as agents at work.** A `pi-subagents` call shows who it delegated to and what each child is doing, a row per child in parallel, with its task, result, model and tokens when you open it. Background results arrive as a run of their own.
- **Orchestrator work mode in Code.** Choose it in a project session's message box, or set the default for new sessions in Settings → Agent. The agent hands large tasks to subagents in the background: scouts that read, and one writer at a time, forked from the session so it has your own words, working in the project. You can keep talking to the agent meanwhile; while a writer works, the agent itself only reads, and it checks the result before reporting. Default keeps today's guidance. The thread shows the plan and every child; open any child to read its session beside the thread or in its own window, and stop one that runs in a workflow or in the background. Child edits in the project appear in Source Control, and children run behind Code's permission gate without asking approval questions of their own. Forks inherit the work mode.
- **Diagrams in replies.** Fenced Mermaid and PlantUML blocks in agent replies draw as interactive diagrams right in the thread: zoom and pan, expand full-screen, open in Preview or download as SVG or PNG.
- **Queue or steer mid-run.** Type while the agent works: `↵` adds a follow-up to the visible message queue above the message box (where each queued message can be steered, edited or deleted), `⌥↵` steers the current run, `esc` stops.
- **Context at a glance.** A small ring shows how full the context window is; hover it for the breakdown and when compaction kicks in.
- **Reply timing.** Point at a reply to see when it was answered, how long it took, its time to first token and tokens a second.
- **Limits in plain words.** When a provider's usage limit or balance runs out, Trivium says what happened, when it resets and where to top up, with the provider's own message a click away.

### Conversations

- **Split view.** Open two sessions side by side from the sidebar menu, by `⌘`-clicking a session, dragging it onto either half of the window, or pressing `⌘⇧\`. Resize the split, and Trivium remembers it across restarts; narrow windows switch to tabs for both.
- **Edit, fork or copy any message.** Edit opens a message in place and starts over from it when you send; pi keeps the old replies on their own branch. Fork copies the conversation up to a message into a new session. Copy takes a message or a reply's Markdown as written.
- **Chats without a project.** Pick **No project** in New session for a conversation that needs no folder. Chats sit under "Chats" in the sidebar.
- **Pin and organize.** Right-click a project or session to pin it to the top, start a new session, export the messages as Markdown, copy the session ID, archive it or delete it. Projects with more than eight sessions fold older ones behind **Show more**. Archived sessions leave the sidebar and search for **Archived**, where they are listed by workspace to restore or delete.
- **Thread inbox (beta).** Turn it on in **Settings → General** to list every project's sessions together, latest first, in place of project groups. Trivium then calls them threads. While a thread's agent works, it is folded away under **Working** at the bottom, and it comes back to the top when it's done or asks you something. Click a thread's ✓ to settle it once you're done: it moves to **Settled**, folded at the bottom of the sidebar but still there to open and search, and a new message brings it back to the top. Threads settle by themselves after 7 days without a message, unless they're pinned, running or waiting for you.
- **One button for model and effort.** The composer's model button opens a menu with the thinking effort as a slider and a searchable model list.

<p align="center">
  <img src="docs/screenshots/ask.png" alt="A run paused on the agent's question, with numbered answers" width="85%">
</p>

### Attachments

Attach files with the paperclip, drag them onto the message box, or paste a screenshot. Images are converted and resized the way pi's CLI does it; text files go in as `<file>` blocks. The conversation shows what was attached, and the message box warns when the chosen model can't read images.

### Project trust

A project with its own `.pi` folder (settings, extensions, skills, prompts, MCP servers) can run code. Trivium asks before loading it, like pi's CLI: **Trust**, **Just this time** or **Don't trust**. Decisions go to pi's `trust.json`, so the CLI remembers them too, and pi's `defaultProjectTrust` setting is respected.

### Commands and MCP

- **Type `/` for commands.** The list shows extension commands, prompt templates and skills, plus Trivium's `/compact [instructions]` and `/name <title>`. Commands that offer suggestions, such as `/mcp login <server>`, complete their arguments too. After a compaction, by `/compact` or automatic, the earlier messages stay on screen above a divider; the agent works from the summary.
- **MCP servers work like in the CLI.** Trivium loads pi's built-in MCP, codemode and tool search extensions, so servers from `~/.pi/agent/mcp.json` and a trusted project's `.pi/mcp.json` connect when a session starts. `/mcp` shows their status.
- **A Connectors page to manage them.** **Settings → Connectors** adds servers from a command, a URL or `mcpServers` JSON pasted from Claude, Cursor or VS Code, and edits, removes or switches them off. Each shows whether it is connected, needs sign-in (with a **Sign in** button) or is failing, and lists its tools. Choose how tools reach the agent, for the whole server or per tool: code mode, on search, always or off. Changes go to pi's global `mcp.json`, so the pi CLI sees them too.

### Questions and approvals inline

When an extension asks something (`select`, `confirm`, `input`, `editor`), the question appears
in the conversation as a card. Answer with `1`–`9`, `⌘↵` or `esc`. If a session in the background
needs you, you get a notification.

### Review every change

Code mode's side panel holds its views as tabs—like browser tabs—opened from the **control center**, the one button in a session's header. Its list launches and stops the project's services, shows the session's subagents and opens Source Control, Files and Find in conversation. The button says how many subagents are at work, and has a green dot while a service runs.

- **Source Control.** One tab for git status, commits and history: the branch with push and pull, a commit message box the session's model can draft (with an option to link the session in a `Trivium-Session` trailer), staged and unstaged files with stage, unstage and discard, merge conflicts, and every branch's commit graph. Click a commit to see its author, message, changed files and diffs—a merge diffs against its first parent—and jump back to any linked session. Trivium also records each file before the agent first changes it, by `edit`/`write` or by a shell command (via private git snapshots without touching your `.git`, skipping gitignored files, files over 10 MB, files outside the project and background writes), so you can revert individual session edits; outside a git repository, Source Control lists this session's edits with per-file revert and offers to initialize one. Picking a file opens its diff—or the full file with changed lines marked—below the list in the same tab, and any file opens in VS Code.
- **Files.** Browse the whole project as a tree with git status indicators, a name filter and git-ignored folders on request. Mention a file in the message box with `@`, open it in VS Code, or click it to read the full file—or its diff when modified—below the tree in the same tab.
- **Preview.** Open project files as tabs: HTML pages in a sandboxed frame with their own styles, images and scripts (network blocked; turn scripts off from the tab's menu), design canvases (a `canvas.json` that lays out HTML pages as boards to pan and zoom, which the agent draws so you can choose a layout before it builds a screen), Markdown with Mermaid and PlantUML diagrams (PlantUML needs a local install), CSV tables, PDFs, presentations (PPT files need LibreOffice, or PowerPoint on Windows), text with line numbers, and images. Select text in a file and click **Mention** to quote it in your message. Files reload when they change on disk and can be revealed in Finder or File Explorer. Open one from a step's eye icon or a file path in a reply. Diagrams in replies open here too, or large over the app: the wheel zooms, dragging moves them, and they download as SVG or PNG.
- **Services.** Dev servers, watchers, databases and any other process a command leaves running, such as `npm run dev &`. Commands still running after 10 minutes also move to the background here (controlled by the `long-commands` extension in **Settings → Extensions**) and report back to the session when they end. Each shows its command, processes, the port it listens on and its latest output, with **Stop**, which ends it and everything it started. Open its address in Preview or the browser. A green dot in the header and the sidebar says a session has some running. Services keep running when a session is unloaded, and stop when the session is deleted or Trivium quits, which asks first. If Trivium crashes, they show again at the next start.
- **Terminal.** A shell of your own in the session's project folder or worktree: PowerShell on Windows (PowerShell 7 when it's installed), your login shell on macOS. Open it from the New tab or with `Ctrl` `` ` ``, which also takes you back to the message box. It keeps running while you switch tabs or sessions, hide the panel or reload the window, and ends when you close its tab, delete the session or quit. `⌘C` copies a selection and `⌘V` pastes (on Windows, `Ctrl+C` interrupts when nothing is selected); the shell keeps its own `Ctrl` keys, such as `Ctrl+R` and `Ctrl+K`. Right-click to copy, **Add to message** (the selection, as a code block in the message box), clear or restart.
- **Browser.** Web pages in tabs of the panel, which you and the agent share. Type an address, or open one from the New tab; each page has back, forward, reload and an address bar, and keeps its sign-ins between sessions in storage apart from Trivium's own (right-click a tab to clear it, open the page in your own browser or open its developer tools). The agent's `browser` tool drives these pages for end-to-end tests and UI checks instead of starting a browser of its own: it opens and reads pages as a list of elements it can act on, clicks, types, presses keys, chooses options, scrolls, waits, takes screenshots (for models that read images), reads the console and network, runs JavaScript and lays the page out at a phone's size, with input a page can't tell from yours. A page it opens shows in the panel, a ring and a pointer show what it is doing, and it keeps working while you look at another tab or session. Pages on this computer open at once; another site, or a script in the page, is asked about where commands are. A command that would open a browser outside Trivium, such as a headed Playwright run, is asked about too, except in Bypass permissions; headless test suites run as before.

### Other agents

Sessions run on pi unless you pick another agent. Trivium works with any agent that supports the
[Agent Client Protocol](https://agentclientprotocol.com) (ACP), such as Codex, Claude Agent, Gemini CLI or
DeepSeek Harness, each with its own sign-in, models and tools.

- **Add one in Settings → Agent.** Pick it from the [ACP Registry](https://agentclientprotocol.com/registry), an open list of agents, enter the command that starts it, or choose **Ask Trivium** and give its name or a link: in a new session, Trivium finds out how to start it and adds it once you approve the command. Trivium downloads, updates and signs in to an agent only when you ask, and shows when the registry has a newer version.
- **Pick it with the model.** The model menu in New session then has a strip of logos, one for each agent, with that agent's models and thinking levels. Pick another agent in an open session, between runs, and it takes over with your next message.
- **The same window.** Steps, diffs, questions, queued messages, Source Control, split view and export work as they do with pi. Reopen a session later and the agent carries on where it left off, if it can. If it can't, it is given the conversation again, as below.
- **The agent's own rules.** It asks for permission in its own way, and its own modes are in the message box. Trivium's permission modes don't apply to it, and neither does the block on `.env` files.
- **The conversation goes along, up to a limit.** An agent can't read another's memory, so one that takes over gets a record of the conversation with your next message: all of it when it fits about 16,000 tokens, else your first request, the latest messages and the last changes. Thinking and images stay behind, and what didn't fit is in a file the agent can read. An agent you come back to gets only what it missed. pi reads the whole conversation itself. The thread says all this before you send and where it happened: from which agent to which, on what model, and how many messages and steps went along.
- **Give it a task from pi.** Turn on **Takes tasks from Trivium** for an agent in Settings → Agent → Edit, then ask for it by name in a project session on pi, with a model and thinking level if you like: “have Codex on GPT-6 Luna, medium, review this”. It works as a subagent with its own session, which you can open and stop. The main agent waits for its answer, or lets it go on in the background when you ask for that or there is other work to do. Its row then shows what it is doing, you can go on talking, and its answer comes as a message of its own. A task in the background ends when you stop it, edit the message it came from or close Trivium. It sees the task and the project, not the conversation, and uses its own plan. What it asks leave for follows Trivium's permission mode, `.env` files stay blocked there, and Plan mode hands over nothing. Trivium can only answer what the agent asks: what its own mode does without asking, it does here too.
- **What needs pi.** Editing and forking messages, steering, work modes, goals, extensions, skills and Trivium's `browser` tool. Retry sends your message again at the end of the conversation.

### Memory

Trivium remembers across sessions through the built-in [`@pify/memory`](https://www.npmjs.com/package/@pify/memory):
a global `MEMORY.md`, one per project in `.pi/memory/MEMORY.md`, and a daily log. It refuses to save
credentials. The **Memory** page, opened from the sidebar, shows what the agent remembers
everywhere, in each workspace and in the daily log. Add, edit, move to the top or delete entries, with
Undo and a Recently deleted list. A meter shows how much of each file loads into new sessions. Each
workspace has a switch for whether its sessions load the file, and can keep it out of git on this
computer.

### Limits

A small circle beside **Settings** shows how much of the current model's quota is used: the limit
closest to its end, amber from 80% and red once it is used up. Click it for each limit and when it
resets. **Settings → Limits** lists every provider that reports its limits. OpenRouter does, for the
key's own limit, budgets and daily free requests. OpenAI shows a ChatGPT plan's limits only on
ChatGPT's usage page, so the circle links there. A provider without an adapter shows no circle; adding
one takes a single function in `src/main/quota-adapters.ts`.

### Usage

**Settings → Usage** adds up tokens and estimated cost from every session over the last 7 days,
30 days or all time: totals with the change from the period before, the share of input read from
cache, a bar for each day, and breakdowns by model and for the biggest sessions. A
calendar of the last 12 months shows your active days and streak. Point at a model's response
count for its average time to first token and output speed. Models used through a subscription
login show "Plan" instead of a cost.

### API proxy

**Settings → API proxy** runs a local server that lets other apps use the models you set up in
Trivium. It answers OpenAI Chat Completions requests at `http://127.0.0.1:8787/v1` and Anthropic
Messages requests at `http://127.0.0.1:8787`, streaming or not, with tool calls, images and
thinking. Apps connect without a key, or with any placeholder one, unless you turn on **Require an
API key**, which lets in only those with a key you create there, shown once. While it is off, the
proxy goes only by the `Host` and `Origin` a request arrives with: it refuses one without a valid key
if its `Host` is anything but `localhost`, `host.docker.internal` or, with your network allowed, a
local IP address, or if its `Origin` is another site's. That guards against web pages, not other
clients, and a reverse proxy that rewrites `Host` to `localhost` lets everyone it serves in without a
key. Turn on **Require an API key** to control who can connect; it applies whatever the `Host`.
Browsers keep other sites' web pages out, with or without a key. Each provider's own login and key
stay in Trivium. Ask for a model as `provider/id`, as `/v1/models` lists them, or give it another
name for an app that asks for one of its own, such as `gpt-4o`. The proxy listens on this computer
only unless you allow your network, which is plain HTTP and for networks you trust; require a key
there, or any device on it can use your models. While the proxy runs, its **Requests** view shows each request
an app sent to a model and what it got back, and what Trivium sent the provider and got back. **Record
requests**, in Setup, turns this off. They stay in memory until Trivium quits, with keys masked. Setup also has
a prompt to copy into an agent's instructions, so the agent can read its own requests back through three GET
routes.

### Make it yours

<p align="center">
  <img src="docs/screenshots/settings.png" alt="Settings → Extensions: Code's extensions with on/off switches, and the packages Trivium ships" width="85%">
</p>

- **Extensions of its own.** Drop files into `~/.trivium/apps/code/extensions/`, add one from anywhere, or switch off anything pi would load. The Add extension dialog recommends pi packages.
- **Skills of its own.** **Settings → Skills** lists loaded skills with where each comes from and its `/skill:` command. Switch any skill off, create or edit `SKILL.md`, upload a folder, `.md` file or `.zip`/`.skill` archive, or customize a built-in skill into `~/.trivium/apps/code/skills/`.
- **Packages built in.** Code ships with pi packages you can remove: memory, subagents and `/plan` (and `long-commands`).
- **Permission modes.** Trivium's own gate, with no rules beyond what each mode says: **Plan mode** (no edits; asks before commands, except ones that only read), **Always ask** (every edit and command, except ones that only read), **Accept edits** (edits in the project run; commands ask), **Approve for me** (the default: asks only before `rm -r`, `sudo`, `git push` and changing files outside the project) or **Bypass permissions**. A change applies to running sessions from their next step, and `.env` files stay blocked in every mode.
- **A model for Code.** Pick one in **Settings → Agent**, or let it use the default for new sessions.
- **Logins built in.** Connect providers with pi's own login flows: API keys, browser sign-in, device codes. Each provider shows its logo.
- **Custom endpoints.** Add Ollama, LM Studio, vLLM, a proxy or any OpenAI, Anthropic or Gemini-compatible server. Trivium fetches its models with their context window, output limit, image and thinking support where the server says, and you can set each one yourself. Built-in providers get the same model list, for a proxy base URL, per-model overrides or models added by ID. It all goes to pi's `models.json`, so the pi CLI offers them too.
- **Appearance and updates.** Set conversation width (Standard, Wide, Extra wide or Full width) and text size in **Settings → General**, and update packaged builds from inside the app with SHA-256 verification in **Settings → About**.
- **Sessions that manage themselves.** Idle sessions unload after a while and reload from disk when you open them.
- **Your language.** The interface comes in English, 简体中文 and 日本語. It follows your computer's language unless you pick one in **Settings → General**.

## Quick start

### Requirements

- macOS (Apple Silicon or Intel), or Windows x64
- At least one model provider. Connect it in **Settings → Models and logins**, or with the pi CLI (`pi`, then `/login`).
- Coding tools need a shell and your project's tools. On Windows, install Git for Windows for Bash.

### Download

Download the latest build from [GitHub Releases](https://github.com/SkarnerV/Trivium/releases/latest). See the [changelog](CHANGELOG.md) for what's new in each version.
On macOS, choose the `arm64` (Apple Silicon) or `x64` (Intel) DMG and drag Trivium to Applications.
On Windows, download the ZIP, extract the whole archive once, and run `Trivium.exe` inside
the extracted folder. Keep its accompanying files together. The app includes its runtime.
The older self-extracting portable EXE remains available in v0.1.0, but starts more slowly.
These preview builds are unsigned; macOS builds are not notarized. If macOS blocks the first
launch, allow Trivium in **System Settings → Privacy & Security**.

### Run from source

Building from source requires Node.js 22.19 or newer.

```bash
git clone https://github.com/SkarnerV/Trivium.git
cd Trivium
npm install --ignore-scripts
npm run setup:dev
node node_modules/electron/install.js
npm start
```

`npm install --ignore-scripts` skips dependency install scripts; the Electron install command downloads the
pinned Electron runtime.

On Windows, `npm start` creates and caches a private `Trivium.exe` runtime under
`dist/runtime/`, with Trivium's executable icon and product name. It does not modify the
Electron installation in `node_modules`. Use `npm start` rather than `electron .` to avoid
Electron's default executable/taskbar icon. This development runtime is unsigned; it is not
an installer or a signed release build. On startup, Trivium registers its Start Menu shortcut
and migrates old Trivium-owned shortcuts and taskbar identity away from the default Electron
branding. Other Electron applications' shortcuts are left untouched. Close existing Trivium
windows before restarting so the old taskbar group can exit.

### Keyboard shortcuts

| Keys           | Action                                                   |
| -------------- | -------------------------------------------------------- |
| `⌘N`           | New session                                              |
| `⌘K`           | Search sessions                                          |
| `⌘\`           | Fold or unfold the sidebar                               |
| `⌘⇧\`          | Open or close split view                                 |
| `⌘,`           | Settings                                                 |
| `Ctrl` `` ` `` | Open the terminal, or go back from it to the message box |
| `↵` / `⌥↵`     | Send (queues while a run is going) / steer the run       |
| `/`            | Commands, with suggestions; `tab` completes              |
| `esc`          | Stop the run, dismiss a question, close a dialog         |

On Windows, `⌘` is `Ctrl` and `⌥` is `Alt`.

## How it works

```mermaid
flowchart LR
  subgraph Window["Renderer (React)"]
    UI["Sidebar · Transcript · Composer<br/>Source Control · Files · Preview · Services · Terminal · Browser<br/>Memory · Settings"]
  end
  subgraph Main["Main process (Node)"]
    Host["Session host<br/>one AgentSession per open session"]
    Tracker["Run tracker<br/>events → steps"]
    Changes["Change tracker<br/>baselines → diffs"]
    Git["Git reader<br/>status · commits · history"]
    Dialogs["Dialog bridge"]
  end
  subgraph Pi["pi SDK"]
    Session["AgentSession"]
    Ext["Extensions · skills · prompts"]
    Models["Model runtime · logins"]
  end
  subgraph Agents["Other agents (a process each)"]
    Acp["Any agent that supports ACP"]
  end
  UI <-- "IPC (window.trivium)" --> Host
  Host --> Session
  Host <-- "ACP over stdio" --> Acp
  Session -- events --> Tracker --> UI
  Ext -- "tool_call (edit, write)" --> Changes --> UI
  Tracker -- "run ended" --> Git --> UI
  Ext -- "ui.select / confirm / input" --> Dialogs --> UI
  Session --> Models
```

- **pi runs in-process.** The main process creates `AgentSession`s with the pi SDK, with no CLI subprocess and no RPC framing.
- **Other agents run beside it.** A session on another agent starts that agent's program and talks to it over ACP. What the agent says becomes the events pi's sessions send, so the thread, Source Control and export treat both alike.
- **Code is an agent profile:** a tool allowlist, an addition to the system prompt, and extension and skill folders, applied when a session loads.
- **Your data stays where pi keeps it.** Sessions live in `~/.pi/agent/sessions` and logins in `~/.pi/agent/auth.json`. Trivium adds only its own preferences, and conversations with other agents, in `~/.trivium`.

| Path                                          | What it holds                                                                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/.pi/agent/`                                | pi's settings, logins, models and sessions, shared with the pi CLI                                                                                            |
| `~/.trivium/apps/code/extensions/`            | Extensions loaded only in Trivium                                                                                                                             |
| `~/.trivium/apps/code/skills/`                | Skills loaded only in Trivium, overriding pi's skill of the same name                                                                                         |
| `~/.trivium/settings.json`                    | Language, text size, conversation width, idle unloading, notifications, Code's model, extension/skill switches and the agents you added                       |
| `~/.trivium/theme.json`                       | Every color in Light and Black. Edits show when the file is saved; `theme.schema.json` beside it describes each color                                         |
| `~/.trivium/themes/`                          | Theme presets you saved, one file each                                                                                                                        |
| `~/.trivium/session-apps.json`                | Which mode each session was started in. Sessions from the retired Research and Write modes stay on disk but don't show in Trivium                             |
| `~/.trivium/changes/`                         | File contents from before the agent's changes, until you revert or commit them, and each session's snapshot of its project, kept until the session is deleted |
| `~/.trivium/chats/`                           | The working folder for sessions started with No project                                                                                                       |
| `~/.trivium/sessions/`                        | Conversations with other agents, a folder for each. The agents keep their own memory of them where they always do                                             |
| `~/.trivium/handovers/`                       | The whole of a conversation that another agent was given part of, until the session is deleted                                                                |
| `~/.trivium/agents/`                          | Agents downloaded from the ACP Registry, and its list as last read                                                                                            |
| `~/.trivium/proxy.json`                       | Local API proxy configuration, model aliases and SHA-256 key digests                                                                                          |
| `~/.trivium/usage-cache.json`                 | Each session's usage totals, counted again only when its file changes                                                                                         |
| `~/.pi/agent/memory/`, `.pi/memory/MEMORY.md` | Global and per-project memory, kept by `@pify/memory`                                                                                                         |

## Extensions

Any [pi extension](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md)
works in Trivium. To load one only in Trivium, and not in the pi CLI, put it in Code's folder:

```ts
// ~/.trivium/apps/code/extensions/release-check.ts
import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';

export default function (pi: ExtensionAPI) {
  pi.registerCommand('release-check', {
    description: 'Check the project is ready to release',
    handler: async (_args, ctx) => {
      const ok = await ctx.ui.confirm(
        'Release check',
        'Run the tests and the linter?',
      );
      if (ok) ctx.ui.notify('Checking the release…');
    },
  });
}
```

Dialogs from `ctx.ui` show up as cards in the conversation; `notify` shows a toast. Extensions you
install for pi itself (in `~/.pi/agent` or as pi packages) load in Trivium too, unless you switch
them off in **Settings → Extensions**.

## Development

```bash
npm run check   # type-check
npm start       # build and launch
npm run dev     # launch and rebuild on save
npm test        # run the test suite
npm run package -- --win --x64 --publish never # Windows ZIP
npm run package -- --mac --arm64 --publish never # macOS DMG (run on macOS)
```

Packages are written to `release/`. Pushing a version tag such as `v0.1.0` runs the release
workflow on Windows and both Mac architectures. It checks and launches each packaged app,
then publishes the Windows ZIP and two macOS DMGs together on GitHub Releases. Windows
startup checks fail if the packaged app does not become ready within 20 seconds on the runner.

`npm run dev` reloads the window when renderer or preload code changes (the selected session
reopens), applies `styles.css` without a reload, and restarts the app when main-process code
changes.

You don't need a real provider to work on the UI. `TRIVIUM_DEV_FAUX=1` loads a scripted model,
`trivium-faux/scripted`, that plays a whole bug fix: it reads a file, runs commands, asks a
question, edits, writes a test and explains. A prompt that mentions "server" starts a small web
server in the background instead, for the Services view. Keep test runs out of your real data; `TRIVIUM_HOME`
also holds that copy's window state, so it doesn't change the open session or layout of your own:

```bash
PI_CODING_AGENT_DIR=/tmp/pi-dev TRIVIUM_HOME=/tmp/trivium-dev TRIVIUM_DEV_FAUX=1 npm start
```

Sessions on other agents have a scripted one too, `dev/acp-agent.ts`. Add it in **Settings → Agent** with the
command `node <path to Trivium>/dev/acp-agent.ts`. The top of the file lists its flags and the words that make it
do other things, such as ask, fail or crash.

The screenshots in this README come from that scripted model. `TRIVIUM_EVAL` runs a script in the
page after load and `TRIVIUM_CAPTURE=shot.png` saves a screenshot, which is how they were taken.

```
src/
  main/       Electron main process: session host, run and change tracking, settings, logins
  preload/    The window.trivium bridge
  renderer/   React UI
  shared/     Types shared across the IPC boundary, and the translations
dev/          The scripted development model
```

The interface's translations live in `src/shared/locales/`, keyed by the English text. Code shows text
with `t("English text")`, and `npm test` checks that every text has a translation in each language.

## Roadmap

- [x] Code mode with live steps, steering, message queue and the context ring
- [x] Inline extension dialogs and system notifications
- [x] Settings: logins, custom endpoints, models, extensions and skills
- [x] Memory, with a Memory page to review it
- [x] Usage page with tokens, cost and reply speed
- [x] Connectors page for MCP servers
- [x] Code: Source Control tab (stage, commit with AI drafting, push/pull, conflicts, commit graph), Files tree, Preview and Services
- [x] Track changes made through `bash` with git snapshots, and move long-running commands to Services
- [x] Code: a terminal in the side panel
- [x] Orchestrator work mode with subagent session drawer, separate windows and managed worktrees
- [x] Local OpenAI and Anthropic API proxy
- [x] Split view; edit, fork and copy messages; chats without a project; archived, pinned projects and sessions
- [x] Interactive Mermaid and PlantUML diagrams in replies and Markdown preview
- [x] English, Simplified Chinese and Japanese interface
- [x] Sessions on other agents, through the Agent Client Protocol (ACP)
- [ ] Install extensions from npm by name, and first-party plugins under `@coresmos`
- [ ] Dark theme
- [ ] Signed builds for macOS, Windows and Linux

## Contributing

Trivium is an early preview, and issues and pull requests are welcome. Before a large change,
please open an issue so we can agree on the approach. Run `npm run check` before you send a pull
request, and include a screenshot for UI changes. The scripted model makes those easy to take.

## License

[MIT](LICENSE) © SkarnerV. Plugins and extensions you write for Trivium are yours to license as you like.

## Acknowledgements

Trivium is built on [pi](https://github.com/earendil-works/pi) by Earendil Works. The name comes
from the trivium, the three classical arts of learning: grammar, logic and rhetoric.
