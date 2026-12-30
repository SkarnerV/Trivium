# Other agents: run a session on any ACP agent

This spec goes with the Claude Design canvas "Trivium agent picker". Its artboards' sources are in
[canvas/](canvas/): `Main` (a new session, clickable), `Session`, `Settings`, `AddAgent` and `EditAgent` (clickable),
`States` and `SignIn`. They are Design Component files and render on the canvas, not opened on their own.

## Why

Every session ran on pi. People also have plans, settings and habits in other coding agents, and want to work with
those in the same window, without Trivium deciding which ones.

## Decisions

1. **ACP is the only way in.** Trivium speaks version 1 of the [Agent Client Protocol](https://agentclientprotocol.com),
   and its code names no agent. Models, thinking levels, modes, commands and ways to sign in all come from the agent
   itself. The price: what ACP lacks these sessions lack too, and an agent that strays from it can misbehave here.
2. **People add agents.** They come from the [ACP Registry](https://agentclientprotocol.com/registry), an open list
   that other editors read too, or from a command, which Trivium's own agent can find for them. None ship with Trivium,
   and none is downloaded, updated or signed in to until someone clicks.
3. **The agent comes with the model.** Once an agent is ready, the model menu of a new session gets a strip of logos,
   pi first. A logo shows that agent's models, and picking a model picks the agent. With pi alone the menu is as it
   was. Everything else about agents is in Settings › Agent.
4. **A session can change agents, and says what that costs.** An agent holds its own memory of a conversation and can't
   be given another's. So one that takes over gets a record of what it doesn't know, in front of the user's next
   message, up to 16,000 tokens (`handover.ts`). The thread says so before and after: who takes over, on which model,
   how many messages and steps go along and what is left out. pi reads the session file itself. An agent that is picked
   again goes on in its own session, with only what it missed. The first version kept a session with its agent.
5. **The agent's own rules.** It asks for permission itself, and its modes stand where Trivium's permission mode is.
   Trivium's rules, such as blocking `.env` files, don't apply, and Settings says so above the list of agents.
6. **Nothing goes to another provider unasked.** An agent's models can't be asked from outside a session, so titles,
   suggestions and commit messages come from the helper model when one is set. Without one, the title is the agent's
   own or the first line of the first message.

## On screen

- **New session** (`Main`): the strip shows the agents that are ready, each as its logo, or its initial without one.
  The menu keeps one height while the strip shows, so logos don't move under the pointer. A long strip scrolls, and
  opens at the agent in use. Search covers the agent on show, and the thinking slider shows only beside the chosen
  model.
- **A session** (`Session`): the model button carries the agent's logo, and its menu has the strip too. During a run the
  other agents are greyed out. Permission questions use the question card,
  with the agent's own answers. Edit, Fork, steering, Work mode, goals and pi's commands are not there, and the `/`
  menu lists `/name` and the agent's own commands.
- **Settings › Agent** (`Settings`, `States`): each agent's row says Downloading…, Starting…, Ready, Needs sign-in or
  Can't start, with one button for the next step: Sign in, Try again or Update.
- **Add an agent** (`AddAgent`): the ACP Registry, with search, or a name, a command and environment variables, or
  **Ask Trivium**, for an agent the registry lacks and whose command isn't known. It has one box, since a name, a link,
  an install command and a folder all say which agent is meant. A search without a match leads there with what was typed.
- **Edit** (`EditAgent`): the environment, what new sessions start with for the agent's other options, and Remove. One
  added by command can also change its name and command.
- **Sign in** (`SignIn`): the agent's own way, in the browser or in a terminal over the page. With several ways, a
  menu asks which.

| When                            | What shows                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------- |
| The agent isn't signed in       | The run fails with where to sign in, and its row in Settings says Needs sign-in |
| The agent stops, or can't start | The run fails with what the agent wrote, and the next message starts it again   |
| A run fails                     | Retry, which sends the message again at the end, as the agent can't go back     |
| It no longer knows the session  | A line in the thread: the agent doesn't know the messages above                 |
| The agent was removed           | The session stays readable, and sending says to add the agent again             |
| It takes no images              | The message box says so once one is attached                                    |
| The registry can't be reached   | The last copy of the list, or a line with Try again when there is none          |

## How it works

- **The registry.** Read when someone opens the list and the saved copy is over an hour old, and once a day while an
  agent from it is installed, to offer updates. Every field is checked before use. An agent runs from its build for
  this computer, else with `npx`, else with `uvx`. Builds come over HTTPS only and must match the registry's checksum
  when it gives one, and nothing in them may land outside the agent's folder.
- **Starting.** An agent gets Trivium's environment with the login shell's PATH, as an app opened from the Dock has a
  short one, then the variables the registry and the user set. It leads a process group, so what it starts ends with
  it. Each open session has an agent process of its own, which ends when the session unloads or Trivium quits.
- **Looking.** An agent that was added or changed is started once, to see whether it runs, is signed in and what it
  offers. If it can't say that without a session, one is opened in an empty folder, then closed and deleted.
- **Asking Trivium.** The box becomes a message in a new chat, which any model of pi's can follow: which agent it is, the
  registry first, its makers' own documentation, then the `add_agent` tool. The tool saves the agent as the form does,
  waits for the check and says what came of it, so a wrong command can be put right under the same name. It is there
  only in chats, as a project's files have no say in which agents there are. The user sees the command and its variables
  and is asked each time, except in Bypass permissions, and Plan mode refuses it. Keys stay out of the chat: the message says to name the
  one that is needed, and the user enters it in Edit. A check can't tell that one is missing, as some agents start
  without it and fail at the first message.
- **A session.** `AcpSession` stands where pi's `AgentSession` does. What the agent says becomes the events pi's
  sessions send, and the transcript is a session file like pi's in `~/.trivium/sessions/<agent>/`, so the thread,
  search, rename and export need to know nothing of ACP. An entry in that file keeps the agent's id for the session
  and the options chosen. A new session starts its agent at once. One opened again shows its transcript first; its
  agent starts with the next message and takes the session up where it was.
- **Steps.** A tool call is worded by its ACP kind. When an agent gives only its tool's name, such as `bash`, the kind
  comes from that name and the step shows the tool's input. This version of ACP has no field for what a command
  prints, so output that agents send beside their updates (`terminal_output`, `terminal_exit`) is read from there.
- **Changed files.** Agents say that they edit a file, not before they do it. The project is compared with a snapshot
  from before the run, after each tool that may change something and at the end. Files the agent names are its own; for
  any other, Source Control says that it may include the user's edits.

## Left out

- Edit, Fork and steering, which stable ACP has no calls for.
- Trivium's browser, launch and design tools. They could reach these agents over MCP.
- An agent's list of steps to do, and its question forms, which Trivium doesn't announce, so agents ask in text.
- The Usage and Limits pages.

## Code

- `src/shared/acp-agents.ts`: an agent as settings keep it and as the window shows it, and its models' keys.
- `src/main/acp-registry.ts`, `src/main/download.ts`: the registry's list, and downloads.
- `src/main/acp-process.ts`: finds, starts and stops an agent's program.
- `src/main/acp-agents.ts`: adding, checking, signing in to and removing agents.
- `src/main/agent-tool.ts`, `src/renderer/add-agent.ts`: the `add_agent` tool, and the message that asks for it.
- `src/main/acp-session.ts`: a session on an agent. `src/main/host.ts` picks it from the model's key, or from the
  folder a session is saved in.
- `src/main/acp-reply.ts`, `src/main/acp-events.ts`: what the agent says, as messages, steps and questions.
- `src/renderer/components/AgentsGroup.tsx`, `AgentDialog.tsx`: Settings. The strip is in `ModelSelect.tsx`.
- `dev/acp-agent.ts`: a scripted agent, for trying all of this and for the tests in `scripts/acp-*.test.ts` and
  `scripts/host-agents.test.ts`.
