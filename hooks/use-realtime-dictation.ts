// AI attribution: Modified with AI assistance.
// Responsibility: Manage optional primed dictation through the selected API server.
// Design: public/design.html#api-routing
import { useApiBase } from "@/lib/api-context"
import { useCosts } from "@/lib/cost-context"
import { audioCost } from "@/lib/costs"
import * as React from "react"
import {
  openVoiceConnection,
  type VoiceConnection,
} from "@/lib/voice-connection"

type Turn = {
  startedAt?: number
  duration?: number
  draft: string
  partial: string
  committedId?: string
  finishing: boolean
  completed: Map<string, string>
  deltas: Map<string, string>
}

/** Release the previous connection when the API origin or recording mode changes. */
export function useRealtimeDictation(options: {
  value: string
  onChange: (value: string) => void
  enabled: boolean
  active: boolean
  keepPrimed: boolean
}) {
  const costs = useCosts()
  const apiBase = useApiBase()
  const costRef = React.useRef(costs)
  costRef.current = costs
  const latest = React.useRef(options)
  latest.current = options
  const [listening, setListening] = React.useState(false)
  const [processing, setProcessing] = React.useState(false)
  const [interim, setInterim] = React.useState("")
  const [error, setError] = React.useState("")
  const [connectionStatus, setConnectionStatus] = React.useState("")
  const connection = React.useRef<VoiceConnection | null>(null)
  const ready = React.useRef(false)
  const turn = React.useRef<Turn | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const generation = React.useRef(0)
  const supported =
    typeof RTCPeerConnection !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function"

  const close = React.useCallback(() => {
    generation.current++
    clearTimeout(timer.current)
    connection.current?.close()
    connection.current = null
    ready.current = false
    turn.current = null
    setListening(false)
    setProcessing(false)
    setInterim("")
    setConnectionStatus("")
  }, [])

  const connect = React.useCallback(
    (recordWhenReady: boolean) => {
      if (connection.current) return
      const run = ++generation.current
      let costConnection = ""
      setError("")
      setConnectionStatus("Connecting… Wait for Ready before speaking.")
      const fail = (message: string) => {
        if (run !== generation.current) return
        const current = turn.current
        if (current)
          latest.current.onChange(
            [current.draft.trim(), current.partial.trim()]
              .filter(Boolean)
              .join(" ")
          )
        close()
        setError(message)
      }
      const finalize = () => {
        const current = turn.current
        if (
          !current?.committedId ||
          !current.completed.has(current.committedId)
        )
          return
        latest.current.onChange(
          [
            current.draft.trim(),
            current.completed.get(current.committedId)!.trim(),
          ]
            .filter(Boolean)
            .join(" ")
        )
        clearTimeout(timer.current)
        turn.current = null
        setInterim("")
        setProcessing(false)
        if (latest.current.keepPrimed && latest.current.active) {
          setConnectionStatus("Ready — connection primed; microphone off.")
        } else close()
      }
      connection.current = openVoiceConnection({
        apiBase,
        mode: "realtime",
        prepareOnly: true,
        onError: fail,
        onEvent: (event) => {
          if (run !== generation.current) return
          if (event.type === "session.created") {
            costConnection = costRef.current.reset()
            ready.current = true
            setConnectionStatus("Ready — connection primed; microphone off.")
            if (recordWhenReady) void begin()
          }
          if (
            event.type ===
              "conversation.item.input_audio_transcription.completed" &&
            typeof event.item_id === "string"
          ) {
            const usage = event.usage as { seconds?: unknown } | undefined
            const seconds =
              typeof usage?.seconds === "number"
                ? usage.seconds
                : turn.current?.duration
            if (seconds !== undefined)
              costRef.current.record(
                costConnection,
                event.item_id,
                "Real-time dictation",
                audioCost("realtime", seconds)
              )
          }
          const current = turn.current
          if (!current) return
          if (
            event.type ===
              "conversation.item.input_audio_transcription.delta" &&
            typeof event.item_id === "string" &&
            typeof event.delta === "string"
          ) {
            current.deltas.set(
              event.item_id,
              (current.deltas.get(event.item_id) || "") + event.delta
            )
            current.partial = [...current.deltas.values()].join(" ")
            setInterim(current.partial)
          }
          if (
            event.type === "input_audio_buffer.committed" &&
            typeof event.item_id === "string"
          ) {
            current.committedId = event.item_id
            finalize()
          }
          if (
            event.type ===
              "conversation.item.input_audio_transcription.completed" &&
            typeof event.item_id === "string" &&
            typeof event.transcript === "string"
          ) {
            current.completed.set(event.item_id, event.transcript)
            if (current.finishing) finalize()
          }
          if (
            event.type === "conversation.item.input_audio_transcription.failed"
          )
            fail(
              "OpenAI could not transcribe this audio. Any partial text has been kept."
            )
        },
      })
      async function begin() {
        if (!latest.current.enabled || run !== generation.current) return
        turn.current = {
          draft: latest.current.value,
          partial: "",
          finishing: false,
          completed: new Map(),
          deltas: new Map(),
        }
        try {
          await connection.current!.startCapture()
          if (run !== generation.current) return
          if (turn.current) turn.current.startedAt = performance.now()
          setProcessing(false)
          setListening(true)
          setConnectionStatus("Listening — speak now.")
        } catch (cause) {
          fail(
            cause instanceof Error
              ? cause.message
              : "Could not start microphone."
          )
        }
      }
    },
    [close, apiBase]
  )

  React.useEffect(() => {
    if (options.active && options.keepPrimed && supported) connect(false)
    return close
  }, [options.active, options.keepPrimed, supported, connect, close])

  React.useEffect(() => {
    if (!options.enabled && turn.current) close()
  }, [options.enabled, close])

  async function toggle() {
    if (turn.current && listening) {
      const current = turn.current
      if (current.finishing) return
      current.finishing = true
      current.duration =
        current.startedAt === undefined
          ? undefined
          : (performance.now() - current.startedAt) / 1000
      setListening(false)
      setProcessing(true)
      setConnectionStatus("Finishing transcription…")
      const run = generation.current
      try {
        await connection.current?.stopCapture()
        if (run !== generation.current) return
        if (!connection.current?.send({ type: "input_audio_buffer.commit" }))
          throw new Error("Dictation connection is not ready.")
        timer.current = setTimeout(() => {
          if (run !== generation.current) return
          latest.current.onChange(
            [current.draft.trim(), current.partial.trim()]
              .filter(Boolean)
              .join(" ")
          )
          close()
          setError(
            "Final transcription timed out. Any partial text has been kept."
          )
        }, 15000)
      } catch (cause) {
        if (run !== generation.current) return
        close()
        setError(
          cause instanceof Error ? cause.message : "Could not finish dictation."
        )
      }
      return
    }
    if (
      !options.enabled ||
      processing ||
      !supported ||
      (connection.current && !ready.current)
    )
      return
    setError("")
    setInterim("")
    setProcessing(true)
    if (!connection.current) {
      connect(true)
      return
    }
    const run = generation.current
    turn.current = {
      draft: options.value,
      partial: "",
      finishing: false,
      completed: new Map(),
      deltas: new Map(),
    }
    setConnectionStatus("Starting microphone…")
    try {
      await connection.current.startCapture()
      if (run !== generation.current) return
      if (turn.current) turn.current.startedAt = performance.now()
      setProcessing(false)
      setListening(true)
      setConnectionStatus("Listening — speak now.")
    } catch (cause) {
      if (run !== generation.current) return
      close()
      setError(
        cause instanceof Error ? cause.message : "Could not start microphone."
      )
    }
  }
  return {
    supported,
    listening,
    processing,
    interim,
    error,
    toggle,
    connectionStatus,
    stopForSend: () => (listening || processing ? "" : options.value.trim()),
  }
}
