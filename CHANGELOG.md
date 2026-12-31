# Changelog

**English** · [简体中文](CHANGELOG.zh-CN.md) · [日本語](CHANGELOG.ja.md)

All notable changes to Trivium are listed here. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Change the agent in the middle of a conversation.** Start with Codex and go on with Trivium's own agent or Claude, or the other way round: pick a model of another agent in the message box, between two runs. The new agent gets the conversation with your next message, up to about 16,000 tokens. The thread tells you before you send, and marks the place afterwards: from which agent to which, on what model, how many messages and steps went along and what was left out. An agent you come back to gets only what it missed.
- **Codex, Claude and other agents as subagents.** In a session on pi, ask for an agent you added by name, with a model and thinking level if you like, and it does the task as a subagent: “spawn Codex on GPT-6 Luna, medium”. Before, that failed. Open its session, stop it, and answer what it asks as with any other. Turn it on for each agent in Settings → Agent → Edit, as the task and your project then go to that agent.
- **Their tasks can run in the background.** Ask for that, as in “have Codex review this in the background”, and you can go on talking meanwhile. The task's row shows what the agent is doing and for how long. Its answer comes as a message of its own, and the main agent goes on from there. Stop a task from its row or by asking the main agent; Stop in the message box leaves it running. Editing the message a task came from ends it, and so does closing Trivium, which the thread then shows.

### Changed

- **One button in the session header.** The control center takes the place of the search, Launch, summary cards and subagents buttons. Its list launches and stops the project's apps, shows the session's subagents, and opens Source Control, Files and Find in conversation. The button says how many subagents are at work, and has a green dot while a service runs. `Ctrl+F` (`⌘F` on macOS) still opens Find, and Shift-click still opens a subagent in a new window.
- **Working threads step aside (thread inbox, beta).** While a thread's agent works, the thread is folded away under Working, above Settled at the bottom of the sidebar. It comes back at the top of the list when it's done or asks you something, so the list shows only the threads that are your turn. There, a thread you haven't opened since says how it ended in words, such as Finished or Failed, in place of a dot. The list now starts with the latest message instead of the newest thread.

### Fixed

- **The message box stays beside an open subagent.** Opening a subagent's session next to the thread covered part of the message box, including its send button. The box now moves aside with the thread.
- **An agent's question survives a reload.** If the window reloaded while an agent waited for your answer, the question was gone and you could only stop the run. The question now shows again, and answering it lets the agent go on.
- **The question whether to trust a project survives a reload.** If the window reloaded before you answered it, the question was gone, and that project's sessions didn't open until you restarted Trivium. The question now shows again, and answering it opens them. When several sessions wait for the same answer, they now all start; before, one could fail.

## [0.27.0] - 2026-12-30

### Added

- **Thread inbox (beta).** Turn it on in Settings → General → Beta to see the sessions of every project in one list, newest first, instead of grouped by project. While it's on, a session is called a thread throughout Trivium. When you're done with one, click its ✓ to settle it. It moves to Settled, folded at the bottom of the sidebar, where you can still open it, and if it was on screen, the next one takes its place. A new message brings it back to the top. Threads without a message for 7 days settle by themselves, unless they're pinned, running or waiting for your answer. To make room for your threads, Memory, Archived and New thread become icons at the end of the Search line. It's off by default.
- **Ask Trivium to add an agent.** For an agent that isn't in the ACP Registry, open Settings → Agent → Add agent → Ask Trivium and give its name, a link, an install command or a folder. In a new session, Trivium finds the command that starts it, shows you that command before adding it, checks that the agent starts, and tells you what is left to do, such as entering an API key. A registry search without a match leads there too.
- **Switch branches in Trivium.** Click the branch under the New session message box or at the top of Source Control to check out another one, or type a new name to create it. A remote branch becomes a local one that tracks it. Uncommitted changes come along. If git would overwrite some, Trivium lists those files, offers to stash your changes, and offers them back when you return to the branch. For a session in a separate worktree, the same menu picks the branch it starts from.

### Changed

- **Settings is grouped by subject.** The sidebar lists the app's own pages first, then Code (Agent, Extensions, Skills and Connectors), then Models (Models and logins, Limits, Usage and API proxy). pi's default model moved from Models and logins to Settings → Agent, beside the other model choices, and Other agents now comes after Code's own settings there. API proxy has separate groups for the server, access and requests.

### Fixed

- **Source Control fits a narrow panel.** The commit button was cut off at the panel's edge, and scrolling sideways showed nothing more. The list now scrolls sideways to whole file paths and commit subjects, in History too, while the message box, line counts and commit times stay in view.
- **F2 renames the right session.** Pressing it on another session in the sidebar, or with that session's right-click menu open, could rename the open session instead.
- **An agent that can't start now shows why.** For agents that run on Node.js, Settings showed the end of a stack trace instead of the error.
- **Clicking Update twice no longer breaks the update.** The button stayed clickable until the download began, and a second click started a second install into the same folder. The update then failed with “ENOTEMPTY: directory not empty”. The button now shows the download as soon as you click.
- **Search fields in menus fit the Black theme.** They showed as light gray boxes with text that was hard to read.

## [0.26.0] - 2026-12-29

### Added

- **Run sessions on other agents.** Use Codex, Claude Agent, Gemini CLI, DeepSeek Harness or any other agent that supports the Agent Client Protocol (ACP), with its own sign-in, models and modes. Add one in Settings → Agent, from the ACP Registry or by the command that starts it, then pick it in the model menu of a new session. Steps, diffs, questions and Source Control work as they do with pi. Edit, Fork, steering and Trivium's permission rules are for pi's sessions only.
- **Plan mode among the permission modes.** Pick it in the message box or in Settings to have the agent read and plan without editing files. It asks before any command that does more than read, and starts only subagents that read. Pick another mode to have the plan carried out. Like the other modes, it applies to every Code session.
- **See a design before it's built.** When there is more than one good way to lay out a screen, the agent draws the options on a canvas in Preview and waits for you to choose, even if you didn't ask for a design. Pick one with Use this or by its number in the conversation, ask for a change, or leave the choice to the agent. Drafts are kept with the session, outside your project, and deleted with it.
- **Mention text from any file in Preview.** Select text in a rendered Markdown file, table, page, presentation or PDF and click Mention to quote it in your message, as you can in code. Markdown and tables give the line numbers in the file, and PPTX slides their numbers, unless LibreOffice or PowerPoint shows them as a PDF. On a page with scripts turned off, select from its source instead. Each mention can hold up to 1 MB of text.
- **See how close you are to a limit.** A small circle beside Settings shows how much of the current model's quota is used. It turns amber from 80% and red once a limit is used up. Click it for each limit, when it resets, and a button to check again. Settings → Limits lists every provider that reports them. For now that is OpenRouter; for a ChatGPT sign-in it links to ChatGPT's usage page, the only place OpenAI shows them.

