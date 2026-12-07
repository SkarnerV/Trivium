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

## Saved sign-ins

`src/main/credentials.ts` holds them; Settings → Code lists them (`CredentialsGroup.tsx`).

- **A site is matched by domain or by regular expression.** `example.com` covers itself and its subdomains, on a dot
  boundary; `localhost:5173` covers that host and port. A regular expression is tested against the whole address.
  Either way the page must be https, or http on this computer.
- **A site has any number of fields**, each a key (`username`, `tenant`, `otp_secret`), the name of the environment
  variable holding its value, and whether it is secret. Settings saves the names, never a value. When several sites
  match a page, regex sites come first, then domains, the longest first; each key is filled from the first site that
  has a value for it.
- **The values live in environment variables.** Trivium takes each one out of its own environment when it starts, or
  when a site names it, so no shell, terminal or process it starts can print it. On Windows it also reads the user's
  and the computer's saved variables again before each fill and when Settings opens, so a change made elsewhere
  applies without a restart; the user's win over the computer's, as in Windows.
- **An existing variable works as it is.** Name it and Settings shows its value. Because Trivium then hides it from
  its terminals, and a change saved here reaches every program, Settings says so under a field whose variable already
  held a value before a site named it. A variable stays hidden after its site is deleted, until Trivium restarts.
- **Variables programs need can't hold a sign-in.** `PATH`, `HOME`, `USERPROFILE`, `USERNAME`, `TEMP` and the like
  (`RESERVED` in `src/shared/credentials.ts`, in any case) would break every terminal once taken out of the
  environment, or hide the user's own name in every path the agent reads. Settings refuses them, and the store
  ignores them even if the settings file names one.
- **Settings edits the user's variables only.** Saving writes a value to the user's environment through Windows
  PowerShell, passing it on standard input, never as an argument. A system variable is set for every account on the
  computer, so Settings shows it read-only and never writes a user variable over it. Elsewhere there is no one place
  that saves variables, so Settings shows the values Trivium started with, read-only.
- **The model never sees a value, and learns of sign-ins only when it needs one.** Most work needs no sign-in, so
  the tool's definition says nothing about them. Only when a page of a saved site shows a sign-in field (a password,
  an email, or an input marked for a username) does the tool add one line after the page, about 25 tokens, naming the
  keys and the placeholder `{{credential:KEY}}`. Given as the whole text of a `type` action, main types the value.
  Every text the tool returns, errors too, has every value Trivium has read replaced with `[credential]`.
- **A value goes only to its own site.** The address is checked again just before typing, and a secret goes only into
  a password field.
- **Only the user says which site gets a value.** Trivium's settings file holds the sites, so the gate refuses the
  agent's edits to it, and shell commands naming it that do more than read, in every mode. A page can't talk the agent
  into adding a site of its own.
- **The gate asks before the first value is typed** in Ask and Edits; "Allow for this session" covers the rest.

What it doesn't stop: an agent with the shell can still read the user's saved environment from the registry or a
shell profile, or change the settings file from a script that doesn't name it (the gate asks about commands in Ask
mode, and Trivium reads the file only when it starts), and a screenshot shows whatever the page shows, a username
included.

## Not in this version

- Your own Playwright tests against this browser. It would take a remote-debugging port, which exposes Trivium.
- Research and Write, and subagents' own sessions.
- Cross-origin frames' content in a snapshot (they are listed by address; a screenshot shows them).
