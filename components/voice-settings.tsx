// AI attribution: Modified with AI assistance.
// Responsibility: Present voice preferences in a viewport-bounded settings dialog.
import { useRef } from "react"
import { Settings, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { VoiceProvider } from "@/lib/voice-settings"

/** Render voice preferences with persistent close controls and a scrollable body. */
export function VoiceSettings({
  voiceTimeout,
  onVoiceTimeoutChange,
  value,
  onChange,
  primeDictation,
  onPrimeChange,
  displayCosts,
  onDisplayCostsChange,
}: {
  voiceTimeout: number
  onVoiceTimeoutChange: (value: number) => void
  displayCosts: boolean
  onDisplayCostsChange: (value: boolean) => void
  primeDictation: boolean
  onPrimeChange: (value: boolean) => void
  value: VoiceProvider
  onChange: (value: VoiceProvider) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Voice input settings"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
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
            Voice input settings
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close voice settings"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        <div className="voice-settings-body">
          <fieldset className="space-y-3">
            <legend className="mb-3 text-sm font-medium">
              Speech-to-text service
            </legend>
            <label className="voice-provider-option">
              <input
                type="radio"
                name="voice-provider"
                value="browser"
                checked={value === "browser"}
                onChange={() => onChange("browser")}
              />
              <span>
                <strong>Browser speech-to-text</strong>
                <small>
                  Live dictation using your browser’s speech service. No OpenAI
                  key required.
                </small>
              </span>
            </label>
            <label className="voice-provider-option">
              <input
                type="radio"
                name="voice-provider"
                value="whisper"
                checked={value === "whisper"}
                onChange={() => onChange("whisper")}
              />
              <span>
                <strong>OpenAI Whisper</strong>
                <small>
                  Record, then transcribe when you stop. Uses your server’s
                  OpenAI key.
                </small>
              </span>
            </label>

            <label className="voice-provider-option">
              <input
                type="radio"
                name="voice-provider"
                value="realtime"
                checked={value === "realtime"}
                onChange={() => onChange("realtime")}
              />
              <span>
                <strong>OpenAI real-time dictation</strong>
                <small>
                  GPT-Live-Transcribe fills your message while you speak. Send
                  stops recording automatically, or stop separately to edit. No
                  spoken reply.
                </small>
              </span>
            </label>
            {value === "realtime" && (
              <label className="flex items-start gap-3 px-3 text-sm">
                <input
                  type="checkbox"
                  checked={primeDictation}
                  onChange={(event) => onPrimeChange(event.target.checked)}
                  className="mt-1"
                />
                <span>
                  Keep connection primed
                  <small className="mt-1 block text-muted-foreground">
                    Prepare and reuse the connection while this chat is open.
                    Microphone audio is sent only while recording. Switching
                    modes or minimizing closes it.
                  </small>
                </span>
              </label>
            )}
            <label className="voice-provider-option">
              <input
                type="radio"
                name="voice-provider"
                value="live"
                checked={value === "live"}
                onChange={() => onChange("live")}
              />
              <span>
                <strong>GPT-Live-1.1 conversation</strong>
                <small>
                  Have a live, two-way voice conversation. The assistant listens
                  and speaks back. Uses your OpenAI key.
                </small>
              </span>
            </label>
          </fieldset>
          {value === "live" && (
            <label className="mt-4 block text-sm">
              Inactivity timeout (seconds)
              <input
                type="number"
                min="0"
                step="1"
                value={voiceTimeout}
                className="mt-2 block w-24 rounded border p-2"
                onChange={(event) => {
                  const seconds = event.target.valueAsNumber
                  if (Number.isFinite(seconds) && seconds >= 0)
                    onVoiceTimeoutChange(seconds)
                }}
              />
              <small className="mt-1 block text-muted-foreground">
                End voice after this long without new spoken or generated
                transcript text. Set 0 to disable. Click voice to reconnect.
              </small>
            </label>
          )}
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={displayCosts}
              onChange={(event) => onDisplayCostsChange(event.target.checked)}
              className="mt-1"
            />
            <span>
              Display costs
              <small className="mt-1 block text-muted-foreground">
                Estimated cumulative API cost in USD. Resets with each new
                connection or New chat. Stopping voice closes the connection and
                keeps the final total visible.
              </small>
            </span>
          </label>
          <p className="mt-4 text-xs text-muted-foreground">
            Changing service ends the current recording or voice session. OpenAI
            modes send your microphone recording to OpenAI.
          </p>
        </div>
        <div className="voice-settings-footer flex justify-end">
          <Button onClick={() => dialog.current?.close()}>Done</Button>
        </div>
      </dialog>
    </>
  )
}
