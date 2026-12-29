# API proxy: a Requests view that shows raw traffic

This spec goes with the Claude Design canvas "Trivium API Proxy Requests". Its artboards' sources are in
[canvas/](canvas/): `Main` (the Requests view, clickable) and `States`. They are Design Component files and
render on the canvas, not opened on their own.

## Why

The proxy translates between an app's OpenAI or Anthropic request and pi's request to the provider, and none of
it was visible. When an app misbehaves through the proxy, the first question is what it sent, what Trivium asked
the provider, and what came back on each side.

## Decisions

1. **Two legs per request.** The app's leg is raw HTTP: method, path, headers in the order and case they were
   sent, the body, the status and headers written back, and the body as written, SSE frames included. The
   provider's leg is what pi reports through `onPayload` (the body it sends), `onResponse` (status and headers)
   and `onProviderStreamEvent` (each parsed event, one JSON per line). Adapters that report no events say so.
2. **On with the proxy, saved on this computer.** **Record requests** is saved with the proxy's options and turns on
   whenever the proxy is turned on, so what apps send can be seen from the start. It can be switched off until
   the next time the proxy starts. Only requests that ask a model for a reply are recorded: `POST` to
   `/v1/chat/completions` or `/v1/messages`. Model lists, token counts, preflights and reads of the log are
   not. The log keeps the newest 200 requests and 64 MB in all, and up to 2 MB of
   each body; the rest is counted, not kept. Each request is saved to
   `~/.trivium/proxy-log/<id>.json` once it ends, read back when Trivium starts, and removed when it is dropped
   from the log, cleared, or cleared with Settings › General › **Clear logs and caches**. Requests still going
   when Trivium quits are not saved.
3. **No secrets.** `Authorization`, `x-api-key` and similar headers keep only their scheme and last four
   characters. The provider's own key never reaches the log: pi adds it after the payload is seen.
4. **Where.** Settings › API proxy gets a **Setup / Requests** switch in its header. **Record requests** is in
   Setup, under **Run the proxy**, with the proxy's other options. Requests has a filter (path, model or
   status), All / Errors, Clear, the list, and the picked request's detail with **Request**, **Response**,
   **Provider request** and **Provider response** tabs, Pretty / Raw, Find, Copy, and Copy as cURL.