### Changed

- **Launch is simpler.** The Launch button is now an icon at the top right: blue when nothing is running, green when something is. Click it to see every service with one button to start or stop it. Click a service's name to see its command and log. The Services tab shows the same list, with a link to edit `tasks.json` at the bottom.
- **Launch no longer asks first.** One click runs the task as `tasks.json` has it. To see what it runs, click its name first. Projects you don't trust still can't launch anything.
- **The side panel's tabs have a new look.** The current tab is a card with a ⋯ button for what a right click offers, such as Close others.
- **Enter sends the first message of a new session.** It starts the session and sends what you wrote, as it does in a running one. Shift+Enter adds a line. Ctrl+Enter (Cmd+Enter on macOS) still works, and also starts a session without a message.
- **PPTX files preview with charts, SmartArt and shapes.** Preview draws them itself, with nothing to install. Charts used to show as empty boxes, and arrows and other shapes were left out. Speaker notes no longer show under the slides.
- **API proxy requests are quicker to read.** In a body, a folded message shows its role and a folded tool its name, so you can follow a request without opening each one. A streamed response has a Combined view beside Events and Raw, which shows it as the one response it adds up to. Your choice stays as you go from request to request.
- **Clearer words when a presentation can't be shown.** Preview says why and offers to open the file in its default app, instead of asking you to install LibreOffice.

### Fixed

- **Presentations open from Files.** Picking a PPTX or PPT file in Files shows it in Preview. It used to say only “Binary file.”
- **Links to files in a reply work.** A link such as `[Report](reports/report.pptx)` opens the file in Preview instead of showing as plain text. Paths with names in Chinese, Japanese and other languages open too. Chats without a project can open files in the folder they share.
- **PDFs show in Preview.** They opened as an empty dark page. Presentations converted with LibreOffice or PowerPoint did too.
- **Text in slides keeps its design.** Decks made with python-pptx showed all their text in one size and color, and small text was cut off.
- **Selecting lines no longer jumps to the end of the file.** The Mention button could get under the pointer while you dragged. It now shows once you let go.
- **Commands that are one program show in Services on a Mac.** One that runs a program that comes with macOS, such as `tail -f` or `ping`, wasn't listed after it moved to the background, so you couldn't stop it, and it ran on after its session was deleted or Trivium quit. Stopping a shell script now ends the script too, not just the program it was running.
- **No more grey blocks in the API proxy's toggles.** In the Black theme, the choices that weren't picked, such as All requests and Raw, showed as solid grey buttons.

## [0.25.0] - 2026-12-23

### Added

- **Set your own colors.** Settings → Theme sets the main color, text, page background and window frame, for Light and Black. The other 28 colors follow, and each can be set too. Start from one of six presets or save your own. Colors that are hard to read are marked, with a one-click fix.
- **Let an agent change the theme.** Every color is in `~/.trivium/theme.json`, with a schema beside it that says what each one is for. Any agent or editor can change it, and Trivium updates when the file is saved. If the file has a mistake, Trivium keeps the last working colors and says which line to fix.
- **Give a session a goal.** Type /goal and what to work toward, and the agent keeps going until it gets there or needs you. If a run ends early, Trivium has it continue, up to five times in a row. A row above the message box shows where the goal stands and lets you pause, resume, edit or clear it.
- **Preview presentations.** PPTX and PPT files open in Preview and update when the file changes. The file stays unlocked, so you or the agent can keep editing it. With LibreOffice, or PowerPoint on Windows, slides show as a high-fidelity PDF. Without either, PPTX files show in a simpler built-in view, and PPT files can't be previewed.
- **See what an edit changed in the conversation.** Opening an edit step shows its changed lines as a diff, colored by language as in Source Control. Raw shows the tool's input and output.
- **Highlighting, find and line mentions in Preview.** Text files and the source of pages, Markdown and canvases are colored by language in Preview, as they are in Files. Ctrl+F (Cmd+F on macOS) finds text in them, and lines you select can be mentioned in your message.
- **Copy code from a reply.** Code blocks are colored by language, and each has a Copy button.
- **Retry a failed run.** When the last run ends in an error, Retry sends its message again with the same files and images, on the same model or another. Files on disk stay as they are.
- **See active sessions with the sidebar folded.** The narrow bar counts the sessions that need an answer and those running. Click a count to list them and open one.
- **Act on a notification.** “Waiting for your answer” has Open session, and archiving has Undo. Both stay up for eight seconds.
- **Find in conversation.** Ctrl+F (Cmd+F on macOS) or the magnifier above a conversation marks every match in the text on screen and counts them. Enter and Shift+Enter move between them.
- **Rename a session from the sidebar.** Right-click a session and choose Rename session, or press F2. Sessions that aren't open can be renamed too.
- **Compare two branches.** Source Control's ⋯ menu compares the current branch with the default branch, or any two branches, remote branches or tags. See what one adds since they split, as a pull request shows it, or every difference tip to tip. The changed files keep their folders, and a picked file opens its diff beside the list.
- **Changelog in three languages.** The What's new dialog shows release notes in the app's language. The full changelog is available in English, Simplified Chinese and Japanese.

### Changed

- **Theme has its own page.** Choosing Auto, Light or Black moved from Settings → General to Settings → Theme.
- **Settings and Memory are flatter.** Pages show their settings as plain rows, without cards, icon tiles or pills. The app uses fewer text sizes and corner shapes throughout.
- **Keyboard shortcuts lists every shortcut.** The page now includes the side panel's tabs, the terminal, attaching files, find and rename, in two columns.
- **What's new is easier to read, and you can turn it off.** The dialog is wider, with Added, Changed and Fixed beside their notes. Don't show after updates stops it from opening, and Settings → About turns it back on.
- **Nested lists stay nested.** Lists inside list items in a reply are indented under them, and numbering carries on after them.
- **Code blocks in lists look like code.** A code block under a list item keeps its colors and Copy button, stays with the item, and copies without the extra indentation. Text after it stays with the item too.
- **Long lines wrap when you view a file.** Files, diffs and Preview wrap lines to the width of the panel instead of scrolling sideways. Each line keeps its number, and copied text gets no extra line breaks.
- **Tab stays inside an open dialog.** When a dialog asks before deleting something or another risky step, Cancel has the focus, so pressing Enter no longer goes ahead by accident.
- **Models are grouped by provider.** The model picker shows each provider once above its models. You can still search by model or provider name.
- **Shorter message suggestions.** The message box shows just the suggested text. Press Tab to accept it.

