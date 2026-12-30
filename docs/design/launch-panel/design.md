# Launch and the side panel: one icon, one row per service

This records what shipped and why. The boards are in [canvas/](canvas/): `Main` (the window), `States` (a service's
states) and `Corner` (the Launch button). The code is the reference where they differ.

## Why

Launching the app took a split button with notes, a separate Services button, a menu with commands in it and a
confirmation. Each said something true, and together they were a lot to read for "start my app". The aim now is one
thing per place: a name and a button.

## Decisions

1. **One icon for Launch**, blue while nothing runs and green while something does. Its accessible name and tooltip say
   how many services run, so the color is not the only sign.
2. **A row is a name and a button.** The button runs the service or stops it. The command, the log and the address show
   only when the name is clicked.
3. **The menu and the Services tab list the same rows**, so there is one thing to learn.
4. **No confirmation.** A click on Run runs the task. The cost: a project's `tasks.json` can run anything, and only its
   opened row shows the command first. Launch stays off in projects the user doesn't trust, and in undecided ones when
   that is their default.
5. **What you pick from the New tab takes its place**, as a browser's address bar does, so opening something never
   leaves a stray tab behind.

## Launch button

**Now in the control center:** the rows are the first thing in the list that the header's one button opens, and that
button has the green dot, so the icon below is gone. See [subagents](../subagents/design.md). The rest still holds.

An icon in the session header (`Launch.tsx`), shown when there is something to launch, something running or a mistake
in `tasks.json`. It opens a menu 200px wide, which stays open while services start and stop. A name in it opens the
Services tab on that service's command and log.

## Rows

`service-rows.ts` puts them together, tested in `scripts/service-rows.test.ts`: tasks in the file's order, launched
apps whose task is gone from the file, Compose projects, then what commands left running. A row keeps its place and its
key while it starts, runs and stops.

- **Ready:** a blue run button. **Starting** and **stopping:** a spinner. **Running:** a green stop button, red on hover.
- **Failed:** a red mark after the name, and run again. It is the one extra thing in a row: without it, an app that
  crashed would look like one never started.
- **Compose projects** show only while Docker has them. They start with the app that needs them, never alone, and
  stopping one that other sessions share still asks. When Docker can't be reached, the button checks again.

## Services tab

The same rows, with an arrow before each name. Opened, a row shows its command, what starts before it, why it failed,
the end of its output and a link to its page. **Edit tasks.json** stays at the bottom.

## Panel tabs

`PanelTabs.tsx` draws Code's strip.

- **Look:** the current tab is a card on the white strip, with its icon in the accent color, its name, ⋯ and ×. The
  others are an icon and a name, and light up on hover. Source Control keeps its change count and Services its status
  dot.
- **Width:** a tab fits its name, and the current one never shrinks. With more than four, the others share what is left
  evenly, and under 96px show only their icon, with a count or dot, since a letter or two of a name says nothing. Past
  that the strip scrolls and keeps the current tab in view.
- **Mouse:** press selects; a drag past 4px lifts the tab and the others move aside, and where the pointer is
  decides the drop, whatever the tab's width does on becoming current. Middle-click closes.
- **⋯ or right-click:** Close, Close others, Close tabs to the right, then a file's own actions.
- **Keys:** ← → Home End move between tabs, Delete closes the focused one. Ctrl+T opens the New tab, Ctrl+P goes to
  its search, Ctrl+Shift+T reopens the last closed tab.
- **Memory:** each session keeps its tab order and its last ten closed tabs until Trivium restarts, as it keeps
  which tabs are open. A drawn diagram is not remembered when closed: it has no file to open again.

## New tab page

Code's + opens a New tab (`NewTabPage.tsx`); there is one at a time, and + goes back to it. Write keeps a small +
menu, Open a file and Reopen closed tab, as it has no views to offer.

- **Search box**, focused on open. Typing part of a name lists files from the whole project: names starting with
  the text first, then names containing it, then files whose folders do; the typed text is marked. A local address
  such as `localhost:5173` offers Preview instead. Only pages on this computer open there; anything else is taken
  as a file name. ↑ ↓ choose, ↵ opens, Esc clears.
- **Views:** Source Control, Files and Services as tiles with one line each ("2 changes", "1 service running").
  An open one says so and is switched to. A narrow panel lists them one a row.
- **Running:** the addresses running services serve, each one click from a preview. Only shown when something
  runs.
- **Recently closed:** the last five, to reopen.

Whatever is picked takes the New tab's place in the strip; if it is open already, the New tab just closes and
that tab shows. Closing the New tab goes back to the tab it was opened from.

## Where it lives

- `src/renderer/components/Launch.tsx`, `ServicesPanel.tsx`: the icon, its menu, the rows' button, Services.
- `src/renderer/service-rows.ts`: what the rows are.
- `src/renderer/components/PanelTabs.tsx`, `ChangesPanel.tsx`, `NewTabPage.tsx`: the strip and the New tab.
- `src/renderer/panels.ts`: tab order, closed tabs, the file search and local addresses, tested in
  `scripts/panels.test.ts`.
- `src/renderer/store.ts`: opening, closing and reopening tabs, and the New tab becoming what it opens.
