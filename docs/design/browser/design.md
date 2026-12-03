# Browser: one browser for you and the agent, in the side panel

This records what shipped and why. The code is the reference: `src/main/browser.ts` (the pages and how the agent
drives them), `src/main/browser-tool.ts` (the tool), `src/main/browser-snapshot.ts` (how a page is read),
`src/main/browser-input.ts` (keys, addresses and which commands open a browser) and
`src/renderer/components/BrowserPanel.tsx` (the tab).

## Why

Asked for an end-to-end test, an agent starts a browser of its own: a Playwright window, a Puppeteer script, Chrome
by name. The user can't see it in Trivium, can't sign in to it once for every session, and it leaves windows and
processes behind. Code's side panel already holds tabs like a browser's, so the browser belongs there: one place
where the user and the agent look at the same page.

## Decisions

1. **A `<webview>`, not a `WebContentsView`.** A view floats above the window, so every menu, dialog and toast over
   the panel would sit under the page. A webview takes its place among the window's own layers.
2. **The webviews live in a layer on the body and are never moved.** A webview moved in the document loads its page
   again, and the panel unmounts with every session switch and on the Settings page. The page showing sits over its
   tab's slot (z-index 4: above the panel, under menus and dialogs, which start at 10); the others wait beneath the
   window's surface (z-index −1), still drawing, so the agent can work in them from another tab or session.
3. **Main owns the list of pages.** Which session each belongs to, its address, title, console and network. The
   window only draws them, so a page survives a window reload: it loads again where it was.
4. **The agent drives pages through the DevTools protocol** (`webContents.debugger`), with mouse and key events a page
   can't tell from a person's. No remote-debugging port is opened, which would expose Trivium itself.
5. **One `browser` tool with an `action`**, like `launch`, so the agent's tool list stays short.
6. **Pages are read as text first.** A snapshot lists what a person can read and use, each element the agent can act
   on with a ref (`e12`); every action returns the page as it is afterwards, so a model that can't read images works
   as well. Screenshots are for the look, at one image pixel to a CSS pixel so their coordinates are the ones click
   takes.
7. **The agent is steered here, not fenced in.** The tool's prompt guideline says to use it instead of a browser of
   its own; the permission gate asks about a command that would open one (a headed Playwright run, Chrome by name,
   an address handed to the system) in every mode but Bypass. Headless test suites run as before.
8. **Storage of its own.** The pages share `persist:trivium-browser`: sign-ins last across restarts and sessions, apart
   from Trivium's own storage. Pages get no preload, no Node and the sandbox; they may write to the clipboard and
   nothing else (camera, location, notifications are refused). Only http and https pages open.

## How a page is read

The snapshot script runs in an isolated world the page's scripts can't see. It walks the DOM, open shadow roots and
same-origin frames into roles (`button`, `textbox`, `link`, `heading`, `list`, …) with names worked out as a screen
reader would (labels, `aria-label`, `alt`, text), and state (`checked`, `expanded`, `disabled`, `focused`, values).
A `div` a framework made clickable counts as `clickable` when it gets a pointer cursor its parent doesn't have, or a
tabindex. Text runs on with the text beside it but not across a block. Refs stay the same for the same element and
are numbered on across documents, so a ref from an earlier page never names an element in a new one.

## What works on a page whose tab doesn't show

A hidden page still draws, so the agent can work there while the user looks at another tab or session. Two things
the protocol does need the page's tab to have the keyboard or be on screen, and have other routes:

- **Typing** uses `document.execCommand("insertText")` in the page, which fires the same trusted `beforeinput` and
  `input` events. The protocol's `Input.insertText` is the fallback. Date and time fields take their value whole.
- **A viewport screenshot** uses the window's copy of the page (`capturePage`); the protocol's can wait forever on a
  hidden page, such as after a date field takes the focus. Full-page and element screenshots draw the page for the
  picture.

A dialog's translucent scrim doesn't reach a page, which is drawn on a surface of its own, so the page's frame dims
it the same way while a dialog is open.

## The tab

- **Toolbar:** back, forward, reload (stop while loading), and the address bar. A bare `localhost:5173` gets
  `http://`; `example.com` gets `https://`.
- **A new page** shows the start: what this session's services serve, one click each, and what the tab is for.
- **A page that didn't load** says why (`ERR_CONNECTION_REFUSED`) with Try again, rather than Chromium's error page.
- **While the agent works**, the page has a ring, its tab a dot, the toolbar an Agent pill, and each click a ripple
  where it landed. A page the agent opens comes into view in its session's panel.
- **Right-click a tab:** Open in your browser, Developer tools, Clear browsing data.
- **New tab:** a Browser tile (a new page when none is open), and a typed address offers Preview (as before) and
  Browser. A full address such as `https://example.com` offers Browser only.

## Not in this version

- Your own Playwright tests against this browser. It would take a remote-debugging port, which exposes Trivium.
- Research and Write, and subagents' own sessions.
- Cross-origin frames' content in a snapshot (they are listed by address; a screenshot shows them).