5. **Bodies as a tree.** Pretty shows a JSON body as a tree that folds, two levels open, with keys, strings,
   numbers and literals told apart by color, item and key counts on folded nodes, and **Expand all** /
   **Collapse all**. A folded item of a list has a tag in its braces that says what it is: a message's role, a tool's name, or else its type. A stream (SSE frames, or pi's events one JSON per line) shows one row per event: its name
   or type and what it adds (for OpenAI chunks, the delta's text and why it stopped), opening to its own tree.
   Strings past 400 characters are cut, with a button for the rest. A stream has **Events / Combined / Raw** instead:
   Combined is the one response its API would have sent without streaming, open but for its tools, and Copy copies that. It
   reads OpenAI's Chat Completions and Responses and Anthropic's Messages. The choice holds from request to request.
6. **Find in a body.** Each body has a Find box. What holds a match opens, strings cut short show in full, and
   each match is marked, in Raw too. It counts the matches on show; Enter and Shift+Enter step through them.
7. **List beside detail.** Requests uses the full width and height of the Settings page: a 360px list column on
   the left, the picked request in the rest. The page itself doesn't scroll: the column's list of rows and the
   open tab each scroll on their own, so the filters and the request's header line stay in view. Only a window
   too narrow for both stacks them, list on top, and then the two scroll together.
8. **What to read first.** The picked request's header has three levels: tags for its status, stop reason
   and how it went, beside the model; the figures (tokens in and out, time taken, first byte); and one small grey
   line with the number, method and path, time, sizes, key, client address and **Copy as cURL**.
9. **What was said, then the raw parts.** Each tab starts with what its body says. Request and Provider request
   show the messages the turn adds, those after the model's last reply, with a line for how many came before,
   the system prompt and the tools. Response and Provider response show the reply put together from the stream
   or read from the whole response: its text, thinking, tool calls and stop reason, filling in while it streams.
   This reads OpenAI Chat Completions and Anthropic Messages bodies. Under it, **Raw** folds the headers and the
   body as recorded. It is open when nothing could be read out of the body, and while the request is still
   going; opened or closed by hand, that choice holds from request to request.
10. **Tags.** Small tags with 6px corners, like the view's segmented buttons, tell what a request came to by
    color: green it went well, red it failed, amber it needs a look (refused by the provider, closed by the app,
    a retry, going back, a reply cut short by `length` or `max_tokens`), blue it is live or asks for tools, grey
    a plain fact. The list's rows carry the same tags.

## Next: by conversation

Designed on the canvas's `Main` artboard, not built yet. Almost every request comes from an agent, and one
conversation can run to hundreds of requests, so the view is built around conversations and long runs of requests.

- **What a conversation is.** Each request is grouped by the first rule that gives it an id:
  1. **Your grouping fields.** Setup › Server has **Group requests by**, under **Record requests**: one field
     per line, tried in order. A line is a body path such as `metadata.trace_id`, or `header:` and a header
     name such as `header:x-session-id`. The first field the request carries, with a non-empty string or number,
     is its conversation id, as is. Empty by default. Changing it regroups the requests still in the log.
  2. **Its history.** Agents send the whole history with every request, so a request that starts with every
     message of an earlier one continues it. Messages are compared by role, text and tool call ids, ignoring
     `cache_control` and thinking signatures. Trivium keeps a hash of each message list, a few bytes per
     message, so grouping outlives the bodies the log trims. Against the newest request of each conversation:
     - it starts with that request's messages and adds more: the next request of that conversation;
     - it is the same as that request: the same conversation, a retry;
     - it matches partway, past the first message: the same conversation, going back to an earlier point;
     - it matches nothing, or only the first message: a new conversation, with an id like `conv_7Hk2…`.

     A request's first message list includes its system prompt, so a subagent or a side request with its own
     prompt starts a conversation of its own. A history that was compacted no longer matches, so without a
     grouping field it starts a new conversation.

  A request turned away before its messages were read can't be grouped; it sits in **Not part of a conversation**.

- **The picked request is the main area.** It is what people read, so it takes everything right of a
  360px list column, at any width the app has. Settings › API proxy › Requests uses the full width of the
  Settings page. Headers fold away under a **Headers** line inside **Raw**, folded at first, and that choice
  holds from request to request. Previous and next step through the conversation and keep the open tab, so the same
  part of each request can be compared.
- **One column to find a request.** At its top, the open conversation: its first message, the app (from
  `User-Agent`), the model, and its time span, with _1 of 3_. Clicking it swaps the column for the list of
  conversations (first message, app, request count, when it was last active, live or errors) and **Not part of
  a conversation**; picking one swaps back. Under it: the conversation id with a copy button, then Requests,
  Tokens in, Tokens out and Errors.
- **The request map.** One bar per request across the column: height is the tokens sent, color marks failed,
  refused and live requests, and requests no longer kept stay grey. Past about 100 requests the bars touch.
  Clicking a bar picks that request. A shortened history shows as a drop in height.
- **One row per request.** The conversation is a flat list of its requests, newest first, one line each:
  number, status, stop reason, tokens in and time taken. The time, model, tokens out and sizes are in the
  picked request's header line. Requests aren't grouped by your messages; the numbers come straight from the
  bodies, and the picked request reads its own messages and reply out of its bodies (decision 9). **Errors** narrows the list. **All requests** puts every request in the column, two lines
  each: method and path with the status, then app, request number and time.
- **Memory.** Requests that resend the history are large, so 200 entries is too few for one conversation.
  Storing each turn's body as what it adds to the turn before would let the log keep far more turns in the
  same 64 MB.

### Reading the log from an agent

Three GET routes on the proxy's port, admitted as model requests are: a key only when Require a key is on,
and otherwise only from this computer or an address the proxy listens on. Every response the proxy
sends back carries `x-trivium-request-id` and `x-trivium-conversation-id`, so an agent always has both ids.

- `GET /trivium/v1/conversations/{id}/requests`: the conversation's requests, oldest first: `id`, `time`,
  `path`, `model`, `status`, `durationMs`. The id is the grouping field's value, so an agent can ask with its
  own trace id, or a `conv_…` id from history. Values with `/` must be URL-encoded.
- `GET /trivium/v1/requests/{id}/request`: what the agent sent: `method`, `path`, `headers` (keys masked),
  `body`.
- `GET /trivium/v1/requests/{id}/response`: what the agent got back: `status`, `headers`, `body`.

`body` is parsed JSON when the body was JSON, otherwise its text as recorded; a stream is its SSE text. Errors are
`{"error": "…"}`: 401 for a missing or wrong key when one is required, 403 for a caller turned away, 404 for an unknown id or a request the log no longer keeps.

Setup has a **Let an agent read the requests** section: a prompt, in English, that names this proxy's base URL,
the two id headers and the three routes with what each returns, with a **Copy prompt** button. It asks the agent
to send a key only when Require a key is on, and holds none; the person adds one, since keys are shown only when
made.

## States

Recording off; recording with nothing yet; a provider that refused (its status passed on, marked as the
provider's); a request still streaming, which fills in as it goes; a body past 2 MB, kept in part; an app that
hung up before the end (**Closed by the app**).

## Code

- `src/main/proxy-log.ts`: the log and a request's recording.
- `src/main/proxy.ts`: records each request while `record` is on, and passes pi's hooks.
- `src/renderer/json-structure.ts`: reads a body as JSON, SSE frames or JSON lines, and sums up an event.
- `src/renderer/model-messages.ts`: reads a request's turn and a model's reply out of those bodies, and combines a
  stream into one response.
- `src/renderer/components/JsonView.tsx`: the tree.
- `src/renderer/components/ProxyRequests.tsx`: the view. IPC: `proxyLog`, `proxyExchange`, `clearProxyLog`,
  and the `proxy_log` / `proxy_log_cleared` events.
