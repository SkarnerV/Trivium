# The design tool: choose a layout by looking at it

This records what shipped and why. The code is the reference: `src/main/design-tool.ts` (the tool and what the
model hears), `src/main/designs.ts` (the drafts), `AskCard.tsx` and `CanvasView.tsx` (choosing).

## Why

The agent could draw a canvas, but only when asked to design, mock up or compare. "Add a settings page" is none of
those, so it described a layout in words or built the first one it thought of. Drawing also took a folder, several
files and coordinates it worked out itself, which made words the easy way.

## Decisions

1. **A tool, not a rule in the system prompt.** The model reads a tool's description where it decides what to call,
   and one call is less work than describing a layout. The canvas block that was in Code's system prompt is gone.
2. **The run waits for the choice.** Building the agent's favorite meanwhile would be faster, but wastes the work
   whenever the user disagrees. "You pick" is one click away.
3. **Trivium lays the boards out.** The model sends pages and sizes; it never writes coordinates or `canvas.json`.
   They are arranged to show as large as they can in the panel, which is taller than it is wide: three desktop pages
   in a row fit at 11%, too small to compare, and stacked at about 30%.
4. **A name is an identity.** The same design name, and in it the same board title, replaces what was there. A
   change to one board costs one board.
5. **Drafts are not the project's.** They are in `~/.trivium/designs/<session>/<design>/` and go when the session
   does, so a design that was turned down leaves nothing in the repository.

## A call

`name`, `boards` (title, HTML, width and height), and optionally `question` and `css`. With a question it waits;
without one it shows the canvas and carries on, for a flow of several screens. `css` is one file that every board
links to, ahead of the board's own styles. New `css` touches the boards that weren't sent, since a board reloads
only when its own file changes.

## Choosing

The question is a `design` dialog through `DialogBroker`, so the sidebar's waiting mark, notifications and Stop work
as for any question. It can be answered on the canvas (**Use this** beside a board's title) or in the conversation:
a board by number, **You pick**, or a change in words. The canvas offers its buttons only while its question is open.
A design's step in the conversation names the board that was picked, and its eye icon opens the canvas again.

## Limits

- Plan mode refuses tools it doesn't know, this one included, so nothing is drawn while planning.
- Subagents don't have it: no one could answer them.
- A fork has its own drafts. It can open the ones drawn before it split off, until that session is deleted.
