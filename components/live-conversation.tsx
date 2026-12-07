import { runCustomerFormAction } from "@/lib/customer-form"
import { parseVoiceAgentReply } from "@/lib/voice-agent-reply"
import { createPendingVoiceRequest } from "@/lib/voice-pending-request"
import { createVoiceDelegations } from "@/lib/voice-delegation"
import {
  createVoiceSessionStatus,
  type VoiceEndReason,
} from "@/lib/voice-session-status"
import type { ChatUIMessage } from "@/tools"
import {
  createVoiceHandoff,
  consumeVoiceActive,
  setVoiceActive,
} from "@/lib/voice-handoff"
// AI attribution: Modified with AI assistance.
// Responsibility: Run live voice and backend delegation using one selected API route.
// Design: public/design.html#api-routing
import { useApiBase } from "@/lib/api-context"
import { useVoiceTimeout } from "@/lib/voice-settings"
import { createInactivityTimer } from "@/lib/voice-inactivity"
import { useCosts } from "@/lib/cost-context"
import { audioCost } from "@/lib/costs"
import { useCallback, useEffect, useRef, useState } from "react"
import { AudioLines, LoaderCircle, Square, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  openVoiceConnection,
  type VoiceConnection,
} from "@/lib/voice-connection"

import { buildLiveContext, readPageContext } from "@/lib/page-context"
import { buildVoiceAgentContext } from "@/lib/voice-agent-context"
import { resolveDestination, type NavigationOptions } from "@/lib/chat-session"
import { groupVoiceTranscript, type VoiceFragment } from "@/lib/live-transcript"

