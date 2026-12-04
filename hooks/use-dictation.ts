import * as React from "react"
import { useVoiceProvider, usePrimeDictation } from "@/lib/voice-settings"
import { useRealtimeDictation } from "./use-realtime-dictation"
import { useWhisperDictation } from "./use-whisper-dictation"

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult:
    | ((event: {
        resultIndex: number
        results: ArrayLike<RecognitionResult>
      }) => void)
    | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

function useBrowserDictation({
  value,
  onChange,
  enabled,
}: {
  value: string
  onChange: (value: string) => void
  enabled: boolean
}) {
  const browser = window as RecognitionWindow
  const Recognition =
    browser.SpeechRecognition ?? browser.webkitSpeechRecognition
  const session = React.useRef<Recognition | null>(null)
  const [listening, setListening] = React.useState(false)
  const [interim, setInterim] = React.useState("")
  const [error, setError] = React.useState("")

  React.useEffect(() => {
    if (!enabled) session.current?.stop()
  }, [enabled])
  React.useEffect(
    () => () => {
      if (session.current) {
        session.current.onresult = null
        session.current.onerror = null
        session.current.onend = null
        session.current.abort()
      }
    },
    []
  )

  function toggle() {
    if (session.current) {
      session.current.stop()
      return
    }
    if (!Recognition || !enabled) return
    const recognition = new Recognition()
    session.current = recognition
    let transcript = value
    recognition.lang = "en-US"
    recognition.continuous = true
    recognition.interimResults = true
    recognition.onresult = (event) => {
      let partial = ""
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal)
          transcript = [transcript.trim(), result[0].transcript.trim()]
            .filter(Boolean)
            .join(" ")
        else partial += result[0].transcript
      }
      onChange(transcript)
      setInterim(partial)
    }
    recognition.onerror = (event) => {
      const errors: Record<string, string> = {
        "not-allowed":
          "Microphone access was denied. Allow it in your browser’s site settings.",
        "service-not-allowed":
          "Speech recognition is not allowed in this browser.",
        "audio-capture":
          "No microphone is available. Connect one and try again.",
        network:
          "The browser’s speech service could not be reached. Try again.",
        "no-speech": "No speech was detected. Try again.",
      }
      if (event.error !== "aborted")
        setError(errors[event.error] ?? "Dictation failed. Try again.")
    }
    recognition.onend = () => {
      session.current = null
      setListening(false)
      setInterim("")
    }
    setError("")
    setListening(true)
    try {
      recognition.start()
    } catch {
      session.current = null
      setListening(false)
      setError("Could not start dictation. Try again.")
    }
  }
  function stopForSend() {
    // Send exactly the visible draft, including interim words. Ignore late
    // recognition events so they cannot repopulate the composer after sending.
    const text = [value, interim].filter(Boolean).join(" ").trim()
    const recognition = session.current
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.stop()
      session.current = null
    }
    setListening(false)
    setInterim("")
    return text
  }

  return {
    supported: Boolean(Recognition),
    listening,
    interim,
    error,
    toggle,
    stopForSend,
  }
}

export function useDictation(options: {
  active: boolean
  value: string
  onChange: (value: string) => void
  enabled: boolean
}) {
  const configuredProvider = useVoiceProvider()
  const provider =
    configuredProvider === "live" ? "browser" : configuredProvider
  const keepPrimed = usePrimeDictation()
  const browser = useBrowserDictation({
    ...options,
    enabled: options.enabled && provider === "browser",
  })
  const whisper = useWhisperDictation({
    ...options,
    enabled: options.enabled && provider === "whisper",
  })
  const realtime = useRealtimeDictation({
    ...options,
    keepPrimed,
    active: options.active && provider === "realtime",
    enabled: options.enabled && provider === "realtime",
  })
  if (provider === "realtime") return { ...realtime, provider }
  return provider === "whisper"
    ? { ...whisper, provider }
    : { ...browser, processing: false, provider }
}
