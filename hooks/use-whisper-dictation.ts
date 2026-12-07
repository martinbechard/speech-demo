// AI attribution: Modified with AI assistance.
// Responsibility: Capture and transcribe audio through the selected API server.
// Design: public/design.html#api-routing
import { useApiBase } from "@/lib/api-context"
import { useCosts } from "@/lib/cost-context"
import { audioCost } from "@/lib/costs"
import * as React from "react"

/** Cancel capture and transcription when disabled, unmounted, or routed to another server. */
export function useWhisperDictation({
  value,
  onChange,
  enabled,
}: {
  value: string
  onChange: (value: string) => void
  enabled: boolean
}) {
  const costs = useCosts()
  const apiBase = useApiBase()
  const [listening, setListening] = React.useState(false)
  const [processing, setProcessing] = React.useState(false)
  const [error, setError] = React.useState("")
  const recorder = React.useRef<MediaRecorder | null>(null)
  const stream = React.useRef<MediaStream | null>(null)
  const controller = React.useRef<AbortController | null>(null)
  const sequence = React.useRef(0)
  const supported =
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof window.MediaRecorder === "function"

  const cancel = React.useCallback(() => {
    sequence.current++
    controller.current?.abort()
    if (recorder.current) {
      recorder.current.onstop = null
      if (recorder.current.state !== "inactive") recorder.current.stop()
      recorder.current = null
    }
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }, [])
  React.useEffect(() => {
    if (!enabled) {
      cancel()
      setListening(false)
      setProcessing(false)
    }
    return cancel
  }, [enabled, cancel])
  React.useEffect(() => {
    cancel()
    setListening(false)
    setProcessing(false)
    return cancel
  }, [apiBase, cancel])

  async function toggle() {
    if (recorder.current) {
      recorder.current.stop()
      return
    }
    if (!enabled || processing || !supported) return
    const run = ++sequence.current
    let costConnection = ""
    setError("")
    setProcessing(true)
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (run !== sequence.current) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      costConnection = costs.reset()
      stream.current = media
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((type) => MediaRecorder.isTypeSupported(type))
      if (!mimeType)
        throw new Error(
          "Your browser does not support a recording format accepted by Whisper."
        )
      const capture = new MediaRecorder(media, { mimeType })
      recorder.current = capture
      const chunks: Blob[] = []
      let bytes = 0
      capture.ondataavailable = (event) => {
        chunks.push(event.data)
        bytes += event.data.size
        if (bytes > 23 * 1024 * 1024 && capture.state !== "inactive")
          capture.stop()
      }
      capture.onerror = () => {
        cancel()
        setListening(false)
        setProcessing(false)
        setError("Microphone recording failed. Please try again.")
      }
      capture.onstop = () => {
        recorder.current = null
        media.getTracks().forEach((track) => track.stop())
        stream.current = null
        if (run !== sequence.current) return
        setListening(false)
        setProcessing(true)
        controller.current = new AbortController()
        void (async () => {
          try {
            const response = await fetch(`${apiBase}/api/speech/whisper`, {
              method: "POST",
              headers: { "Content-Type": mimeType },
              body: new Blob(chunks, { type: mimeType }),
              signal: controller.current!.signal,
            })
            const result = (await response.json()) as {
              duration?: number
              text?: string
              error?: string
            }
            if (!response.ok || typeof result.text !== "string")
              throw new Error(result.error || "Transcription failed.")
            if (run === sequence.current && typeof result.duration === "number")
              costs.record(
                costConnection,
                `whisper-${run}`,
                "Whisper dictation",
                audioCost("whisper", result.duration)
              )
            if (run === sequence.current)
              onChange(
                [value.trim(), result.text.trim()].filter(Boolean).join(" ")
              )
          } catch (error) {
            if (run === sequence.current)
              setError(
                error instanceof Error ? error.message : "Transcription failed."
              )
          } finally {
            if (run === sequence.current) setProcessing(false)
          }
        })()
      }
      capture.start(1000)
      setListening(true)
      setProcessing(false)
    } catch (error) {
      if (run !== sequence.current) return
      cancel()
      setProcessing(false)
      setListening(false)
      setError(
        error instanceof Error ? error.message : "Could not start recording."
      )
    }
  }
  return {
    supported,
    listening,
    processing,
    interim: "",
    error,
    toggle,
    stopForSend: () => (listening || processing ? "" : value.trim()),
  }
}
