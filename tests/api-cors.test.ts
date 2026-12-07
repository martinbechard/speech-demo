// AI attribution: Generated with AI assistance.
// Responsibility: Verify cross-origin demo requests and server-held credentials.
// Design: public/design.html#api-routing
import assert from "node:assert/strict"
import test from "node:test"
import express from "express"
import { apiCors } from "../server/api-cors"
import { transcriptionRouter } from "../server/transcription"

test("demo CORS allows any origin, JSON/audio preflights, and streamed replies", async () => {
  const app = express()
  const origin = "http://127.0.0.1:3200"
  let calls = 0
  app.use("/api", apiCors())
  app.post("/api/chat", (_req, res) => {
    calls++
    res.setHeader("Content-Type", "text/event-stream")
    res.setHeader("x-vercel-ai-ui-message-stream", "v1")
    res.write('data: {"type":"start"}\n\n')
    res.end("data: [DONE]\n\n")
  })
  const server = app.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const base = `http://127.0.0.1:${address.port}`
  try {
    for (const path of [
      "/api/chat",
      "/api/speech/whisper",
      "/api/speech/session",
      "/api/speech/agent",
    ]) {
      const preflight = await fetch(base + path, {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      })
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers.get("access-control-allow-origin"), "*")
      assert.equal(
        preflight.headers.get("access-control-allow-credentials"),
        null
      )
    }
    assert.equal(calls, 0)
    for (const originHeader of [
      origin,
      base,
      "http://127.0.0.1:3311",
      "https://another-demo.example",
      "null",
      undefined,
    ]) {
      const response = await fetch(base + "/api/chat", {
        method: "POST",
        headers: originHeader ? { Origin: originHeader } : {},
      })
      assert.equal(response.status, 200)
      assert.match(await response.text(), /\[DONE\]/)
      assert.equal(response.headers.get("access-control-allow-origin"), "*")
      if (originHeader)
        assert.equal(
          response.headers.get("access-control-expose-headers"),
          "x-vercel-ai-ui-message-stream"
        )
    }
    assert.equal(calls, 6)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test("a direct speech request from an arbitrary demo origin uses only server-held OpenAI credentials", async () => {
  let calls = 0
  const app = express()
  app.use(
    "/api/speech",
    transcriptionRouter({
      apiKey: () => "server-only",
      request: async (_url, init) => {
        calls++
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          "Bearer server-only"
        )
        return Response.json({ text: "Direct dictation" })
      },
    })
  )
  const server = app.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/speech/whisper`,
      {
        method: "POST",
        headers: {
          Origin: "https://another-demo.example",
          "Sec-Fetch-Site": "cross-site",
          "Content-Type": "audio/webm",
        },
        body: new Uint8Array([1, 2, 3]),
      }
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get("access-control-allow-origin"), "*")
    assert.deepEqual(await response.json(), { text: "Direct dictation" })
    assert.equal(calls, 1)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
