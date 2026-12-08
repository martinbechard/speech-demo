# React chat widget demo

A plain React + Vite workspace with a floating shadcn/ui chat panel. OpenAI responses stream through the Vercel AI SDK using a separate Node/Express endpoint. There is no Next.js runtime and no AI Gateway requirement.

## Run

Use Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev
```

Open http://127.0.0.1:3100. The server reads `OPENAI_API_KEY` from `.env.local`, then `.env`, without overriding an existing process variable. Keep the key server-side; never use a `VITE_` prefix. Restart after editing environment files.

```sh
pnpm typecheck
pnpm lint
pnpm build
pnpm start
```

`pnpm start` (or `pnpm start node`) serves the built frontend and Node API.
To use the equivalent Python/LangGraph service, install Python 3.11+ dependencies once:

```sh
python3 -m venv .venv
.venv/bin/pip install -r python_service/requirements.txt
pnpm start python
```

Both implementations use **the same port**, default 3100 (`PORT` overrides it),
and read the same `.env.local` / `.env` files. **Every start stops any process
listening on the selected TCP port**, first with SIGTERM and then SIGKILL if it
has not exited within two seconds. The launcher requires `lsof` (macOS/Linux).
`HOST` defaults to `127.0.0.1`; `PYTHON` can select another Python executable.

`pnpm dev node` uses Vite development middleware. `pnpm dev python` builds and
watches the frontend and reloads Python source; refresh the browser after a
frontend rebuild (no Vite HMR in Python mode). Python startup builds the frontend
if `dist/index.html` is missing; production otherwise uses the existing build.

The Python service implements chat SSE, browser tools, page tools, web search,
cost metadata, the voice agent, Live/Realtime sessions, and Whisper under the
same API paths. LangGraph controls the model → server tools → model loop, bounded
to five model calls. Browser navigation and questionnaires end the request and
resume from the tool outputs sent by the widget. OpenAI requests use the Responses
API directly inside graph nodes; no Node API process is needed in Python mode.
See `python_service/` for the implementation.

Run Python checks with `.venv/bin/python -m unittest discover -s python_service/tests -v`.

## Components and examples

The chat uses the official [shadcn chat pattern](https://ui.shadcn.com/docs/ai-elements/base/chat) and [tool pattern](https://ui.shadcn.com/docs/ai-elements/base/tool). Existing Message Scroller, Message, Bubble, Input Group, Trace, and Code Block components are reused. The tool pattern is adapted so inputs are expandable while a call runs and results are expandable when it finishes.

- `components/chat-widget.tsx`: reusable launcher and panel; conversation stays mounted when minimized. New chat resets the conversation.
- `components/chat.tsx`: AI SDK `useChat`, messages, model selector, stop/retry, and questionnaires.
- `components/parts/tool-details.tsx`: expandable tool inputs, outputs, and errors.
- `src/main.tsx`: illustrative workspace with sample data and tool-controlled navigation that preserves active voice connections.
- `server/chat.ts`: streaming handler, model allowlist, validation, and tool execution.
- `server/index.ts`: environment loading, HTTP streaming, Vite development middleware, and production static hosting.
- `lib/models.ts`: Luna 6, Sol 6.2, and Astra 6; first model is the default.
- `tools/`: Page reading, workspace navigation, OpenAI web search, and interactive questions.

This uses the AI SDK protocol, not AG-UI. Conversations and the selected model are saved in sessionStorage and restored on refresh or same-origin page navigation in the same browser tab. New chat clears the saved conversation. The dummy workspace has no persisted project or team data.

## Tools

The configured tools are `get_current_page_path` (current path and query string only), `read_page` (current page snapshot), `navigate` (host-approved destinations), `ask_user` (interactive clarification), and `web_search` (OpenAI search). Python text chat also exposes `customer_form` when the Customers form is mounted. Python live voice uses lookup tools plus final navigation/form actions; it asks clarifying questions in speech. The deferred Node implementation retains its original tool registry. Search is registered for `openai/` model IDs, which includes all configured models.

See [Tools in the design guide](public/design.html#tools) for inputs, execution ownership, source locations, and instructions for adding server, browser, and interactive tools. The guide covers registration, result rendering, voice support, and verification, with a minimal server-tool example.

### Front-end tool handling

| Tool | Execution | Front-end responsibility |
| --- | --- | --- |
| `get_current_page_path` | Server returns `{ path }` from the current request snapshot, including query parameters. | Capture page context and render the tool result; no page text is returned by this tool. |
| `read_page` | Server returns the request's title, path, visible text, and capture time. | Capture the permitted page region and render the result. |
| `navigate` | Browser action; no server `execute`. | Validate the host destination, queue navigation, and invoke the host callback after the reply/playback wait. |
| `customer_form` | Python text chat requests a browser form action; only available on Customers. | Fill Name, Company, City and Email, optionally submit through the same validation as Add customer, and return the actual result via `addToolOutput`. |
| `ask_user` | User interaction; no server `execute`. | Show a questionnaire with three choices per question plus free text, then return question/answer pairs. Text chat only. |
| `web_search` | OpenAI provider tool. | Render search activity and sources; never execute the search again in the browser. |

Text chat uses AI SDK `useChat` and typed tool message parts. The navigation handler and questionnaire submit results through `addToolOutput`, preserving `toolCallId`. Completed calls can trigger automatic model continuation, except when the last assistant message contains navigation. Text navigation waits for streaming to finish and successfully saves the conversation before invoking `onNavigate`; failures become tool errors.

```mermaid
sequenceDiagram
    participant UI as Browser chat
    participant API as Agent server
    participant Model as Model/provider
    UI->>API: Messages, destinations, page snapshot
    API->>Model: Request with tool registry
    Model-->>API: Tool call
    alt Server or provider tool
        API-->>UI: Stream tool result
    else Navigation or questionnaire
        API-->>UI: Stream tool input and call ID
        UI->>UI: Validate navigation or collect answers
        UI->>UI: addToolOutput with matching call ID
        alt Questionnaire complete
            UI->>API: Continue model response
        else Navigation queued
            UI->>UI: Wait for stream, save conversation, navigate
        end
    end