/** Preserve transcripts while owning voice connection and delegated-request cleanup. */
export function LiveConversation({
  active,
  storageKey,
  disabled = false,
  onRunningChange,
  onFragment,
  onEnded,
  onActionResult,
  navigation,
  model,
  history,
  historyMessages,
}: {
  storageKey: string
  disabled?: boolean
  onRunningChange: (running: boolean) => void
  active: boolean
  navigation?: NavigationOptions
  model: string
  historyMessages: { id?: string; role: string; text: string }[]
  history: string
  onFragment: (fragment: VoiceFragment) => void
  onEnded: (message: ChatUIMessage) => void
  onActionResult: (message: ChatUIMessage) => void
}) {
  const costs = useCosts()
  const apiBase = useApiBase()
  const timeoutSeconds = useVoiceTimeout()
  const inactivity = useRef<ReturnType<typeof createInactivityTimer> | null>(
    null
  )
  const [state, setState] = useState<
    "idle" | "connecting" | "connected" | "closing"
  >("idle")
  useEffect(() => {
    onRunningChange(state !== "idle")
  }, [state, onRunningChange])
  useEffect(() => () => onRunningChange(false), [onRunningChange])
  const [error, setError] = useState("")
  const [playbackBlocked, setPlaybackBlocked] = useState(false)
  const backend = useRef<AbortController | null>(null)
  const backendRequests = useRef(0)
  const latest = useRef({
    navigation,
    model,
    history,
    historyMessages,
  })
  latest.current = { navigation, model, history, historyMessages }
  const audio = useRef<HTMLAudioElement>(null)
  const connection = useRef<VoiceConnection | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closing = useRef(false)
  const sessionStatus = useRef(createVoiceSessionStatus())
  const endReason = useRef<VoiceEndReason>("stopped")
  const endedCallback = useRef(onEnded)
  endedCallback.current = onEnded
  const mounted = useRef(true)
  const leaving = useRef(false)
  const reconnectChecked = useRef(false)
  const pendingHandoff = useRef<{
    gate: ReturnType<typeof createVoiceHandoff>
    current: () => boolean
    navigate: () => Promise<void>
  } | null>(null)
  const rememberActive = useCallback(
    (value: boolean) => {
      try {
        setVoiceActive(sessionStorage, storageKey, value)
      } catch {
        /* Optional reconnect. */
      }
    },
    [storageKey]
  )
  useEffect(() => {
    const leave = () => {
      leaving.current = true
    }
    const restore = () => {
      leaving.current = false
    }
    window.addEventListener("pagehide", leave)
    window.addEventListener("pageshow", restore)
    return () => {
      window.removeEventListener("pagehide", leave)
      window.removeEventListener("pageshow", restore)
    }
  }, [])
  useEffect(() => {
    const poll = setInterval(() => {
      const pending = pendingHandoff.current
      if (!pending) return
      const playing = connection.current?.playbackActive()
      if (
        pending.gate.ready(
          performance.now(),
          playing === false &&
            backendRequests.current === 0 &&
            pending.current()
        )
      ) {
        pendingHandoff.current = null
        void pending.navigate()
      }
    }, 100)
    return () => clearInterval(poll)
  }, [])
  const cleanup = useCallback(() => {
    pendingHandoff.current = null
    if (!leaving.current) rememberActive(false)
    inactivity.current?.cancel()
    backend.current?.abort()
    clearTimeout(timer.current)
    connection.current?.close()
    connection.current = null
    closing.current = false
    const statusMessage = sessionStatus.current.ended(endReason.current)
    if (mounted.current) {
      setState("idle")
      if (statusMessage && !leaving.current)
        endedCallback.current(statusMessage)
    }
  }, [rememberActive])
  const stop = useCallback(
    (reason: VoiceEndReason = "stopped") => {
      if (!connection.current || closing.current) return
      endReason.current = reason
      pendingHandoff.current = null
      if (!leaving.current) rememberActive(false)
      inactivity.current?.cancel()
      backend.current?.abort()
      closing.current = true
      connection.current.mute()
      audio.current?.pause()
      if (mounted.current) setState("closing")
      if (!connection.current.send({ type: "session.close" })) {
        cleanup()
        return
      }
      timer.current = setTimeout(() => {
        if (mounted.current)
          setError(
            "Connection closed without confirmation of final session usage."
          )
        cleanup()
      }, 15000)
    },
    [cleanup, rememberActive]
  )
  // Close immediately on route changes so an old voice task cannot use the new server.
  useEffect(() => () => cleanup(), [apiBase, cleanup])
  useEffect(() => {
    if (!active) stop()
  }, [active, stop])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stop()
    }
  }, [stop])

  useEffect(() => {
    if (state !== "connected") return
    const watchdog = createInactivityTimer(timeoutSeconds, () =>
      stop("inactivity")
    )
    inactivity.current = watchdog
    watchdog.touch()
    return () => {
      watchdog.cancel()
      inactivity.current = null
    }
  }, [state, timeoutSeconds, stop])

  // Host navigation changes props without unmounting the voice session.
  const pagePath = location.pathname + location.search
  const suppliedPage = useRef<string | null>(null)
  useEffect(() => {
    if (state !== "connected" || suppliedPage.current === pagePath) return
    suppliedPage.current = pagePath
    const page = readPageContext()
    connection.current?.send({
      type: "session.thinking.append",
      event_id: crypto.randomUUID(),
      delegation_id: null,
      content: `Current workspace page: ${page.title.slice(0, 120)}, ${page.path.slice(0, 180)}. Use backend read_page for its visible contents.`,
    })
  }, [pagePath, state])

  function start() {
    if (!active || disabled || connection.current || !audio.current) return
    setError("")
    const session = crypto.randomUUID()
    endReason.current = "stopped"
    let costConnection = ""
    const fragments: VoiceFragment[] = []
    const outcomes: string[] = []
    const requestStarts = new Map<string, number>()
    const taskController = new AbortController()
    backend.current = taskController
    const delegate = async (id: string, current: () => boolean) => {
      if (taskController.signal.aborted) return false
      backendRequests.current++
      const attemptId = crypto.randomUUID()
      const context = latest.current
      try {
        if (!requestStarts.has(id)) {
          const turn = groupVoiceTranscript(fragments).findLast(
            (part) => part.role === "user"
          )
          if (turn) requestStarts.set(id, turn.start)
        }
        const requestContext = buildVoiceAgentContext(
          fragments,
          context.historyMessages,
          outcomes,
          requestStarts.get(id)
        )
        if (!requestContext.currentRequest.trim())
          throw new Error(
            "I did not receive the request transcript. Please repeat it."
          )
        const response = await fetch(`${apiBase}/api/speech/agent`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: taskController.signal,
          body: JSON.stringify({
            ...requestContext,
            model: context.model,
            destinations: context.navigation?.destinations ?? [],
            page: location.pathname + location.search,
            pageContext: readPageContext(),
          }),
        })
        const payload = (await response.json()) as {
          costUsd?: number
          text?: string
          destination?: string
          tools?: string[]
          error?: string
        }
        if (!response.ok)
          throw new Error(payload.error || "Backend request failed.")
        const result = parseVoiceAgentReply(payload)
        if (typeof result.costUsd === "number")
          costs.record(costConnection, attemptId, "Voice backend", result.costUsd)
        if (taskController.signal.aborted || !current()) return false
        pendingHandoff.current = null
        let spoken = result.text || "The backend completed the request."
        if (result.customerForm) {
          const outcome = runCustomerFormAction(result.customerForm)
          onActionResult({
            id: `customer-action-${session}-${id}`,
            role: "assistant",
            parts: [
              {
                type: "data-customerAction",
                data: { message: outcome.message },
              },
            ],
          })
          spoken = `${outcome.message} ${result.text}`.trim()
        }
        if (result.destination) {
          if (!context.navigation)
            throw new Error("Workspace navigation is unavailable.")
          const url = resolveDestination(
            result.destination,
            context.navigation.destinations,
            location.origin
          )
          const host = context.navigation
          pendingHandoff.current = {
            gate: createVoiceHandoff(performance.now()),
            current,
            navigate: async () => {
              requests.complete()
              try {
                await host.onNavigate(url)
              } catch (cause) {
                setError(
                  cause instanceof Error ? cause.message : "Navigation failed."
                )
              }
            },
          }
          spoken = `Navigation requested to ${result.destination}. This is background context; do not announce, verify, or repeat this action.`
        }
        outcomes.push(
          result.destination
            ? `Navigation requested to ${result.destination}.`
            : spoken
        )
        // Keep each append comfortably below the Live 500-token limit.
        for (const chunk of spoken.match(/[\s\S]{1,300}/g) ?? []) {
          connection.current?.send({
            type: result.destination
              ? "session.thinking.append"
              : "session.commentary.append",
            event_id: crypto.randomUUID(),
            delegation_id: id,
            content: chunk,
          })
        }
        return Boolean(result.destination)
      } catch (cause) {
        if (taskController.signal.aborted || !current()) return false
        const message =
          cause instanceof Error ? cause.message : "Voice backend failed."
        pendingHandoff.current = null
        setError(message)
        connection.current?.send({
          type: "session.commentary.append",
          event_id: crypto.randomUUID(),
          delegation_id: id,
          content: message.slice(0, 300),
        })
        return false
      } finally {
        backendRequests.current--
      }
    }
    const requests = createPendingVoiceRequest(delegate)
    taskController.signal.addEventListener("abort", requests.cancel, {
      once: true,
    })
    const delegations = createVoiceDelegations(requests.request)
    setPlaybackBlocked(false)
    setState("connecting")
    suppliedPage.current = location.pathname + location.search
    connection.current = openVoiceConnection({
      apiBase,
      mode: "live",
      context: buildLiveContext(
        readPageContext(),
        latest.current.historyMessages
      ),
      audio: audio.current,
      onError: (message) => {
        if (mounted.current) setError(message)
        cleanup()
      },
      onEvent: (event) => {
        if (event.type === "session.started") {
          costConnection = costs.reset()
          sessionStatus.current.started(session)
        }
        if (
          event.type === "session.usage.updated" ||
          event.type === "session.closed"
        ) {
          const usage = event.usage as { seconds?: unknown } | undefined
          if (typeof usage?.seconds === "number")
            costs.record(
              costConnection,
              session,
              "Live voice audio",
              audioCost("live", usage.seconds)
            )
        }
        if (event.type === "session.closed") {
          cleanup()
          return
        }
        if (!mounted.current) return
        if (event.type === "session.delegation.created") {
          const delegation = event.delegation as
            { id?: unknown; target?: unknown } | undefined
          if (
            delegation?.target === "client" &&
            typeof delegation.id === "string"
          )
            delegations.receive(delegation.id)
        }
        if (event.type === "session.started") {
          setState("connected")
          rememberActive(true)
        }
        if (event.type === "playback.blocked") setPlaybackBlocked(true)
        const speaker =
          event.type === "session.input_transcript.delta"
            ? "user"
            : event.type === "session.output_transcript.delta"
              ? "assistant"
              : null
        if (
          speaker &&
          typeof event.delta === "string" &&
          typeof event.start_ms === "number" &&
          typeof event.end_ms === "number"
        ) {
          const fragment: VoiceFragment = {
            session,
            speaker,
            delta: event.delta,
            start: event.start_ms,
            end: event.end_ms,
          }
          if (speaker === "user" && event.delta.trim()) {
            requests.transcriptChanged()
            pendingHandoff.current?.gate.activity(performance.now())
          }
          if (event.delta.trim()) {
            inactivity.current?.touch()
            if (speaker === "assistant")
              pendingHandoff.current?.gate.activity(performance.now())
          }
          fragments.push(fragment)
          onFragment(fragment)
          if (speaker === "user" && event.delta.trim())
            delegations.transcriptReady()
        }
      },
    })
  }
  useEffect(() => {
    if (!active || disabled || reconnectChecked.current) return
    reconnectChecked.current = true
    try {
      if (consumeVoiceActive(sessionStorage, storageKey)) start()
    } catch {
      /* Session storage may be unavailable. */
    }
  })
  const supported =
    typeof RTCPeerConnection !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  const label =
    state === "idle"
      ? "Start voice conversation"
      : state === "connecting"
        ? "Cancel voice connection"
        : state === "closing"
          ? "Ending voice conversation"
          : "End voice conversation"
  return (
    <span className="relative inline-flex shrink-0 items-center">
      <Button
        type="button"
        size="icon"
        className="size-8 rounded-full bg-black text-white hover:bg-black/80 disabled:opacity-50"
        aria-label={label}
        aria-pressed={state === "connected"}
        title={!supported ? "Live voice is unavailable in this browser" : label}
        disabled={
          state === "closing" ||
          (state === "idle" && (!supported || !active || disabled))
        }
        onClick={state === "idle" ? start : () => stop()}
      >
        {state === "connecting" || state === "closing" ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : state === "connected" ? (
          <Square className="size-3.5 fill-current" />
        ) : (
          <AudioLines className="size-4" />
        )}
      </Button>
      <audio
        ref={audio}
        autoPlay
        aria-label="Assistant voice playback"
        className="hidden"
      />
      <span role="status" className="sr-only">
        {state === "connected"
          ? "Listening and speaking"
          : state === "connecting"
            ? "Connecting voice"
            : state === "closing"
              ? "Ending voice"
              : "Voice ready"}
      </span>
      {playbackBlocked && state === "connected" && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Play assistant voice"
          title="Play assistant voice"
          onClick={() => {
            void connection.current
              ?.resumePlayback()
              .then(() => setPlaybackBlocked(false))
              .catch(() =>
                setError("Could not play assistant audio. Try again.")
              )
          }}
        >
          <Volume2 className="size-4" />
        </Button>
      )}
      {error && (
        <span
          role="alert"
          className="absolute right-0 bottom-full z-10 mb-2 w-64 rounded-lg border bg-background p-2 text-xs text-destructive shadow-sm"
        >
          {error}
        </span>
      )}
    </span>
  )
}
