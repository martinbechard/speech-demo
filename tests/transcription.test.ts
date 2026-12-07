import assert from "node:assert/strict"
import { test } from "node:test"
import express from "express"
import { transcriptionRouter } from "../server/transcription"

async function serve(
  options: Parameters<typeof transcriptionRouter>[0],
  run: (url: string) => Promise<void>
) {
  const app = express()
  app.use("/api/speech", transcriptionRouter(options))
  const server = app.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  try {
    await run(`http://127.0.0.1:${address.port}/api/speech/whisper`)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
}
const audio = {
  method: "POST",
  headers: { "Content-Type": "audio/webm;codecs=opus" },
  body: new Uint8Array([1, 2, 3]),
}

test("Whisper forwards audio with server credentials and returns only transcript", async () => {
  await serve(
    {
      apiKey: () => "test-server-key",
      request: async (url, init) => {
        assert.equal(url, "https://api.openai.com/v1/audio/transcriptions")
        assert.equal(
          new Headers(init?.headers).get("Authorization"),
          "Bearer test-server-key"
        )
        assert.ok(init?.body instanceof FormData)
        assert.equal(init.body.get("model"), "whisper-1")
        const file = init.body.get("file")
        assert.ok(file instanceof Blob)
        assert.equal(file.size, 3)
        return Response.json({ text: "Hello there", extra: "not returned" })
      },
    },
    async (url) => {
      const response = await fetch(url, audio)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get("cache-control"), "no-store")
      assert.deepEqual(await response.json(), { text: "Hello there" })
    }
  )
})

test("missing key and invalid input do not reach OpenAI, including cross-origin requests", async () => {
  await serve(
    {
      apiKey: () => undefined,
      request: async () => {
        throw new Error("Must not call OpenAI")
      },
    },
    async (url) => {
      assert.equal((await fetch(url, audio)).status, 503)
      assert.equal(
        (await fetch(url, { ...audio, body: new Uint8Array() })).status,
        400
      )
      assert.equal(
        (
          await fetch(url, {
            ...audio,
            headers: { ...audio.headers, Origin: "https://other.example" },
          })
        ).status,
        503
      )
      assert.equal(
        (
          await fetch(url, {
            ...audio,
            headers: { "Content-Type": "text/plain" },
          })
        ).status,
        400
      )
    }
  )
})

test("upstream failures have a clear error without leaking upstream details", async () => {
  await serve(
    {
      apiKey: () => "test-key",
      request: async () =>
        Response.json({ error: "private detail" }, { status: 401 }),
    },
    async (url) => {
      const response = await fetch(url, audio)
      assert.equal(response.status, 502)
      const body = await response.text()
      assert.match(body, /HTTP 401/)
      assert.doesNotMatch(body, /private detail|test-key/)
    }
  )
})

test("GPT-Live-1.1 uses the Live endpoint and returns only its SDP answer", async () => {
  await serve(
    {
      apiKey: () => "test-key",
      request: async (url, init) => {
        assert.equal(url, "https://api.openai.com/v1/live/sessions")
        const config = JSON.parse(String(init?.body))
        assert.equal(config.session.model, "gpt-live-1.1")
        assert.equal(config.session.delegation.type, "client")
        assert.match(config.session.instructions, /acknowledge at most once/)
        assert.match(
          config.session.instructions,
          /Background page updates and navigation results require no spoken response/
        )
        assert.match(
          config.session.instructions,
          /Do not automatically check or announce navigation completion/
        )
        assert.match(
          config.session.input[0].content[0].text,
          /wait silently for fresh user input/
        )

        assert.match(
          config.session.input[0].content[0].text,
          /Fieldwork.*\/team/
        )
        assert.equal(config.session.input[1].role, "user")
        assert.equal(
          config.session.input[1].content[0].text,
          "Remember the customer portal"
        )
        assert.equal(config.session.input[2].content[0].type, "output_text")
        assert.match(
          config.session.input.at(-1).content[0].text,
          /There is no pending user request/
        )
        assert.equal(config.transport.type, "webrtc")
        assert.equal(config.transport.sdp, "v=0 offer")
        return Response.json(
          {
            session: { id: "live_test" },
            transport: { sdp: "v=0 answer" },
            secret: "never return",
          },
          { status: 201 }
        )
      },
    },
    async (url) => {
      const response = await fetch(url.replace("/whisper", "/session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "live",
          sdp: "v=0 offer",
          context: {
            page: { title: "Fieldwork", path: "/team" },
            history: [
              { role: "user", text: "Remember the customer portal" },
              { role: "assistant", text: "Understood." },
            ],
          },
        }),
      })
      assert.equal(response.status, 201)
      assert.deepEqual(await response.json(), { sdp: "v=0 answer" })
    }
  )
})

test("real-time dictation uses a transcription-only credential and does not expose it", async () => {
  let requests = 0
  await serve(
    {
      apiKey: () => "test-key",
      request: async (url, init) => {
        requests++
        if (requests === 1) {
          assert.equal(url, "https://api.openai.com/v1/realtime/client_secrets")
          const config = JSON.parse(String(init?.body))
          assert.equal(config.session.type, "transcription")
          assert.equal(
            config.session.audio.input.transcription.model,
            "gpt-live-transcribe"
          )
          assert.equal(config.session.audio.input.turn_detection, null)
          return Response.json({ value: "temporary-test-token" })
        }
        assert.equal(url, "https://api.openai.com/v1/realtime/calls")
        assert.equal(
          new Headers(init?.headers).get("Authorization"),
          "Bearer temporary-test-token"
        )
        return new Response("v=0 answer")
      },
    },
    async (url) => {
      const response = await fetch(url.replace("/whisper", "/session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "realtime", sdp: "v=0 offer" }),
      })
      assert.equal(response.status, 201)
      assert.deepEqual(await response.json(), { sdp: "v=0 answer" })
      assert.equal(requests, 2)
    }
  )
})

test("voice session validation rejects unknown modes and malformed offers before upstream access", async () => {
  await serve(
    {
      apiKey: () => undefined,
      request: async () => {
        throw new Error("Must not call OpenAI")
      },
    },
    async (url) => {
      for (const [body, status] of [
        [{ mode: "other", sdp: "v=0" }, 400],
        [{ mode: "live", sdp: "" }, 400],
        [{ mode: "live", sdp: "v=0" }, 503],
        [{ mode: "realtime", sdp: "v=0" }, 503],
      ] as const) {
        const response = await fetch(url.replace("/whisper", "/session"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        assert.equal(response.status, status)
      }
    }
  )
})

test("live agent validates requests and forwards context to the shared backend", async () => {
  let calls = 0
  await serve(
    {
      apiKey: () => "test-key",
      agent: async (input, signal) => {
        calls++
        assert.equal(input.transcript, "user: Open Projects")
        assert.equal(input.page, "/team")
        assert.equal(signal.aborted, false)
        return {
          text: "",
          costUsd: 0.001,
          destination: "projects",
          tools: ["navigate"],
        }
      },
    },
    async (url) => {
      const endpoint = url.replace("/whisper", "/agent")
      const valid = {
        transcript: "user: Open Projects",
        page: "/team",
        destinations: [{ id: "projects", label: "Projects", url: "/projects" }],
      }
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(valid),
      })
      assert.equal(response.status, 200)
      assert.equal((await response.json()).destination, "projects")
      const invalid = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...valid, model: "invalid" }),
      })
      assert.equal(invalid.status, 400)
      assert.equal(calls, 1)
    }
  )
})
