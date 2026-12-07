"use client"

// AI attribution: Modified with AI assistance.
// Responsibility: Compose typed or dictated messages and preserve unsent drafts per chat.

import * as React from "react"
import { ArrowUpIcon, SquareIcon, MicIcon, MicOffIcon } from "lucide-react"

import { CostPill } from "@/lib/cost-context"
import { useDictation } from "@/hooks/use-dictation"
import { useChatDraft } from "@/hooks/use-chat-draft"

import { type ChatModel } from "@/lib/models"
import { ModelSelect } from "@/components/model-select"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"

/** Render the composer; submitted text clears its draft, while navigation restores unsent edits. */
export function PromptForm({
  storageKey,
  active,
  models,
  model,
  onModelChange,
  isBusy,
  onSubmit,
  onStop,
  voiceControl,
  voiceRunning = false,
}: {
  storageKey: string
  voiceControl?: (dictating: boolean) => React.ReactNode
  voiceRunning?: boolean
  active: boolean
  models: ChatModel[]
  model: string
  onModelChange: (model: string) => void
  isBusy: boolean
  onSubmit: (text: string) => void
  onStop: () => void
}) {
  const [input, setInput] = useChatDraft(storageKey)

  const dictation = useDictation({
    active,
    value: input,
    onChange: setInput,
    enabled: active && !isBusy && !voiceRunning,
  })

  const pendingSend = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!active || isBusy || pendingSend.current !== dictation.provider) {
      pendingSend.current = null
      return
    }
    if (dictation.listening || dictation.processing) return
    // A failed or cancelled transcription stays in the composer for review.
    pendingSend.current = null
    if (dictation.error || !input.trim()) return
    onSubmit(input.trim())
    setInput("")
  }, [
    active,
    isBusy,
    dictation.provider,
    dictation.listening,
    dictation.processing,
    dictation.error,
    input,
    onSubmit,
    setInput,
  ])

  function handleSubmit(event?: React.FormEvent) {
    event?.preventDefault()
    if (isBusy || dictation.processing || pendingSend.current) return
    if (dictation.provider !== "browser" && dictation.listening) {
      // Stop capture now and send once the provider returns the final text.
      pendingSend.current = dictation.provider
      void dictation.toggle()
      return
    }
    const text = dictation.stopForSend()
    if (!text) return
    onSubmit(text)
    setInput("")
  }

  return (
    <form onSubmit={handleSubmit}>
      <InputGroup>
        <InputGroupTextarea
          aria-label="Message"
          placeholder="Send a message…"
          className="p-3.5"
          readOnly={dictation.listening || dictation.processing}
          value={[input, dictation.interim].filter(Boolean).join(" ")}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              handleSubmit()
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <ModelSelect
            models={models}
            value={model}
            onValueChange={onModelChange}
          />
          <span className="ml-auto">
            <CostPill />
          </span>
          <InputGroupButton
            type="button"
            size="icon-sm"
            variant={dictation.listening ? "default" : "ghost"}
            className="shrink-0"
            aria-label={
              dictation.listening ? "Stop dictation" : "Start dictation"
            }
            aria-pressed={dictation.listening}
            title={
              dictation.supported
                ? "Dictate a message"
                : "Speech recognition is unavailable in this browser"
            }
            disabled={
              voiceRunning ||
              !dictation.supported ||
              isBusy ||
              dictation.processing ||
              (dictation.provider === "realtime" &&
                dictation.connectionStatus.startsWith("Connecting"))
            }
            onClick={dictation.toggle}
          >
            {dictation.listening ? <MicOffIcon /> : <MicIcon />}
          </InputGroupButton>
          {voiceControl?.(dictation.listening || dictation.processing)}
          {isBusy ? (
            <InputGroupButton
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Stop generating"
              onClick={onStop}
            >
              <SquareIcon />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              type="submit"
              size="icon-sm"
              variant="default"
              aria-label="Send message"
              disabled={
                dictation.processing ||
                (!input.trim() &&
                  !dictation.interim.trim() &&
                  !dictation.listening)
              }
            >
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
      {dictation.provider === "realtime" && dictation.connectionStatus && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {dictation.connectionStatus}
        </p>
      )}
      {dictation.listening && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {dictation.provider === "whisper"
            ? "Recording… Send when ready, or stop dictation to transcribe and edit."
            : dictation.provider === "realtime"
              ? "Live dictation… Send when ready, or stop dictation to edit."
              : "Listening… Send when ready, or stop dictation to edit."}
        </p>
      )}
      {dictation.processing && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {dictation.provider === "realtime"
            ? "Connecting or finishing live transcription…"
            : "Preparing or transcribing audio…"}
        </p>
      )}
      {dictation.error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {dictation.error}
        </p>
      )}
      {!dictation.supported && (
        <p className="mt-2 text-xs text-muted-foreground">
          Voice input is unavailable in this browser. You can still type.
        </p>
      )}
    </form>
  )
}