```

Live voice uses a different path: a client delegation calls `/api/speech/agent`, which returns JSON containing text, cost, tool names, and an optional destination. The browser sends commentary back to voice and handles navigation itself; it does not use text chat's `addToolOutput` or render backend tool traces. Navigation waits for 1.8 seconds of quiet audio/captions with no backend work in flight, without requiring new speech. A new delegation preserves a queued destination; a later navigation result replaces it. Stopping voice cancels the queue.

Both page tools use snapshots captured at request start. `get_current_page_path` is available when the user asks about their location; the agent does not automatically verify or announce arrival after navigation. The result describes the page captured for that request. Restored sessions do not replay navigation or unfinished tool calls.

See [Front-end tool-call handling](public/design.html#frontend-tool-calls) for the separate text and voice lifecycles, rendering states, persistence, error handling, and source locations.

## PrimeFaces + Quarkus demo

A second Fieldwork UI embeds the same React chat in Java-rendered PrimeFaces pages. React runs on port **3100**; PrimeFaces + Quarkus runs on **3200**. Each sidebar has a small identifying tagline. See [the Java demo instructions](primefaces-demo/README.md) for building, running, and the Java-to-AI-service integration.

## Security

The chat endpoint is unauthenticated and uses the configured OpenAI account. Before exposing it publicly, add authentication and rate limits. Requests are limited to 1 MB, allowed models, bounded output tokens and tool steps. Client disconnects cancel generation.

MIT — see LICENSE.

## Voice input

Use the cog beside the widget’s +/− buttons to select a voice mode. The choice is saved in localStorage:

- **Browser speech-to-text:** native browser recognition, no OpenAI key. Fills the draft; nothing sends automatically.
- **OpenAI Whisper:** records audio, then uploads it to the server’s `/api/speech/whisper` endpoint when stopped. The server uses `whisper-1`; Send automatically stops recording, waits for transcription, and sends the result. You can also stop separately to review the draft.
- **OpenAI real-time dictation:** streams microphone audio to a transcription-only WebRTC session with `gpt-live-transcribe`. Partial words appear in the draft. Send automatically stops recording and waits for the final transcript before sending. You can also stop separately to review the draft. It never speaks back. Optional **Keep connection primed** prepares and reuses the connection while this chat is open, including between messages. Priming does not request microphone access: the audio sender has no track until Record is pressed. Stop/Send detaches the track and stops capture. Switching modes, turning priming off, minimizing, or starting a new chat closes the connection. The setting defaults off and is saved locally. Wait for Listening before speaking; the first microphone permission request can still add delay.
- **GPT-Live-1.1 conversation:** starts a separate full-duplex voice session with audio playback and captions. Uses `gpt-live-1.1` client delegation to the server-side Vercel AI SDK agent, with the selected chat model and shared navigation, page-reading, and supported web-search tools. The backend receives text-chat context, voice transcripts, current page, and completed task summaries. Clarification is spoken rather than displayed as an interactive questionnaire. Voice tool activity appears in the message scroller. End conversation closes the session; minimizing or changing modes also ends it.

The three OpenAI modes use the existing server-side OpenAI credential. Keys and short-lived credentials are never sent to the frontend. Microphone permission is required. Live modes require WebRTC and model access; sessions start only when you press the microphone/start control. Whisper is limited to 24 MB per recording. Switching mode or minimizing during dictation cancels unfinished recording/transcription; completed draft text remains.

References: [Whisper/file transcription](https://developers.openai.com/api/docs/guides/speech-to-text), [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription), [GPT-Live WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?api=live).


## Host-controlled navigation

```tsx
<ChatWidget
  storageKey="my-app:assistant"
  destinations={[
    { id: "projects", label: "Projects", url: "/projects" },
    { id: "team", label: "Team", url: "/team" },
  ]}
  onNavigate={(url) => window.location.assign(url)}