### Fixed

- **Deleting a session also stops commands it only just started.** A command that had just moved to the background, or a server a command had just started, could keep running after its session was deleted.
- **Quitting checks for commands that only just started.** If you quit right after a command moved to the background or started a server, Trivium could close without asking and leave it running. It now checks first, which can take a few seconds.

## [0.24.0] - 2026-12-18

### Added

- **A helper model names sessions, rewrites prompts and suggests your next message.** When a session's first message goes out, it gets a title in that message's language, unless you named it with /name. The sparkle button in the message box rewrites your draft so the agent can act on it. The draft dims while the rewrite runs, and Send waits for it. Esc or the cancel button stops it, Undo rewrite puts the original back, and Rewrite again starts over from the original. When a run finishes well, a suggested next message shows in the empty box, and Tab takes it. Pick the model and its thinking level in Settings → Agent → Helper model. If you leave it unset, each session's own model answers, without thinking.
- **A Black theme, and Auto follows your system.** Settings → General → Theme offers Auto, Light or Black. Auto is the default for new and existing installs, and it switches between light and dark as soon as the operating system does. Menus, dialogs, scrollbars and the terminal follow the theme, and windows open without a light flash.
- **Syntax highlighting, find and resizing for picked files.** File and diff views color code by language, and diffs keep those colors over the added and removed line backgrounds. Files over 200,000 characters stay plain. Ctrl+F (Cmd+F on macOS) opens a find bar with a match count. Drag the file's left edge to resize it; the width is kept between runs.
- **Canvases open in Preview on their own.** When the agent writes a `canvas.json`, or you pick one in Files, it opens as boards in Preview.

### Changed

- **Code's settings have three pages.** Settings → Agent has Code's model, work mode, permissions, browser sign-ins, tools and instructions; Settings → Extensions and Settings → Skills each have a page of their own, with their buttons at the top. The Code page is gone.
- **Picked files open beside their list instead of in tabs of their own.** A file picked in Source Control or Files opens next to the list it came from. The list keeps its scroll position and commit message. Picking another file replaces it, and its close button or Escape closes it.
- **New sessions share the message box with running ones.** The model and thinking effort you pick apply from the first message, and the first message can carry attachments. The Add menu groups attachments, projects, work mode, skills, extensions and commands.

### Fixed

- **Source Control section headers no longer grow on hover.** Showing Stage all and Discard all used to push the file list down.

## [0.23.0] - 2026-12-16

### Added

- **Design canvases in Preview.** A `canvas.json` opens as a Preview tab that lays out the HTML pages it lists as boards, each at its own place and size with its title above it, along with the canvas's headings and notes. Drag or scroll to move around, zoom at the pointer with Ctrl+wheel (Cmd+wheel on macOS) or a pinch, or use the buttons to zoom, show actual size and fit. A board's title opens its page in a tab of its own, and only a board whose file changes reloads. Asked to design a UI or compare variations, the agent makes a canvas from the project's own tokens and components.
- **See what's new after an update.** The first time a new version opens, a dialog lists what changed since the version you used before, including any releases you skipped. Got it, the close button or Escape dismisses it for good. A new install doesn't show it until its first update.

### Changed

- **Previewed pages run their scripts from the start.** Turn scripts off in the tab's menu still stops them. Pages still load nothing from the network and can't reach Trivium.
- **The sidebar toggle is in the title bar.** On Windows it sits beside the app name, and on macOS beside the window buttons. The sidebar's Code heading is gone.
- **The running command is a plain row under Working, and shows its latest output on Windows too.** The latest output line now shows for PowerShell as well as bash.

### Removed

- **Research and Write modes.** Trivium now has only Code. The mode switcher, ⌘1–⌘3, Research's note panel and Write's tracked-change review are gone, and so are the `pi-docparser` and `pi-markdown-preview` packages they shipped. Research and Write sessions stay on disk with pi's other sessions, and `~/.trivium/apps/research` and `~/.trivium/apps/write` are left as they are, but Trivium no longer lists them. Open those sessions in the pi CLI.

## [0.22.0] - 2026-12-15

### Added

- **Mention selected lines in chat.** Select text in a file or diff tab and click Mention. Each mention shows the file and line numbers in a removable chip. Trivium sends the path, line numbers and quoted text with your message.
- **Edit attachments and mentions in sent messages.** The editor shows the original files, images and mentions. Remove any of them, add files with the paperclip, paste or drag them in, or mention another selection before sending.
- **Set custom model prices in Settings → Usage.** Click the gear beside a model to set prices per million tokens for input, output, cache reads and cache writes. Usage recalculates past costs, including for models accessed through a plan login. You can restore the catalog prices at any time.

### Changed

- **Files and Source Control open files in full-height tabs.** Select an open file to return to its tab. Opening a seventh file closes the oldest tab. You can switch between Changes and File and stage or unstage changes from the tab.
- **Select All stays in the area you last clicked.** Ctrl+A (Cmd+A on macOS) selects text within the conversation, a file or diff tab, a text preview or Review. Text fields and the terminal keep their own shortcuts.
- **Usage abbreviates token counts of a billion or more with a B suffix.**

## [0.21.0] - 2026-12-11

### Added

- **Proxy requests survive restarts.** Finished API proxy requests are saved to `~/.trivium/proxy-log/` and read back when Trivium starts, keeping the same limits as in memory (newest 200 requests, 64 MB total, up to 2 MB per body) with header credentials masked. Conversations keep the id their history first gave them across restarts and grouping changes.
- **Clear logs and caches from Storage.** Settings → General → Storage adds a Logs and caches row with Clear… behind a confirmation. It removes the proxy request log, logs of finished background commands, the usage cache, and the Browser and app HTTP caches while keeping sessions, settings, keys, sign-ins, chats, change snapshots and update downloads.

### Changed

