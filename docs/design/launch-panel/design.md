# Launch and the side panel: one quiet pill, tabs like a browser's

This records what shipped and why. The working design is the Claude Design canvas "Trivium Launch and Side
Panel"; its artboards are not kept here, since the code is the reference now and the canvas has drifted from it in
places (its Tabs artboard still shows the + menu the New tab page replaced).

## Why

Launching the app took a split button, a separate Services button and a confirmation that read as a wall of
settings. The side panel's tabs were text labels with no sense of place: you could not reorder them, close several
at once or get back one you closed, and opening a view meant a menu. The aim was graceful, simple and efficient:
fewer controls, each saying more, and a panel that behaves the way people already expect from a browser.

## Decisions

1. **One pill for Launch** that keeps its shape in every state, instead of controls appearing and disappearing.
2. **The confirmation is the plan, in order.** Numbered steps, one line each, the command set apart. Nothing to
   configure in it.
3. **Panel tabs behave like a browser's**: the current tab joins the page below, tabs drag, close by middle-click
   and reopen, and + opens a New tab page rather than a menu.
4. **What you pick from the New tab takes its place**, as a browser's address bar does, so opening something never
   leaves a stray tab behind.
5. **Flat.** Tray-colored surfaces and hairlines; no borders around groups, no shadows except on what floats or is
   being dragged.

## Launch button

One pill in the session header (`Launch.tsx`). Its glyph is play, a spinner while starting, or a dot once running.
Its label is the task: the launched app while one runs, otherwise the last one launched. A small note after it says
how it is doing: `starting`, `:5173` (its port, from the service or its address), `+2` for anything else running,
or `exited 1` / `didn't start`. Running is green; a failure is red.

The main part launches, or opens Services once the app is running or has failed. The chevron opens the task menu:
each task with its command underneath and `· after Database` where it depends on another, then **Edit
tasks.json** and a reload button. While a launched app runs, the pill stands in for the header's Services button.

## Confirmation

Numbered steps (`ol.launch-steps`). Infrastructure first when the task needs it: a check if it is already up,
which services or profiles, "From compose.yaml with .env · images not rebuilt", and a warning when another session
shares it. Then the app: its command in a code block, and one line on where and how it runs ("Git Bash in the
project folder · adds PORT (values hidden)", or "nothing added to the environment"). The confirm button carries
its key, ↵.

## Services tab

Launched apps first, then what commands left running; the two headings show only when both kinds are there. Each
is one row: a status mark, its name, its address, and icon actions at the end (preview, copy, stop) that are faint
until hovered. Nothing running offers the last launch again.

## Panel tabs

`PanelTabs.tsx` draws the strip for Code and Write.

- **Look:** tabs sit on the tray-colored strip. The current one is white and joins the page with curved corners;
  the others part with short hairlines and light up on hover. Each has an icon: a view's own, or a file's kind
  (page, diagram, image, file). Source Control keeps its change count and Services its status dot.
- **Width:** tabs share the strip and shrink. Under 96px a tab shows only its icon, with its count or dot, since a
  letter or two of a name says nothing; only the current tab keeps its close button. Past that the strip scrolls
  and keeps the current tab in view.
- **Mouse:** press selects; a drag past 4px lifts the tab and the others move aside, and where the pointer is
  decides the drop, whatever the tab's width does on becoming current. Middle-click closes.
- **Right-click:** Close, Close others, Close tabs to the right, then a file's own actions.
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

- `src/renderer/components/Launch.tsx`, `ServicesPanel.tsx`: the pill, its menu, the confirmation, Services.
- `src/renderer/components/PanelTabs.tsx`, `ChangesPanel.tsx`, `NewTabPage.tsx`: the strip and the New tab.
- `src/renderer/panels.ts`: tab order, closed tabs, the file search and local addresses, tested in
  `scripts/panels.test.ts`.
- `src/renderer/store.ts`: opening, closing and reopening tabs, and the New tab becoming what it opens.