/>
```

No router is required. The host supplies the destination list and callback; a router-based host can provide its own callback instead. The `navigate` tool accepts a destination ID, resolves it against the host list, and rejects external origins and non-HTTP URLs. It waits for the current response to finish and saves tool results before calling the host. If storage fails, tool navigation is cancelled with an error rather than losing history. Callback errors are shown in the chat. The tool result records a navigation request, not proof that the destination loaded.

Embed the widget with the same storage key on every destination page. The host must serve those URLs (the demo server already does). Session storage is tab- and origin-scoped; it does not transfer history to another domain. The panel's open state is also restored. Unfinished calls are not automatically replayed after reload, and unsent drafts are restored from session storage.

Run persistence and navigation checks with `node --import tsx --test tests/chat-session.test.ts`.

### Page and conversation context

Live sessions are seeded with recent user/assistant history and the current app title/path. Switching back to text or dictation keeps voice turns in the chat history. Navigation updates the running voice session's page identity. The shared `read_page` tool returns a fresh snapshot captured for each backend request, limited to visible text inside `data-assistant-page`; it excludes the assistant panel, hidden content, form fields, editable content, and `data-assistant-private` regions. It cannot read other tabs. After navigation, a subsequent request captures the new page.

### Live delegation settings and protocol

Open **Chat settings → Delegation** to choose the backend model (Luna 6, Sol 6.2, or Astra 6) and thinking level (Model default, Low, Medium, High). **Use chat model** follows the composer selector. Settings persist locally under the widget storage key plus `:delegation`. Changes apply to the next backend request, including during an active Live session; running requests retain their captured settings. Ordinary typed chat and the Live speech model are unchanged.

The Python `/api/speech/agent` contract accepts optional `reasoningEffort`, validates it, and forwards it as Responses `reasoning.effort` on every backend step. Model default omits that field. Backend trace events record the resolved model and thinking level. Node thinking-level forwarding remains a documented follow-up; use Python for these experiments. Opt-in navigation tests also accept `NAVIGATION_TEST_THINKING=low|medium|high`.

Protocol audit (2026-12-07): the [official client delegation guide](https://developers.openai.com/api/docs/guides/live-delegation#configure-client-delegation) matches our `delegation: {type: "client"}` configuration. The browser receives `session.delegation.created`, captures application context, and calls our Python service. That service supplies its own backend instructions, tools, selected model, and structured final-action schema. Results use the original delegation ID in commentary/thinking append events. The Live model decides whether to initiate delegation; a spoken promise is not evidence that it did. Changing the delegated model or thinking level only affects requests after that event.

A [November 22 community bug report](https://community.openai.com/t/gpt-live-1-1-the-voice-model-announces-a-backend-action-without-delegating-so-the-tool-is-never-called/1419303) describes GPT-Live 1.1 announcing backend actions without delegating, despite explicit prompting. That report uses Responses delegation, whereas this app uses client delegation. It is corroborating user evidence, not an official confirmation of our root cause. In a related [client delegate-only feature request](https://community.openai.com/t/feature-request-gpt-live-delegate-only-mode-model-hears-and-reports-speaks-only-appended-commentary/1408207), support acknowledged the request but gave no timeline. No fallback routing or navigation timing change was introduced by this settings update.

### Optional cost display

**Display costs** is off by default and saved locally. One pill beside the microphone shows cumulative estimated USD for the connection. Starting a new voice/transcription connection, a Whisper recording, or New chat resets it. Stopping Live closes the connection (no paid standby) and leaves its final total visible. Duplicate cumulative Live usage reports replace the previous audio amount; late results from an older connection cannot change the new total.

Live settings include an inactivity timeout in seconds (default 60, 0 disables). Only nonempty input/output transcript deltas refresh it. On expiry, the microphone stops and the Live session closes; click the voice button to reconnect. A muted status entry in the conversation says “Voice streaming ended due to inactivity.” Other session endings say “Voice streaming ended.” These local data entries persist with chat history, are emitted once per started session, and are not sent to the model as speech or tool calls. Usage updates and backend traces do not reset the timer. Internal backend progress traces are not displayed.

Estimates use OpenAI Standard rates verified on 2026-12-04: selected model input/output/cache usage, web-search calls, Live audio at $0.05/minute, live transcription at $0.017/minute, and Whisper at $0.006/minute. Transcription uses reported duration when available, otherwise recorded microphone duration. Live standby is not configured. Costs are estimates rather than invoices: missing usage, failed/aborted requests, account discounts, and future rate changes can cause differences. Usage is tracked even when pills are hidden, so toggling display does not reset it. Source: https://developers.openai.com/api/docs/pricing

When GPT-Live is selected, a black circular waveform button appears beside the dictation microphone. It starts voice, shows a spinner while connecting, and becomes a stop control during a session. The text composer remains available. The microphone uses browser dictation in this mode and is disabled while live voice owns the microphone. Other configured dictation modes retain their existing microphone behavior.

Design documentation: [Fieldwork hybrid application design](public/design.html), served at http://127.0.0.1:3100/design.html. Includes session persistence and deployment, sequence, component, and activity diagrams.

Live navigation results are delivered as silent `session.thinking.append` context, rather than spoken commentary, so they do not force a second acknowledgement. Other backend answers still use `session.commentary.append`. Reconnection supplies the current page once and queues early delegations until fresh user speech is transcribed. The request includes the current page path; a page-check tool call is not required to obtain that snapshot. Overlapping speech fragments stay grouped by speaker unless a completed intervening reply marks a new exchange. Only the latest user message is a scroll anchor.

### Real-model navigation checks

The opt-in `tests/navigation-live.test.ts` sends requests through `/api/speech/agent` and requires a validated final `navigation` action with the expected destination, without a `navigate` tool call. It covers English, French, and a retry using history, with Sol 6.2 by default. Run against the Python service:

```sh
RUN_LIVE_NAVIGATION_TESTS=1 node --import tsx --test tests/navigation-live.test.ts
```

Set `NAVIGATION_TEST_BASE_URL` to the running service origin and `NAVIGATION_TEST_MODEL` to another supported model if needed. These checks use the service's configured API credentials and incur model charges; the normal test suite skips them. They verify final action selection, not Live microphone delegation, audio playback, or browser page loading. `tests/voice-delegation.test.ts` separately checks both transcript/delegation event orders and duplicate suppression. Navigation still requires the Live model to emit a client delegation.

Python is currently the primary backend. Deferred Node work is tracked in [Python service Node follow-ups](python_service/NODE_FOLLOWUPS.md). Voice delegation now sends an explicit `currentRequest` and excludes duplicate live transcript messages from the separate history field. Reconnect includes a final instruction boundary marking restored messages as historical, with no pending request.

### Python voice reply contract

`POST /api/speech/agent` returns one complete JSON reply with `text`, `navigation` (either `null` or `{ "destination": "customer" }`), `costUsd`, and the names of any lookup tools used. Python requests a strict Responses API JSON schema whose destination enum comes from the host allowlist, then validates the final reply again. Voice navigation is no longer a tool; typed chat retains its existing tool protocol. Page-reading and web-search tools still run before the final voice reply. Malformed, incomplete, refused, or unfinished tool responses never expose a navigation action.

The browser consumes the complete HTTP response, validates the action and same-origin destination, and queues it until the existing quiet interval finishes. Late user transcript content holds pending navigation and automatically reconciles the same delegated request with the full updated sentence. A 350 ms caption settling interval coalesces updates; only a current result can pass the existing 1.8-second quiet gate. Corrections and cancellation therefore take effect without requiring another Live delegation. Completed form submissions and completed navigation are not replayed. Navigation acknowledgements remain silent backend context, avoiding an extra spoken confirmation. This change does not supply a reliable speech-end event or replace Live delegation/turn detection.

Node remains deferred and returns the legacy `destination` shape. The shared frontend supports that legacy shape without treating an invalid new `navigation` object as a legacy response.

### Customers form

Open `/customer.html` (now labelled **Customers**). Choose **Add customer** to open the form dialog. The form supports manual entry and Python chatbot control in text and live voice; assistant form actions open it automatically, and a successful save closes it. Closing without saving keeps the draft for this page session. The dialog is non-modal so the assistant remains usable. Select a row using its radio button, then choose **Delete** to remove that customer. Deletions, including seeded samples, persist in this browser. Name and a valid email are required; company and city are optional. New customers are stored in this browser under `fieldwork:customers:v1`, alongside five seeded sample rows. No customer database or server file is used. Clearing browser storage removes added demo rows and restores deleted samples. Use fictional details.

Examples:
- “Fill the form with Jamie Lane, Sample Labs, Ottawa, jamie.lane@example.com. Do not save yet.”
- “Change the city to Toronto.”
- “Add this customer.”

The assistant receives only this explicitly registered form's four current field values in `pageContext.customerForm`. Other page inputs remain excluded. Text uses `customer_form` with `{fields: {name, company, city, email}, submit}`; nullable field values preserve the existing value, and empty strings clear it. Voice returns the same action in the final `customerForm` field, with `navigation: null`. The browser uses the visible form controller, validates required fields/email, rejects duplicate emails, saves, updates the table, and reports `filled`, `added`, `invalid`, or `unavailable`. It reports success only after browser storage succeeds. Form actions cannot run after leaving Customers or be combined with navigation in one voice reply. Interrupted tool calls are not replayed on reload.

Verification: `tests/customer-form.test.ts`, `python_service/tests/test_customer_form.py`, and opt-in real-model checks with `RUN_LIVE_CUSTOMER_TESTS=1 node --import tsx --test tests/customer-form-live.test.ts`. Node service form support is deferred in `python_service/NODE_FOLLOWUPS.md`.


### Browser navigation tracing

Tracing is active in the shared browser widget. After a hesitant voice navigation, open **Chat settings → Diagnostics → Download browser trace**. Clear the trace before a focused reproduction if desired. The JSON stays local until you share it. It includes short user/assistant transcript excerpts (which can contain details you spoke), active request excerpts, IDs, and timings; it does not include microphone audio, full page snapshots, form snapshots, API keys, or request headers.

The latest 600 events are retained in this tab's `sessionStorage` under `fieldwork:browser-trace:v1`, surviving same-tab page changes and reloads. Each string detail is capped at 600 characters. Old entries roll off; sequence numbers show ordering across page loads. If storage is blocked, the current page's in-memory trace can still be downloaded, but it cannot survive navigation. No trace is uploaded automatically.

For DevTools, use `window.fieldworkTrace.events()` (or `console.table(window.fieldworkTrace.events())`), `.download()`, and `.clear()`.

Read events in `sequence` order. `time` is wall time; `pageMs` is monotonic time since that document began, and resets on a new `pageId`. Voice events share `sessionId`; `delegationId` identifies a delegated request and `attemptId` distinguishes its backend attempts.

- `voice.transcript` → `delegation.received` → `delegation.released`: speech reached the browser and Live delegated it. A missing delegation points to the Live layer, not the backend. Early delegations log `delegation.waiting-for-transcript`; duplicates log `delegation.duplicate-ignored`.
- `request.scheduled` / `request.execute` → `backend.start` / `backend.headers` / `backend.result`: distinguish caption settling, HTTP latency, and final action selection. `backend.superseded` and `request.reconcile` explain responses replaced after newer speech. `backend.error` includes failures/aborts.
- `navigation.queued` → `navigation.wait` → `navigation.ready`: the wait logs its reason (updated transcript, backend work, playback unavailable, audio playing, or the quiet interval), quiet time, and active request count. Wait changes and one-second heartbeats are logged, not every 100 ms poll.
- `navigation.replaced` with a null destination means a current non-navigation reply cleared the old action. `voice.stop`, `voice.cleanup`, and `request.cancelled` explain stopping/inactivity. `navigation.host-call` → `navigation.assign` → `page.hide` → new `page.loaded` → `voice.auto-reconnect` shows the actual page handoff. A host callback returning alone does not prove that a new page loaded.

This instrumentation does not change navigation delays, model prompts, or action selection. The shared frontend trace works with Python and Node; no Node backend port is required.