- **The proxy Requests view shows what was said first.** Request and Provider request show the turn's new messages, prior message count, system prompt and tools (for OpenAI Chat Completions and Anthropic Messages); Response and Provider response show the assembled text, thinking, tool calls and stop reason, filling in live as responses stream. Raw headers and bodies fold underneath, the request list and open tab scroll independently, and color-coded status tags highlight successes, failures, retries and live or tool-calling requests.
- **Agents can read the proxy request log without a key unless one is required.** The `/trivium/v1/` log routes follow the same admission rules as model routes: a key is required only when Require a key is on, and otherwise local callers (or listeners on the network when LAN access is on) are admitted directly. The copyable agent prompt in Setup matches this setting.

## [0.20.0] - 2026-12-10

### Added

- **See the requests apps send through the API proxy.** Settings → API proxy has a Requests view beside Setup. It shows each request an app sent to a model and what came back, and what Trivium sent the provider and got back, grouped into conversations by body paths or headers you name in Setup, or by shared message history. Record requests, in Setup, is on by default; Trivium keeps the newest 200 requests in memory until it quits, with client keys masked and the provider's key left out. Bodies show as a folding JSON tree with Find, Expand all and Raw. Agents can read their own requests back through three GET routes under `/trivium/v1/`, and Setup has a prompt to copy into an agent's instructions that explains them.

## [0.19.0] - 2026-12-09

### Added

- **The agent signs in with values you keep in environment variables.** Settings → Code has a Browser sign-ins group: each site, matched by domain or regular expression, maps keys such as username and password to the names of environment variables, and Settings saves only the names. The model never sees a value: it types a placeholder, and Trivium fills the value in after checking the page's address again, a secret only into a password field. Values Trivium has read are taken out of tool output and out of the environment of the programs it starts. On Windows, system variables stay read-only and variables programs need, such as `PATH`, are refused.
- **Switch back to a previous version from About.** A Previous versions group, closed until you open it, lists the five releases before the one you're running with their dates and highlights. Switch confirms in the row, then downloads that version, checks it and restarts into it as an update does. Your settings, sessions and projects stay. GitHub is asked only when you open the list, once while Trivium runs.
- **Opt in to beta versions.** Settings → About has an Include beta versions switch, off by default. With it on, the update check offers the newest release, a prerelease such as 0.19.0-beta.1 included, and a stable release once it comes after the beta you're running. With it off, only stable releases are offered, as before.

### Fixed

- **Reverting a command on Windows removes the folders it made.** The snapshot before a command is timed by the file system's clock, so folders the command created are no longer mistaken for older ones and left behind.

## [0.19.0-beta.2] - 2026-12-08

### Added

- **Opt in to beta versions.** Settings → About has an Include beta versions switch, off by default. With it on, the update check offers the newest release, a prerelease such as 0.19.0-beta.1 included, and a stable release once it comes after the beta you're running. With it off, only stable releases are offered, as before.

### Fixed

- **Reverting a command on Windows removes the folders it made.** The snapshot before a command is timed by the file system's clock, so folders the command created are no longer mistaken for older ones and left behind.

## [0.19.0-beta.1] - 2026-12-08

### Added

- **The agent signs in with values you keep in environment variables.** Settings → Code has a Browser sign-ins group: each site, matched by domain or regular expression, maps keys such as username and password to the names of environment variables, and Settings saves only the names. The model never sees a value: it types a placeholder, and Trivium fills the value in after checking the page's address again, a secret only into a password field. Values Trivium has read are taken out of tool output and out of the environment of the programs it starts. On Windows, system variables stay read-only and variables programs need, such as `PATH`, are refused.
- **Switch back to a previous version from About.** A Previous versions group, closed until you open it, lists the five releases before the one you're running with their dates and highlights. Switch confirms in the row, then downloads that version, checks it and restarts into it as an update does. Your settings, sessions and projects stay. GitHub is asked only when you open the list, once while Trivium runs.

## [0.18.0] - 2026-12-03

### Added

