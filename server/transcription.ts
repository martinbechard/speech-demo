// AI attribution: Modified with AI assistance.
// Responsibility: Handle speech requests with server-held OpenAI credentials.
// Design: public/design.html#api-routing
import express from "express"
import { apiCors } from "./api-cors"
import { liveContextSchema } from "@/lib/page-context"
import { liveAgentInput, runLiveAgent } from "./live-agent"

/** Build speech endpoints with injectable upstreams and demo CORS support. */
export function transcriptionRouter({
  apiKey = () => process.env.OPENAI_API_KEY,
  request = fetch,
  agent = runLiveAgent,
}: {
  apiKey?: () => string | undefined
  request?: typeof fetch
  agent?: typeof runLiveAgent
} = {}) {
  const router = express.Router()
  router.use(apiCors())
  router.post("/agent", express.json({ limit: "256kb" }), async (req, res) => {
    const parsed = liveAgentInput.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid voice agent request." })
      return
    }
    if (!apiKey()) {
      res.status(503).json({ error: "OpenAI is not configured." })
      return
    }
    const controller = new AbortController()
    res.on("close", () => controller.abort())
    try {
      const result = await agent(
        parsed.data,
        AbortSignal.any([controller.signal, AbortSignal.timeout(60000)])
      )
      if (!res.destroyed) res.json(result)
    } catch {
      if (!res.destroyed)
        res.status(502).json({
          error:
            "The voice backend could not complete the request. Please try again.",
        })
    }
  })
  router.post("/session", express.json({ limit: "64kb" }), async (req, res) => {
    const { mode, sdp } = req.body ?? {}
    const context = liveContextSchema.optional().safeParse(req.body?.context)
    if (
      !context.success ||
      (mode !== "live" && mode !== "realtime") ||
      typeof sdp !== "string" ||
      !sdp.startsWith("v=0")
    ) {
      res
        .status(400)
        .json({ error: "A supported voice mode and SDP offer are required." })
      return
    }
    const key = apiKey()
    if (!key) {
      res
        .status(503)
        .json({ error: "OpenAI speech input is not configured on the server." })
      return
    }
    const controller = new AbortController()
    res.on("close", () => controller.abort())
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(45000),
    ])
    try {
      if (mode === "live") {
        const upstream = await request(
          "https://api.openai.com/v1/live/sessions",
          {
            method: "POST",
            signal,
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              session: {
                model: "gpt-live-1.1",
                input: context.data
                  ? [
                      {
                        type: "message",
                        role: "developer",
                        content: [
                          {
                            type: "input_text",
                            text: `You are embedded in ${context.data.page.title}, currently at ${context.data.page.path}. The supplied conversation is history, not a new request. On connection or reconnection, wait silently for fresh user input. Do not repeat a navigation request or announce the current page. The backend read_page tool can inspect visible workspace content.`,
                          },
                        ],
                      },
                      ...context.data.history.map((item) => ({
                        type: "message",
                        role: item.role,
                        content: [
                          {
                            type:
                              item.role === "assistant"
                                ? "output_text"
                                : "input_text",
                            text: item.text,
                          },
                        ],
                      })),
                      {
                        type: "message",
                        role: "developer",
                        content: [
                          {
                            type: "input_text",
                            text: "End of historical conversation. There is no pending user request. Wait silently for fresh user speech; do not finish, repeat, or acknowledge any historical navigation.",
                          },
                        ],
                      },
                    ]
                  : [],
                instructions:
                  "You are the workspace voice assistant. Your backend agent can reason, search the web, read the current workspace page, and navigate workspace pages. Delegate all app actions, lookups, and reasoning tasks to the client backend. Every navigation request requires a client delegation, including retries; saying Okay or Sure alone does not execute navigation. Requests to go to, open, switch to, or visit a workspace page, in any language, must be delegated to the backend, which calls navigate. You cannot navigate by speaking. Do not treat your acknowledgement as task completion. Continue listening while it works. For navigation, acknowledge at most once, as briefly as possible; extra speech delays navigation. Background page updates and navigation results require no spoken response. Do not automatically check or announce navigation completion. After a page change or reconnection, do not say heading there, opening, already there, or any other navigation follow-up. Restored messages belong to the previous session and do not require an answer. Only answer location questions when the user asks. Ask clarifying questions naturally when needed.",
                delegation: { type: "client" },
              },
              transport: { type: "webrtc", sdp },
            }),
          }
        )
        if (!upstream.ok) {
          res.status(502).json({
            error: `GPT-Live-1.1 connection failed (HTTP ${upstream.status}). Check model access, key, and quota.`,
          })
          return
        }
        const result = (await upstream.json()) as {
          session?: { id?: unknown }
          transport?: { sdp?: unknown }
        }
        if (
          typeof result.session?.id !== "string" ||
          typeof result.transport?.sdp !== "string"
        )
          throw new Error("Invalid Live response")
        res.status(201).json({ sdp: result.transport.sdp })
        return
      }
      // Mint a transcription-only credential, then use it for the SDP exchange.
      // Neither the project key nor the short-lived token is returned to the browser.
      const tokenResponse = await request(
        "https://api.openai.com/v1/realtime/client_secrets",
        {
          method: "POST",
          signal,
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            session: {
              type: "transcription",
              audio: {
                input: {
                  transcription: { model: "gpt-live-transcribe", delay: "low" },
                  turn_detection: null,
                },
              },
            },
          }),
        }
      )
      if (!tokenResponse.ok) {
        res.status(502).json({
          error: `Real-time dictation setup failed (HTTP ${tokenResponse.status}). Check model access, key, and quota.`,
        })
        return
      }
      const token = (await tokenResponse.json()) as { value?: unknown }
      if (typeof token.value !== "string" || !token.value)
        throw new Error("Invalid credential")
      const answer = await request("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${token.value}`,
          "Content-Type": "application/sdp",
        },
        body: sdp,
      })
      if (!answer.ok) {
        res.status(502).json({
          error: `Real-time dictation connection failed (HTTP ${answer.status}). Please try again.`,
        })
        return
      }
      const answerSdp = await answer.text()
      if (!answerSdp.startsWith("v=0")) throw new Error("Invalid SDP answer")
      res.status(201).json({ sdp: answerSdp })
    } catch {
      if (!res.headersSent && !res.destroyed)
        res.status(502).json({
          error: "Could not connect to OpenAI voice. Please try again.",
        })
    }
  })
  router.post(
    "/whisper",
    express.raw({
      type: ["audio/*", "video/webm", "application/octet-stream"],
      limit: "24mb",
    }),
    async (req, res) => {
      const type = req.get("content-type")?.split(";")[0]
      const extensions: Record<string, string> = {
        "audio/webm": "webm",
        "video/webm": "webm",
        "audio/mp4": "mp4",
        "audio/ogg": "ogg",
        "audio/wav": "wav",
      }
      if (
        !type ||
        !extensions[type] ||
        !Buffer.isBuffer(req.body) ||
        !req.body.length
      ) {
        res.status(400).json({
          error:
            "Send a nonempty audio recording in WebM, MP4, Ogg, or WAV format.",
        })
        return
      }
      const key = apiKey()
      if (!key) {
        res.status(503).json({
          error: "OpenAI speech input is not configured on the server.",
        })
        return
      }
      const controller = new AbortController()
      res.on("close", () => controller.abort())
      try {
        const form = new FormData()
        form.set("model", "whisper-1")
        form.set("response_format", "verbose_json")
        form.set(
          "file",
          new Blob([new Uint8Array(req.body)], { type }),
          `recording.${extensions[type]}`
        )
        const result = await request(
          "https://api.openai.com/v1/audio/transcriptions",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(60000),
            ]),
          }
        )
        if (!result.ok) {
          res.status(502).json({
            error: `OpenAI transcription failed (HTTP ${result.status}). Check your key, access, and quota.`,
          })
          return
        }
        const body = (await result.json()) as {
          text?: unknown
          duration?: unknown
        }
        if (typeof body.text !== "string") throw new Error("Invalid transcript")
        res.json({
          text: body.text,
          ...(typeof body.duration === "number"
            ? { duration: body.duration }
            : {}),
        })
      } catch {
        if (!res.headersSent && !res.destroyed)
          res.status(502).json({
            error: "Could not transcribe the recording. Please try again.",
          })
      }
    }
  )
  router.use(
    (
      error: { type?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (error.type === "entity.too.large")
        res
          .status(413)
          .json({ error: "Recording is too large. Keep it under 24 MB." })
      else if (error.type === "entity.parse.failed")
        res.status(400).json({ error: "Invalid JSON body." })
      else next(error)
    }
  )
  return router
}
