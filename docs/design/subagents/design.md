# Subagents on any agent

**A proposal, of which the control center (`ControlCenter.tsx`) and tasks for another agent (`agent-tasks.ts`) are
built.** It goes with the Claude Design canvas
[Trivium subagents on any agent](https://claude.ai/artifact/LPj5jVHmqi5eo2ojxGPdGt), whose sources are in
[canvas/](canvas/), without the two header layouts that weren't picked. It builds on running sessions on any ACP agent, which is on the `acp-agents` branch, and replaces
the subagent views described in [orchestrator-ui](../orchestrator-ui/design.md).

## Why

The subagent views were drawn for pi's own children. Each has a round mark picked from its role (`scout`, `worker`,
`reviewer`), two lines of text, a pill, a word and a time. A subagent on another agent has no such role, may not say
which model it uses, and may ask the user for permission, which these views have no place for.

It can come about in two ways, and both look the same on screen:

- **An agent starts its own.** ACP has had stable support for this since November 2026: each subagent is a child
  session with its own messages, steps and permission requests.
- **Trivium hands a task to another agent.** The main agent runs on pi, say, and Codex writes the change.

## Decisions

1. **The logo says who, the mark at the end says how it goes.** The logo is the agent's, as in the model menu, or its
   initial without one. pi keeps its robot. Role icons go.
2. **One row, everywhere**: in the thread, in the control center and inside another subagent. It has a name, what it is
   doing now or what it found, a time and the mark. One line, like the steps around it.
3. **Amber means that you are needed.** Only a permission request is amber. A question to the main agent is not.
4. **What isn't known isn't shown.** No model, no tokens, no role: the line is left out, with nothing in its place.
   Without a model, the agent's name stands there.
5. **A question shows once.** It is in the thread, under the rows, and names its subagent. While that subagent is open,
   the question is there instead, as number keys answer it and two would compete for them.
6. **Subagents are read-only**, whichever agent runs them. ACP doesn't let an app write to a child session, and one rule
   is easier to learn than two. T3 Code gives the ones it starts a message box; that could come later.
7. **Another agent gets tasks only if the user allows it.** Handing over a task sends the project's code to another
   provider and uses its plan. The switch is in Settings › Agent › Edit and starts off. There is no picker in the
   message box: "have Codex write it" is enough, as the main agent is told which agents take tasks.
8. **One button in the header, the control center.** Search, Launch, the summary cards and the subagents each had a
   button there, in three different looks. Now there is one, always in the same place, and what it opens has all of
   them. Two others were drawn: a toolbar of four alike icons, where a permission request is only a dot, and news in
   words beside three icons, which stays the wider of the two.
9. **Launch is first in it, and runs from there.** Each service has the button it has today, so launching the app is
   still two clicks: open, run. Being first, it stays put however many subagents there are.

## On screen

- **In the thread** (`Main`, `Done`): a line such as "4 subagents, 2 working, 1 done", over a row each. It folds once
  they are done.
- **Open** (`Panel`): beside the thread, as today. The header has the logo, the name and the agent. A nested one also
  has its parent's name, which goes back to it. The bar at the bottom has the model, how it is doing, and Stop.
- **Asking** (`Approval`, `Ask`): the row, the header's button and the sidebar all say so, and the question's own title
  opens the subagent.
- **The control center's button** (`Main`, `Menu`): today's summary icon, with a green dot while a service runs. Before
  it, in words and with the rows' own mark, "1 needs approval" or else "2 working", and nothing once none is at work: one
  that is queued, or waits for the main agent, isn't. It counts the session's own subagents, not theirs, but an approval
  counts at any depth. No border.
- **The control center** (`Menu`), from the top:
  - **Launch:** a row for each service, with its port while it runs and a button to launch or stop it. The list stays
    open meanwhile. The name opens the command and log in the Services tab. Without a service there is no such part.
  - **Subagents:** the same rows as in the thread, with nested ones indented. Those from before the user's last message
    fold into "2 earlier", unless they still work in the background.
  - **Source Control**, **Files** and **Find in conversation:** a line each. The first two open their tab in the panel.
- **Pointing at a row** (`Details`): the agent, model, thinking level, branch, tools and tokens, as far as known.

Gone from today's views: role icons, the stack of marks, the tray around the rows, the "Runs on its own" pill on rows,
the All/Working filter, the hints at the foot of the list, the status that stood both above and below an open subagent,
and the header's own buttons for search, Launch and the summary cards.

| When                               | The row says                    | Mark         |
| ---------------------------------- | ------------------------------- | ------------ |
| It waits for a slot or another one | Queued, and what it waits for   | dashed ring  |
| It works                           | Its step now, or Working        | turning ring |
| It asks the user                   | Needs approval, and the command | amber "!"    |
| It asks the main agent             | Waiting, and the question       | pause        |
| It is done                         | The first line of its answer    | tick         |
| It failed                          | Failed, and why                 | cross        |
| The user stopped it                | Stopped                         | square       |
| Its agent closed without a word    | Unknown, never Failed or Done   | dash         |

## What ACP tells

| On screen        | From                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------- |
| Name             | `title` of `subagent_update`; without one, "Codex subagent"                           |
| Logo             | The agent that runs the parent session, as ACP names none for a child                 |
| How it is doing  | `state`: `running`, `requires_action`, `idle` with a `stopReason`, or `unknown`       |
| What it is doing | The latest tool call of the child's session                                           |
| The task         | The `session_message` its parent sent it                                              |
| Model, tokens    | The child's `config_option_update` and `usage_update`, when it sends them             |
| Time             | Trivium's own clock, as ACP sends none                                                |
| Stop             | Only with `capabilities.cancel`; without it, stopping the main thread is the only way |
| Permission       | A request with the child's session id                                                 |

pi's children keep what they have: the name is the label, or the first line of the task, and the role is in the card.

## What it takes

1. **The views**, for pi's children as they are now. This needs no new data and can ship first.
2. **The control center**, from what the header's four buttons already knew. **Built**, for pi's children: the approval
   and nested rows come with step 3. Its rows are the new ones, while the thread still has the old ones until step 1.
3. **An ACP agent's own subagents**: announce `clientCapabilities.subagents`, and give each child session its own
   transcript beside its parent's. The SDK in use has the types.
4. **Tasks for another agent**: a tool for pi's main agent that starts an ACP session, and the switch in Settings.
   **Built**: the main agent waits for the answer or lets the agent go on in the background, and the agent's logo stands
   in today's rows. A task in the background lives in Trivium's own process, so its row keeps up with what it does, and
   it ends with Trivium. A message brings its answer and starts a run, as a background command's does. One that the user
   stopped, or that Trivium was closed on, starts none: the main agent reads of it with the next message. A second
   message to the same subagent is not there yet.
   `pi-subagents` can already run Codex, Claude Code and Cursor
   through their command lines, but only those by name, one task at a time, and with Codex's approvals off, so it is not
   the way to any ACP agent or to a permission request.

## Left out

- Writing to a subagent.
- Tasks handed out by a main agent that isn't pi. Trivium could offer the tool over MCP.
- Choosing the agent for each role, such as reviewer.
