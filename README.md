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

`pnpm start` serves the built frontend and chat API. `PORT` overrides 3100. The sample binds to localhost.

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

Embed the widget with the same storage key on every destination page. The host must serve those URLs (the demo server already does). Session storage is tab- and origin-scoped; it does not transfer history to another domain. The panel's open state is also restored. Unfinished calls are not automatically replayed after reload, and unsent drafts are not persisted.

Run persistence and navigation checks with `node --import tsx --test tests/chat-session.test.ts`.

### Page and conversation context

Live sessions are seeded with recent user/assistant history and the current app title/path. Switching back to text or dictation keeps voice turns in the chat history. Navigation updates the running voice session's page identity. The shared `read_page` tool returns a fresh snapshot captured for each backend request, limited to visible text inside `data-assistant-page`; it excludes the assistant panel, hidden content, form fields, editable content, and `data-assistant-private` regions. It cannot read other tabs. After navigation, a subsequent request captures the new page.

### Optional cost display

**Display costs** is off by default and saved locally. One pill beside the microphone shows cumulative estimated USD for the connection. Starting a new voice/transcription connection, a Whisper recording, or New chat resets it. Stopping Live closes the connection (no paid standby) and leaves its final total visible. Duplicate cumulative Live usage reports replace the previous audio amount; late results from an older connection cannot change the new total.

Live settings include an inactivity timeout in seconds (default 60, 0 disables). Only nonempty input/output transcript deltas refresh it. On expiry, the microphone stops and the Live session closes; click the voice button to reconnect. Usage updates and backend traces do not reset the timer. Internal backend progress traces are not displayed.

Estimates use OpenAI Standard rates verified on 2026-12-04: selected model input/output/cache usage, web-search calls, Live audio at $0.05/minute, live transcription at $0.017/minute, and Whisper at $0.006/minute. Transcription uses reported duration when available, otherwise recorded microphone duration. Live standby is not configured. Costs are estimates rather than invoices: missing usage, failed/aborted requests, account discounts, and future rate changes can cause differences. Usage is tracked even when pills are hidden, so toggling display does not reset it. Source: https://developers.openai.com/api/docs/pricing

When GPT-Live is selected, a black circular waveform button appears beside the dictation microphone. It starts voice, shows a spinner while connecting, and becomes a stop control during a session. The text composer remains available. The microphone uses browser dictation in this mode and is disabled while live voice owns the microphone. Other configured dictation modes retain their existing microphone behavior.

Design documentation: [Fieldwork hybrid application design](public/design.html), served at http://127.0.0.1:3100/design.html. Includes session persistence and deployment, sequence, component, and activity diagrams.
