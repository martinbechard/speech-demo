import {
  THINKING_LEVELS,
  type DelegationSettings,
  type ThinkingLevel,
} from "@/lib/delegation-settings"
import { MODELS } from "@/lib/models"
import { clearBrowserTrace, downloadBrowserTrace } from "@/lib/browser-trace"
// AI attribution: Modified with AI assistance.
// Responsibility: Present compact connection, voice, and display settings.
// Design: public/design.html#api-routing
import { useRef, useState } from "react"
import { Settings, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { VoiceProvider } from "@/lib/voice-settings"
import { normalizeNodeOrigin, type ApiConnection } from "@/lib/api-connection"

const voiceDescriptions: Record<VoiceProvider, string> = {
  browser:
    "Live dictation through your browser’s speech service. No OpenAI key required.",
  whisper:
    "Record, then transcribe when you stop. Uses the server’s OpenAI key.",
  realtime:
    "Fills your message while you speak. Stop to edit before sending. No spoken reply.",
  live: "Two-way voice conversation: the assistant listens and speaks back. Uses the server’s OpenAI key.",
}

/** Keep section controls and close actions visible while the selected section scrolls. */
export function VoiceSettings({
  delegation,
  onDelegationChange,
  voiceTimeout,
  onVoiceTimeoutChange,
  value,
  onChange,
  primeDictation,
  onPrimeChange,
  displayCosts,
  onDisplayCostsChange,
  apiConnection,
  onApiConnectionChange,
}: {
  delegation: DelegationSettings
  onDelegationChange: (value: DelegationSettings) => string
  voiceTimeout: number
  onVoiceTimeoutChange: (value: number) => void
  displayCosts: boolean
  onDisplayCostsChange: (value: boolean) => void
  primeDictation: boolean
  onPrimeChange: (value: boolean) => void
  value: VoiceProvider
  onChange: (value: VoiceProvider) => void
  apiConnection: ApiConnection
  onApiConnectionChange: (value: ApiConnection) => string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [section, setSection] = useState("Connection")
  const [draft, setDraft] = useState(apiConnection)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const changed =
    draft.mode !== apiConnection.mode ||
    draft.nodeOrigin !== apiConnection.nodeOrigin
  function applyConnection() {
    try {
      const next = {
        mode: draft.mode,
        nodeOrigin:
          draft.mode === "node"
            ? normalizeNodeOrigin(draft.nodeOrigin, location.origin)
            : apiConnection.nodeOrigin,
      }
      setNotice(onApiConnectionChange(next))
      setDraft(next)
      setError("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the server URL.")
      setNotice("")
    }
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Chat settings"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(apiConnection)
          setError("")
          setNotice("")
          dialog.current?.showModal()
        }}
      >
        <Settings />
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="voice-settings-title"
        className="voice-settings-dialog"
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="voice-settings-header flex items-center justify-between gap-4">
          <h2 id="voice-settings-title" className="text-lg font-semibold">
            Chat settings
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close settings"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        <nav className="settings-sections" aria-label="Settings sections">
          {["Connection", "Voice", "Delegation", "Display", "Diagnostics"].map(
            (name) => (
              <button
                key={name}
                type="button"
                aria-pressed={section === name}
                aria-controls="settings-section"
                onClick={() => setSection(name)}
              >
                {name}
              </button>
            )
          )}
        </nav>
        <div
          id="settings-section"
          className="voice-settings-body"
          role="region"
          aria-label={`${section} settings`}
        >
          {section === "Connection" && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                applyConnection()
              }}
              className="settings-stack"
            >
              <label className="settings-field">
                Chat request route
                <select
                  value={draft.mode}
                  onChange={(event) => {
                    setDraft({
                      ...draft,
                      mode: event.target.value as ApiConnection["mode"],
                    })
                    setNotice("")
                    setError("")
                  }}
                >
                  <option value="quarkus">Through Quarkus (same origin)</option>
                  <option value="node">Direct to Agent</option>
                </select>
              </label>
              <p className="settings-help">
                {draft.mode === "quarkus"
                  ? "Use the page’s server to forward chat and speech requests. This is the default for the hybrid app."
                  : "Send chat and speech requests to your agent server. The OpenAI key stays on that server."}
              </p>
              {draft.mode === "node" && (
                <>
                  <label className="settings-field">
                    Agent server URL
                    <input
                      type="url"
                      required
                      value={draft.nodeOrigin}
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? "connection-error" : "node-url-help"
                      }
                      placeholder="http://127.0.0.1:3100"
                      onChange={(event) => {
                        setDraft({ ...draft, nodeOrigin: event.target.value })
                        setError("")
                        setNotice("")
                      }}
                    />
                  </label>
                  <p id="node-url-help" className="settings-help">
                    Use an origin only, without /api. The demo agent server
                    accepts requests from any page origin.
                  </p>
                </>
              )}
              <p className="settings-help">
                Applying a different route stops the current reply or OpenAI
                voice session. Conversation and draft text stay here. Primed
                dictation reconnects automatically.
              </p>
              {error && (
                <p
                  id="connection-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <Button type="submit" disabled={!changed}>
                Apply connection
              </Button>
              <p role="status" className="settings-help">
                {notice ||
                  (changed
                    ? "Connection changes are not applied yet."
                    : "Connection preference is applied.")}
              </p>
            </form>
          )}
          {section === "Voice" && (
            <div className="settings-stack">
              <label className="settings-field">
                Speech service
                <select
                  value={value}
                  onChange={(event) =>
                    onChange(event.target.value as VoiceProvider)
                  }
                >
                  <option value="browser">Browser speech-to-text</option>
                  <option value="whisper">OpenAI Whisper</option>
                  <option value="realtime">OpenAI real-time dictation</option>
                  <option value="live">GPT-Live-1.1 conversation</option>
                </select>
              </label>
              <p className="settings-help">{voiceDescriptions[value]}</p>
              {value === "realtime" && (
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={primeDictation}
                    onChange={(event) => onPrimeChange(event.target.checked)}
                  />
                  <span>
                    Keep connection primed
                    <small>
                      Prepare and reuse the connection while chat is open. Audio
                      is sent only while recording. Minimizing closes it.
                    </small>
                  </span>
                </label>
              )}
              {value === "live" && (
                <label className="settings-field">
                  Inactivity timeout (seconds)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={voiceTimeout}
                    onChange={(event) => {
                      const seconds = event.target.valueAsNumber
                      if (Number.isFinite(seconds) && seconds >= 0)
                        onVoiceTimeoutChange(seconds)
                    }}
                  />
                  <small className="settings-help">
                    End voice after this long without transcript activity. Set 0
                    to disable.
                  </small>
                </label>
              )}
              <p className="settings-help">
                Voice changes apply immediately and end the current recording or
                session. OpenAI modes send microphone audio to OpenAI.
              </p>
            </div>
          )}
          {section === "Delegation" && (
            <div className="settings-stack">
              <label className="settings-field">
                Delegation model
                <select
                  value={delegation.model}
                  onChange={(event) =>
                    setNotice(
                      onDelegationChange({
                        ...delegation,
                        model: event.target.value,
                      })
                    )
                  }
                >
                  <option value="chat">Use chat model</option>
                  {MODELS.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="settings-field">
                Thinking level
                <select
                  value={delegation.thinking}
                  onChange={(event) =>
                    setNotice(
                      onDelegationChange({
                        ...delegation,
                        thinking: event.target.value as ThinkingLevel,
                      })
                    )
                  }
                >
                  {THINKING_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {level === "default"
                        ? "Model default"
                        : level[0].toUpperCase() + level.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="settings-help">
                Choose how the assistant handles delegated work during live
                voice. Higher thinking levels may take longer. Changes apply to
                the next backend request; work already running keeps its
                settings.
              </p>
              <p className="settings-help">
                These settings do not change the speech model or ordinary typed
                chat. Thinking levels are supported by the Python agent service.
              </p>
              {notice && <p role="status">{notice}</p>}
            </div>
          )}
          {section === "Diagnostics" && (
            <div className="settings-stack">
              <p>
                Browser tracing keeps the latest 600 events in this tab,
                including short transcript excerpts and navigation timing. It
                survives page navigation and reloads. It is not uploaded
                automatically.
              </p>
              <p>
                After a hesitant navigation, download the trace before clearing
                it. No microphone audio, page contents, customer form values or
                API keys are recorded.
              </p>
              <Button onClick={downloadBrowserTrace}>
                Download browser trace
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  clearBrowserTrace()
                  setNotice("Browser trace cleared.")
                }}
              >
                Clear browser trace
              </Button>
              {notice && <p role="status">{notice}</p>}
            </div>
          )}
          {section === "Display" && (
            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={displayCosts}
                onChange={(event) => onDisplayCostsChange(event.target.checked)}
              />
              <span>
                Display costs
                <small>
                  Show estimated cumulative API costs in USD. Resets with each
                  new connection or New chat. Stopping voice keeps the final
                  total visible. Applies immediately.
                </small>
              </span>
            </label>
          )}
        </div>
        <div className="voice-settings-footer flex justify-end">
          <Button onClick={() => dialog.current?.close()}>Done</Button>
        </div>
      </dialog>
    </>
  )
}
