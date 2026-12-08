import { traceBrowser } from "./browser-trace"
// AI attribution: Modified with AI assistance.
// Responsibility: Own a cancellable browser voice connection and its server handshake.
// Design: public/design.html#api-routing
import type { z } from "zod"
import type { liveContextSchema } from "./page-context"
export type VoiceEvent = Record<string, unknown> & { type: string }

/** Negotiate voice through the selected API origin; close releases capture and transport. */
export function openVoiceConnection({
  apiBase = "",
  mode,
  onEvent,
  onError,
  audio,
  prepareOnly = false,
  context,
}: {
  apiBase?: string
  mode: "live" | "realtime"
  onEvent: (event: VoiceEvent) => void
  onError: (message: string) => void
  audio?: HTMLAudioElement
  prepareOnly?: boolean
  context?: z.infer<typeof liveContextSchema>
}) {
  const peer = new RTCPeerConnection()
  const events = peer.createDataChannel("oai-events")
  const controller = new AbortController()
  let media: MediaStream | undefined
  let sender: RTCRtpSender | undefined
  let captureGeneration = 0
  let playbackContext: AudioContext | undefined
  let analyser: AnalyserNode | undefined
  let samples: Uint8Array<ArrayBuffer> | undefined
  let closed = false
  let ready = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const close = () => {
    if (closed) return
    closed = true
    captureGeneration++
    clearTimeout(timer)
    controller.abort()
    media?.getTracks().forEach((track) => track.stop())
    events.close()
    peer.close()
    void playbackContext?.close().catch(() => {})
    if (audio) {
      audio.pause()
      audio.srcObject = null
    }
  }
  const fail = (message: string) => {
    traceBrowser("transport.error", { mode, message })
    if (!closed) {
      onError(message)
      close()
    }
  }
  peer.onconnectionstatechange = () => {
    traceBrowser("transport.state", { mode, state: peer.connectionState })
    if (
      peer.connectionState === "failed" ||
      peer.connectionState === "disconnected"
    )
      fail("Voice connection was interrupted. Please reconnect.")
  }
  peer.ontrack = (event) => {
    if (!audio || closed) return
    audio.srcObject = new MediaStream([event.track])
    playbackContext = new AudioContext()
    analyser = playbackContext.createAnalyser()
    analyser.fftSize = 2048
    samples = new Uint8Array(analyser.fftSize)
    playbackContext.createMediaStreamSource(audio.srcObject).connect(analyser)
    void playbackContext
      .resume()
      .then(() => {
        if (playbackContext?.state !== "running")
          onEvent({ type: "playback.blocked" })
      })
      .catch(() => onEvent({ type: "playback.blocked" }))
    void audio.play().catch(() => onEvent({ type: "playback.blocked" }))
  }
  events.onclose = () => {
    if (!closed) fail("Voice connection closed unexpectedly.")
  }
  events.onerror = () => fail("The voice event connection failed.")
  events.onmessage = ({ data }: MessageEvent<string>) => {
    if (closed) return
    let event: VoiceEvent
    try {
      const parsed: unknown = JSON.parse(data)
      if (
        !parsed ||
        typeof parsed !== "object" ||
        !("type" in parsed) ||
        typeof parsed.type !== "string"
      )
        return
      event = parsed as VoiceEvent
    } catch {
      fail("The voice service returned an unreadable event.")
      return
    }
    if (event.type === "error" || event.type === "session.error") {
      fail(
        "OpenAI reported a voice-session error. Check model access and try again."
      )
      return
    }
    if (
      event.type === (mode === "live" ? "session.started" : "session.created")
    ) {
      ready = true
      clearTimeout(timer)
    }
    onEvent(event)
  }
  const connect = async () => {
    try {
      if (prepareOnly) {
        sender = peer.addTransceiver("audio", { direction: "sendrecv" }).sender
      } else {
        media = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (closed) {
          media.getTracks().forEach((track) => track.stop())
          return
        }
        for (const track of media.getAudioTracks()) peer.addTrack(track, media)
      }
      const offer = await peer.createOffer()
      if (closed) return
      await peer.setLocalDescription(offer)
      if (peer.iceGatheringState !== "complete") {
        await new Promise<void>((resolve, reject) => {
          const done = (error?: Error) => {
            clearTimeout(timeout)
            peer.removeEventListener("icegatheringstatechange", check)
            controller.signal.removeEventListener("abort", aborted)
            if (error) reject(error)
            else resolve()
          }
          const check = () => {
            if (peer.iceGatheringState === "complete") done()
          }
          const aborted = () => done(new Error("Connection cancelled"))
          const timeout = setTimeout(
            () => done(new Error("Voice connection setup timed out.")),
            10000
          )
          peer.addEventListener("icegatheringstatechange", check)
          controller.signal.addEventListener("abort", aborted, { once: true })
          check()
        })
      }
      if (closed) return
      traceBrowser("transport.handshake-start", { mode })
      const response = await fetch(`${apiBase}/api/speech/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          sdp: peer.localDescription?.sdp,
          ...(mode === "live" ? { context } : {}),
        }),
        signal: controller.signal,
      })
      traceBrowser("transport.handshake-response", {
        mode,
        status: response.status,
      })
      const result = (await response.json()) as {
        sdp?: unknown
        error?: string
      }
      if (!response.ok || typeof result.sdp !== "string")
        throw new Error(result.error || "Voice connection failed.")
      if (closed) return
      await peer.setRemoteDescription({ type: "answer", sdp: result.sdp })
      if (!ready && !closed)
        timer = setTimeout(
          () =>
            fail("The voice session did not become ready. Please reconnect."),
          20000
        )
    } catch (error) {
      if (!closed)
        fail(
          error instanceof Error
            ? error.message
            : "Could not connect microphone."
        )
    }
  }
  void connect()
  return {
    close,
    playbackActive: () => {
      // A suspended player cannot establish that the spoken reply has finished.
      if (
        !analyser ||
        !samples ||
        playbackContext?.state !== "running" ||
        audio?.paused
      )
        return null
      analyser.getByteTimeDomainData(samples)
      return samples.some((sample) => Math.abs(sample - 128) > 3)
    },
    resumePlayback: async () => {
      await playbackContext?.resume()
      await audio?.play()
    },
    startCapture: async () => {
      if (closed || !ready || !sender)
        throw new Error("Dictation connection is not ready.")
      const capture = ++captureGeneration
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (closed || capture !== captureGeneration) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error("Recording was cancelled.")
      }
      media = stream
      try {
        await sender.replaceTrack(stream.getAudioTracks()[0])
      } catch (error) {
        stream.getTracks().forEach((track) => track.stop())
        media = undefined
        throw error
      }
    },
    stopCapture: async () => {
      captureGeneration++
      media?.getTracks().forEach((track) => track.stop())
      media = undefined
      // Detaching the sender sends no audio, unlike a disabled track's silence.
      if (sender && !closed) await sender.replaceTrack(null)
    },
    mute: () =>
      media?.getAudioTracks().forEach((track) => {
        track.enabled = false
      }),
    send: (event: VoiceEvent) => {
      if (closed || !ready || events.readyState !== "open") return false
      events.send(JSON.stringify(event))
      return true
    },
  }
}
export type VoiceConnection = ReturnType<typeof openVoiceConnection>