- **Browser in Code's side panel, and a `browser` tool that drives it.** Web pages open in panel tabs you and the agent share, with back, forward, reload, an address bar and sign-ins kept between sessions in storage of their own. For end-to-end tests and UI checks the agent uses these pages instead of a browser of its own: it reads a page as a list of elements to act on, clicks, types, presses keys, chooses options, scrolls, waits, takes screenshots, reads the console and network, runs JavaScript and lays the page out at a phone's size, with real input. You watch it work in the panel, and it keeps working while you look elsewhere. Other sites and page scripts are asked about where commands are; a command that would open a browser outside Trivium is asked about except in Bypass permissions.
- **Terminal in Code's side panel.** A shell of your own in the session's project folder or worktree: PowerShell on Windows (PowerShell 7 when it's installed), your login shell on macOS. Open it from the New tab or with `Ctrl` `` ` ``, which also goes back to the message box. It keeps running and keeps its screen while you switch tabs or sessions, hide the panel or reload the window, and ends when its tab is closed, its session is deleted or Trivium quits. Copy and paste work as in Windows Terminal, and the shell keeps its own `Ctrl` keys. Right-click to copy, add the selection to the message as a code block, clear or restart.

### Changed

- **A reply's speed shows only when it streamed for at least a second.** Some providers work out most of a reply before its first token and send it in one burst, which read as hundreds of tokens a second. Replies that streamed for less show no speed.

## [0.17.0] - 2026-12-01

### Added

- **Side panel tabs work like a browser's.** The current tab joins the page below, each tab has an icon, and tabs share the width, shrinking to their icon in a narrow panel. Drag a tab to reorder it, close it with its button, a middle click or `Delete`, and right-click for Close others and Close tabs to the right. Each session keeps its tab order and recently closed tabs until Trivium restarts, and `Ctrl` `Shift` `T` reopens the last one.
- **A New tab page.** In Code, the side panel's + opens a New tab page: its search box finds any file in the project by name or takes a local address such as `localhost:5173` to preview, with Source Control, Files, Services, the pages running services serve and recently closed tabs below. What you pick takes its place. `Ctrl` `T` and `Ctrl` `P` open it or go to its search.

### Changed

- **Launch is one pill.** The Launch button keeps its shape in every state: the task to launch, starting, running on its port with a count of anything else running, or how it ended. It stands in for the Services button while a launched app runs, and its menu lists each task with its command underneath. The confirmation shows what will run as numbered steps, one line each, with the command set apart.
- **The Services tab** lists launched apps apart from what commands left running, one row each with its actions at the end, and offers the last launch again when nothing runs.
- **The agent launches your app without asking you to click Launch.** The `launch` tool's start and restart run at once, and only the permission mode decides whether you're asked first, as it does for a command: Always ask and Accept edits ask (with Allow for this session per task), Approve for me and Bypass permissions don't. Launches from the Launch button still show their plan to confirm.

## [0.16.0] - 2026-11-30

### Added

- **A start surface replaces the New Session dialog.** New session opens in the card with an optional first message, your recent projects with their branch, session count and last use, No project, and Open another folder. The session is made only when you start it, and sends the message if you wrote one. The sidebar's per-project buttons open it with that project picked, and it shows in place of the empty pane when no session is selected.
- **Start a Code session in a new worktree.** In a git repository, a Code session can start on a new branch in a worktree checked out beside the project in `<repo>.worktrees/`. The worktree is made before the session, so a branch git refuses leaves no empty session behind.
- **The agent can start, restart and stop your app.** Code sessions get a `launch` tool that does what the Launch button does. Start and restart open the same confirmation as the button, so you still confirm every launch, even in bypass mode, and restart stops the old app only once you confirm. The tool returns the app's address and latest output so the agent can check a fix worked.

### Changed

- **Code mode is cobalt.** Its lavender-tinted indigo becomes a cobalt accent on cool slate greys, so it sits apart from Research's teal and Write's amber. The app icon, taskbar icon and window background follow.
- The sidebar header in every mode shows just the mode's name in its accent, without the icon tile.

## [0.15.0] - 2026-11-28

### Added

- **Launch button.** A session with a project gets a Launch button that runs the shell tasks in the project's VS Code `.vscode/tasks.json`, starting any `docker-compose` task they depend on first. Each launch shows what will run and asks first, and the files are checked again before anything starts. Compose projects get a private name, are shared between sessions, and are stopped when the session is deleted or Trivium quits, without removing volumes. The Services panel lists infrastructure and launched apps together, and the Code agent knows which parts of `tasks.json` are supported. The button shows only when there is something to launch, a setup with a mistake, or something it launched still running.

### Changed

- **The API proxy no longer needs a key by default.** Apps can connect without a key or with any placeholder one. Settings → API proxy → **Require an API key** brings back the check, and a proxy already set up keeps requiring one after the update until you turn it off. While no key is required, requests addressed by anything but `localhost`, `host.docker.internal` or, with the network allowed, a local IP address are refused unless they carry a valid key, as are requests with another site's `Origin`. A reverse proxy that rewrites `Host` gets past that, so require a key to control who can connect. Browsers still keep other sites' web pages out, with or without a key, since the proxy sends them no CORS headers.
- **Two Triviums with the same profile no longer undo each other's API proxy settings.** Each change is made to the latest saved settings, and a running proxy applies what the other saved from its next request. While it can't read what was saved, it answers requests with 503.

### Fixed

- A tool call or subagent whose arguments ran long made the thread scroll sideways. Its preview now stays one line within the thread, and the full text stays in the step's details.

## [0.14.1] - 2026-11-25

### Changed

- **Orchestrator uses one writer, in the background.** The writer is forked from the session, so it has your own words and corrections rather than a summary. The turn ends when it starts, so you can keep talking to the agent, which answers the writer's questions. While a writer works, Trivium refuses a second one and the agent's own edits and commands that change anything; scouts still run. In Always ask, a writer is refused at once, since no one could approve what it does. The agent no longer writes workflow scripts or splits changes over parallel worktrees on its own.
- A subagent's result says "Reported done" rather than "Finished", since nothing has checked it yet, and Orchestrator's answers name the check that ran and its exit code, or say the work is unverified.

### Fixed

- **Queued messages sometimes stayed queued after a run ended.** Stopping a run held whatever was queued later too, in other runs, with nothing to show for it; now it holds only what is queued at that moment, marks it "Held", and sending, steering, queueing or resending a message lets it go. A session opened just as its run ended could show as running for good, a command or extension that starts no run left the rest of the queue waiting, and a message queued just after the run ended waited for another one. A message on its way keeps its place in the queue and says "Sending", and the queue waits for a steer too, so neither is overtaken or put back out of order.
- **Messages sent while a run was about to start were lost.** A message sent while the context was compacted first, while extensions prepared the run, or as an extension started a run right after the last one, is now queued into that run. A message that can't be sent goes back to the queue or the message box with the error, and steering just as a run ends starts the next run instead of disappearing until then. Messages a stopped run left with pi show above the message box, and keep their session from being reloaded or put to sleep. When a run can't be prepared, what was queued into it starts a run of its own. Two messages sent at once, or one sent just as an extension starts a run, share a run instead of one being lost.
- **Stop and Delete take back messages that have not reached the model.** One still waiting for an extension or for credentials was sent after all once those were done. Stop now returns it to the queue or the message box.
- **A message that could not be sent replaced what you had typed since.** It now goes back in front of it, with its files and images, in the session it was sent from. So does an edited message whose conversation went back before the send failed, and a new session's first message.
- A command is done once what it sends has started, not when some other run does, and its session is not reloaded while it works. Settings that reload sessions no longer do so to one in the middle of an edit, and a session reloaded while it is opened or runs shows its newest state.
- An error in a notification or while updating the thread at the end of a run no longer leaves the session showing as running.
- **A subagent call could run a command past the permission gate.** The `gate` and `acceptance.verify` commands pi-subagents runs after a subagent finishes follow the same rules as the agent's own commands, also in a workflow script and a project's own agents. A workflow whose commands can't be read beforehand asks first, except in Bypass.
- A workflow's patches were not found after a real run, so neither the thread nor the agent saw them. Each is now matched to its writer by the writer's own run, the agent is told where each one is, and a writer whose patch is missing or belongs to another run is named and not integrated.
- A subagent that asked the main agent something showed as failed, stopped counting as running, and could be ended when its session went idle or its settings changed. It now stays running until it reports back, and its question and the agent's answer show in the thread.
- A background subagent whose status was late showed as gone for good. It is looked at again.
- Edits you make while a subagent or a background command works are no longer undone with the session's: such files are marked "may include your edits", reverting everything leaves them, and reverting one asks first.
- The API proxy's `/v1/models` listed models without their limits. Each one now has `context_window` and `max_output_tokens`, Anthropic's `max_input_tokens`, `max_tokens` and `capabilities`, and its input and output modalities.
- A memory file saved with Windows line endings (CRLF) showed no entries on the Memory page. Its entries now show, and adding, editing, moving, deleting and undoing keep the file's line endings.

## [0.14.0] - 2026-11-23

### Added

- **Source Control tab.** The Code panel has one Source Control tab in place of Changes and History: the branch with push and pull, a commit message box the session's model can draft, staged and unstaged files with stage, unstage and discard, merge conflicts, and every branch's history. Commits can name their session in a `Trivium-Session` trailer, which History reads back to link the session. Outside a repository it still lists the session's edits with revert and offers to initialize one.
- **Files tab.** The whole project as a tree with git status, a name filter and git-ignored folders on request.

### Changed

- In Source Control and Files, the picked file opens below the list in the same tab, as its diff or as the whole file with changed lines marked.
- Summary cards hang from the header button as one list over the thread instead of taking room beside it.

## [0.13.1] - 2026-11-18

### Added

- **Orchestrator work mode.** Each project Code session can ask the agent to scout large tasks, split independent work and use one writer by default, with parallel writers in managed worktrees. The main agent applies their patches one at a time and runs checks in the project. Pick the mode in the message box or set how new sessions start in Settings → Code; forks inherit it. Default leaves the system prompt unchanged.
- **Stop one subagent.** A subagent's session has a Stop button while it works inside a workflow or in the background. The rest of the run carries on. A subagent started on its own in the foreground stops with the turn.
- **More in a subagent's session.** Its bottom bar shows the model's thinking level, and a chip says how full its context was. Its own window is titled with the agent and the session it belongs to, and shows a writer's changes as `+113 −12 · 3 files`.

### Changed

- **Subagent views follow the new design.** Hover a subagent's row in the thread for its model, status, branch and work so far. A subagent's session opens beside the thread in place of the side panel, which comes back when you close it. The session counts steps by tool, such as `read 2 · edit 4`, and says Completed or Stopped. The header's agents menu groups subagents into this turn and earlier ones. A kept worktree shows its reason and path in the thread.

### Fixed

- Files changed by a subagent in the project now appear under This session in Changes and can be reverted. A subagent running in the background has its edits picked up when it reports back, when its run ends, or after 30 minutes at the latest; what it changes after that is left to git and is not listed or reverted here. A background subagent whose result never arrives no longer counts as running.
- Code's permission gate is required in native foreground and background children too. They read the current mode from settings, block `.env` files and deny anything that needs approval because no one can answer there. Managed worktrees use their own folder as the project root. Agents that run through another tool's command line, such as Claude Code or Codex, cannot load the gate and launch as before, under that tool's own permissions.

## [0.13.0] - 2026-11-18

### Added

- **Open subagent sessions.** Each subagent appears in the thread with its activity and elapsed time. Click it to see its conversation beside the thread, or Shift-click to open it in a separate window. The session header lists subagents from the current and earlier runs, including background agents.

### Changed

- After the final answer, progress notes and intermediate steps fold under the run's timing line. Open it to see them again.

## [0.12.0] - 2026-11-13

### Changed

- **What the agent says along the way stays in the conversation.** Text a model writes before a tool call used to stream in like the answer and then fold away with its steps once the tool started. It now stays where it was written, shown like the answer, during the run and after it. The tool calls and thinking between two such notes fold into a group of their own, and the line that times the run opens or closes every group at once. A run with nothing said along the way looks as it did.
- Each mode's system prompt tells the model this text is shown, so it keeps it to a sentence or two at turning points and puts the full result in the final reply.

### Fixed

- A project in the sidebar showed only its 8 most recent sessions, with no way to reach older ones. A **Show N more** row under them now lists the rest, and **Show less** folds them back.

## [0.11.0] - 2026-11-10

### Added

- **API proxy.** Settings → API proxy runs a local server that answers OpenAI Chat Completions requests at `/v1/chat/completions` and Anthropic Messages requests at `/v1/messages`, streaming or not, with tool calls, images and thinking. Requests go through pi's model runtime, so every provider and login set up in Trivium is reachable and credentials stay with pi. Apps connect with named keys made on the page; only each key's SHA-256 digest is kept. It listens on this computer only, on port 8787, unless the network is allowed. `tool_choice` only honours `"none"`, images must be base64, `count_tokens` is an estimate, and proxy requests are not counted in Settings → Usage.
- **Shell changes in the Changes view.** A file a bash or PowerShell command rewrote, created or deleted now shows under This session with its diff and a revert button, in a git repository or a plain folder. Checkout, pull, merge and commit record nothing; ignored files, files over 10 MB and nested repositories are left out. The project's own `.git` is never changed.
- **Zoom and pan diagrams.** A drawn diagram fits its frame at first; the wheel or a pinch zooms at the pointer, dragging moves it, and a double-click zooms in or back to fit. A bar under it has zoom out, zoom level, zoom in and fit. The image lightbox uses the same view, so transcript images zoom and drag too.
- **Diagram actions.** Hovering a diagram in a reply shows Download (SVG, or PNG at twice the size on white), Open in side panel (its own Preview tab, with the source under `</>`) and Expand.
- The Preview panel's More menu gains Show in File Explorer (Finder on a Mac).

### Fixed

- Open in VS Code works again on Windows. Trivium now starts VS Code's own executable with `--goto file:line` instead of a `vscode://` link that VS Code couldn't read or that first asked for permission in a window left behind the others.
- The Settings folder buttons say File Explorer on Windows instead of Finder.

## [0.10.0] - 2026-11-09

### Added

- **Diagrams in replies.** Fenced Mermaid and PlantUML blocks in agent replies and subagent results are drawn as diagrams, as the Markdown preview already did. A block is drawn once its fence closes, so a reply still streaming shows the code instead of redrawing a half-written diagram.
- **Open a diagram large.** Click a drawn diagram to open it in the image lightbox, shared with transcript images. A diagram scales up to 3x to fit the screen and sits on white, as it does in the thread.

### Fixed

- The update check no longer fails while GitHub's API is rate limited, which can happen to everyone behind the same proxy. It finds the latest release on GitHub's website instead and checks the download's size.
- In a narrow pane, the summary cards above the thread sat on a lavender band that the user's message showed through. The band is now white, with a short fade at its foot.

## [0.9.0] - 2026-11-06

### Added

- **Long commands move to the background.** A command still running after 10 minutes stops holding up its session: the tool call returns and the command carries on as a service, with its output in a log. When it ends, the session gets a message with the exit code and last output, and the model carries on from there. A timeout the model sets can shorten the wait, but it never kills the command. **Stop** in Services ends it, and a command is ended after 4 hours so a hung one can't run forever.
- **Turn it off per mode.** This comes as the `long-commands` extension under **Settings → Code → Extensions**. With it off, a command holds its call until it ends, and a timeout kills it, as before. The change applies when a session loads. Another extension's `bash` replaces it.

### Fixed

- On Windows, services could vanish from the list and couldn't be stopped there when one process's environment couldn't be read, even a process Trivium didn't start. Only that process is skipped now.

## [0.8.0] - 2026-11-05

### Added

- **Delete from the session menu.** Right-click a session and **Delete session** sits under **Archive session**, so a session no longer has to be archived first. It asks before deleting, moves the session to the Trash, and is unavailable while the session runs.

### Changed

- **Archived is grouped by workspace.** The Archived panel lists sessions under a heading for each folder, with a count. Hover a heading for the full path.
- **History** and **Revert all** are gone from under Changes. Open History from its summary card, and revert files one at a time with each file's own button.

### Fixed

- At **Full width**, the conversation text lined up with the message box's edges. It now keeps the same inset as the other widths.
- Clearing committed files could leave a `git diff` running in the repository when the session's last known commit no longer existed.

## [0.7.0] - 2026-11-04

### Added

- **History in Code's panel.** A new History tab draws every branch, remote branch and tag as a commit graph. Click a commit to see who wrote it, its message and the files it changed, and click a file to read its diff in that commit. A merge shows its changes against its first parent. Open it from the **History** button under Changes or from the summary cards; outside a git repository the tab says so.
- **Revert one file.** Each file under **This session** has its own revert button, which says first when reverting will delete a file the session created. The button under the list is now **Revert all**.

### Changed

- **Keep changes** is gone from Code's panel. A file now leaves **This session** once it is committed, so reverting can't undo committed work. A file changed again after its commit stays until the next one, and staged or gitignored files stay too.

## [0.6.0] - 2026-11-04

### Added

- **Archive sessions.** A session's sidebar menu now archives it instead of deleting it. Archived sessions leave the sidebar and search and wait under **Archived**, the one place to restore or delete a session.
- **Conversation width.** **Settings → General → Appearance** sets how wide the conversation and message box can grow: Standard, Wide, Extra wide or Full width.

### Changed

- Write's panel shows the document as soon as the session reads a Markdown or text file, edits any file, or a path is opened, instead of staying empty until the first change. It uses Code's tabbed panel, with a Review tab while there are edits. File paths in Write's conversation open in the panel, Open in Write opens the note it was sent from, and a panel you closed stays closed while the agent works.

### Fixed

- A dev server left running by a command that just ended still shows as a service when a read of the process list fails.
- On Windows, programs started with `Start-Process` through npm, npx, pnpm, yarn or a `.bat` file now show as services.

## [0.5.0] - 2026-11-03

### Added

- **Diagrams in the Markdown preview.** Fenced `mermaid` blocks, and `plantuml`, `puml` or `uml` blocks, in a Markdown file open in Preview show as diagrams. Mermaid draws inside Trivium and loads only when a document has a Mermaid diagram. PlantUML uses the PlantUML on your computer: the jar `PLANTUML_JAR` names, run with Java, or a `plantuml` command on your PATH. It can use its standard library, such as C4, but not other files or the network. Diagrams show as images, so they never run scripts. A diagram that can't be drawn shows its code and the reason, such as PlantUML not being installed.
- **Skills in Settings.** Each mode's Settings page lists the skills it loads, with where each comes from, its `/skill:` command and any warnings, and a switch that turns one off for that mode only. Create a skill from a name, description and instructions, edit its SKILL.md, delete it to the Trash, or upload a folder, a `.md` file or a `.zip`/`.skill` archive by button or by dropping it on the section. A mode's own skills live in `~/.trivium/apps/<mode>/skills` and replace pi's skill of the same name; **Customize** copies a built-in or package skill there to edit.

### Changed

- A queued message has its own edit button, instead of being edited from a menu.

### Fixed

- The summary cards stay in view above a long conversation in a narrow pane.

## [0.4.0] - 2026-10-31

### Added

- **Split view.** A session can open beside the one on screen: from **Open in split view** in its sidebar menu, by Ctrl/Cmd-clicking it, by dragging it onto either half of the window, or with Ctrl/Cmd+Shift+\, which also closes the split. The focused half has a ring and is the one the keyboard, the sidebar and the side panel act on. A handle resizes the halves, each has a close button, and each mode remembers its split across restarts. In a window too narrow for both, the focused session shows alone with tabs for both.
- **Message queue.** A message sent while the agent runs waits in a queue above the message box and goes out when the run ends, one per run. Each queued message can be steered into the running turn, deleted, or taken back into the message box to edit. Stopping a run holds the queue until you send again.
- **Accept edits** permission mode in Code: edits in the project run without asking; commands ask, except ones that only read.

### Changed

- **Trivium's own permission gate in Code.** Code no longer ships pi-permission-system. Its modes are **Always ask**, **Accept edits**, **Approve for me** (the default) and **Bypass permissions**, and each asks about nothing beyond what its description says. The mode is kept in Trivium's settings and a change reaches running sessions from their next step. `.env` files stay blocked in every mode. On first start Trivium picks the mode closest to the pi-permission-system policy you had.
- **One Changes view.** Code's Git and Changes views are combined: the session's own changes are listed under **This session**, and in a git repository the view also shows the branch, commits to push or pull, and everything else git reports under **Other uncommitted changes**.
- Fetching a built-in provider's models turns on the ones its server lists and turns off the rest, so the model picker offers only models your login is served. Models turned off stay listed in the pi CLI.
- A side panel always leaves the conversation room to read, and a wide sidebar gives way while it is open. In a diff only the lines scroll, so the file's name and buttons stay in view.

### Fixed

- Deleting one queued message no longer clears the whole queue.

## [0.3.1] - 2026-10-29

### Fixed

- **Updating from inside the app on Windows.** **Update and restart** downloaded the new version and quit Trivium, but the step that puts it in place never ran, so Trivium didn't restart and was still the old version when opened again. Copies on 0.2.5 or 0.3.0 have the broken updater and need to download 0.3.1 by hand once; updates from 0.3.1 on install from inside the app.
- On Windows, the unpacked copy of the new version that a failed update left in Trivium's folder (`.trivium-update`) is deleted when Trivium starts.

## [0.3.0] - 2026-10-29

### Added

- **Summary cards beside the conversation.** In Code sessions, one header button shows cards for Services, Git and Changes in a column beside the conversation, each with a few facts. A card opens its view, with the details, as a tab in the side panel.
- **Tabs in the side panel.** The panel holds its views as tabs, as a browser holds pages, with each previewed file in a tab of its own. Closing the last tab hides the panel.

### Changed

- Compacting a conversation, with `/compact` or automatically, no longer clears it from the screen. Earlier messages stay above a **Conversation compacted above** divider, also after reopening the session or restarting Trivium, and exported Markdown keeps them too; the agent works from the summary from there on.
- Compaction shows its progress above the message box until it finishes, automatic compaction included, and **Stop** or Esc stops it.
- A command that leaves several programs running, such as a frontend and a backend, lists one service per program, each with its own ports, address and **Stop** button.
- The Code header's branch button and its branch summary give way to the Git card. Research and Write keep their header button for the Note and Review panels.

### Fixed

- On Windows, programs started with PowerShell's `Start-Process` or cmd's `start` now show as services.

## [0.2.5] - 2026-10-28

### Added

- **Updates from inside the app.** Trivium looks for a new GitHub release at startup and every six hours. When one is out, a row above **Settings** in the sidebar offers it; one click downloads it, checks it against the release's SHA-256 checksum, swaps it in for the current copy and restarts. If the swap fails, the old version is put back. **Settings → About** shows where updating stands, has a **Check now** button and can switch the automatic check off. Copies that can't replace themselves (run from source, the portable EXE, or a folder Trivium can't write to) open the release page instead.
- **Languages.** **Settings → General → Language** offers System, English, 简体中文 and 日本語. System follows the computer's language and falls back to English. The window, toasts, errors, dialogs, notifications, menus, dates and months switch at once. The README is also available in Simplified Chinese and Japanese.
- **Services.** Processes a session's commands leave running, such as dev servers, are listed per session in a **Services** view in Code's side panel, with their command, ports, address and latest output. **Stop** ends the whole process tree, and pages open in Preview or the browser. A green dot in the header and sidebar marks sessions with services running. Services stop when their session is deleted, and on quit after Trivium asks; ones a crash left running are found on the next start.
- **Permission level in the composer.** Pick how much the agent asks before acting from the message box.

### Changed

- The permission levels are now **Always ask**, **Approve for me** (the default, asking only before what is hard to undo) and **Bypass permissions**. The level that asked before commands but not edits is gone; a config still using it shows as your own rules.
- Shortcuts use Ctrl outside macOS wherever they used only Cmd, and keys are written as Ctrl, Alt and Enter there instead of macOS symbols.
- Scrollbars are thinner.

### Fixed

- Text typed into the message box, and attached files, are kept as the session's draft when switching to another session.
- A run that recovered from a failed request, such as a retried 503, no longer shows an error card under its answer.
- A user's own memory extension that registers the same tools as the built-in `@pify/memory`, such as pi-memory, now loads instead of conflicting with it.

## [0.2.0] - 2026-10-28

### Added

- **Memory in every mode.** Built-in [`@pify/memory`](https://www.npmjs.com/package/@pify/memory) keeps a global `MEMORY.md`, one per project in `.pi/memory/MEMORY.md`, and a daily log, and refuses to save credentials. A **Memory** page in the sidebar shows what the agent remembers everywhere, per workspace and in the daily log, with add, edit, move to top, delete with Undo, a Recently deleted list, a load meter, and a per-workspace switch and git exclude.
- **Usage page.** **Settings → Usage** adds up tokens and estimated cost from every session over 7 days, 30 days or all time, with daily bars, breakdowns by mode, model and session, and a calendar of the last 12 months with active days and streak.
- **Connectors page.** **Settings → Connectors** manages MCP servers in pi's global `mcp.json`: add from a command, a URL or pasted `mcpServers` JSON (Claude, Cursor, VS Code), edit, remove, switch off, sign in, and choose how each server's or tool's tools reach the agent.
- **Git in Code sessions.** The header shows the branch, changed-file count and a dot for commits to push or pull; clicking it opens a plain-words branch summary. The side panel gains a Git view with staged, unstaged, untracked and conflicted files and their diffs.
- **Preview panel.** Code's side panel shows Changes, Git or Preview from a **Show in panel** menu. Preview opens project files as tabs: sandboxed HTML with network blocked, Markdown, CSV, text and images, reloading when they change on disk.
- **Reply timing.** Point at a reply to see when it was answered, how long it took, time to first token and tokens a second. The Usage page shows each model's average first-token time and output speed.
- **Queue or steer mid-run.** While a run is going, `↵` queues a follow-up and `⌥↵` steers the current run.
- **Pinning.** Pin projects and sessions from the sidebar's right-click menu. Project headers get their own menu with Pin, New session and Delete all sessions.
- **Windows ZIP builds**, which start faster than the portable EXE because the runtime is extracted once.

### Changed

- Model and thinking effort now live behind one composer button, with effort as a slider and a searchable model list.
- Code, Research and Write are called modes throughout the app. Each Settings and Memory page has its own accent color.
- The sidebar mode title is shown as an accent badge.
- The Daily log's loading rules are laid out as one card.
- An extension's info or warning notice shows once per app run; errors still show every time.
- Windows releases ship as a ZIP only; the portable EXE is no longer built.

### Fixed

- An unchanged message can be sent again as a retry, for example after a usage limit with another model.
- Picking another mode while a session is still loading no longer jumps back to that session's mode.
- A remembered session that was deleted no longer reopens as Code on every launch.
- Toasts' expand and dismiss buttons work on Windows, where the header drag region swallowed the clicks.
- A question an extension asks while its session starts now shows as a dialog instead of leaving the session unopened.
- ChatGPT plan logins list OpenAI's models again.
- A running command that has printed nothing shows "Waiting for output…" instead of an empty line.
- Long answers and questions wrap inside the ask card, and long argument hints in the command menu truncate.

## [0.1.0] - 2026-10-26

First preview release: coding, research and writing in one desktop workspace, powered by the pi agent SDK.

- Three modes with their own models, tools, extensions and running sessions.
- Live agent steps, command output, attachments, questions and approvals.
- Subagent activity, live progress, usage-limit explanations and failed-step counts.
- Copy replies, edit or fork earlier messages, and start a conversation without choosing a folder.
- Review code diffs, preview research notes with sources, and accept or reject tracked writing changes.
- Built-in provider logins, custom model endpoints, MCP support and project trust.

[0.4.0]: https://github.com/SkarnerV/Trivium/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/SkarnerV/Trivium/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/SkarnerV/Trivium/compare/v0.2.5...v0.3.0
[0.2.5]: https://github.com/SkarnerV/Trivium/compare/v0.2.0...v0.2.5
[0.2.0]: https://github.com/SkarnerV/Trivium/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/SkarnerV/Trivium/releases/tag/v0.1.0
