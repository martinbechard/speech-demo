import assert from "node:assert/strict"
import test from "node:test"
import { convertToModelMessages, validateUIMessages } from "ai"
import { createVoiceSessionStatus } from "../lib/voice-session-status"
import { readSession, saveSession } from "../lib/chat-session"
import { getTools } from "../tools"

test("started sessions produce exactly one ended entry with the correct reason", () => {
  const status = createVoiceSessionStatus()
  assert.equal(status.ended("stopped"), null)
  status.started("one")
  assert.deepEqual(status.ended("stopped")?.parts, [
    { type: "data-voiceEnded", data: { reason: "stopped" } },
  ])
  assert.equal(status.ended("stopped"), null)
  status.started("two")
  assert.deepEqual(status.ended("inactivity")?.parts, [
    { type: "data-voiceEnded", data: { reason: "inactivity" } },
  ])
  assert.equal(status.ended("stopped"), null)
})

test("status entries survive reload but do not become model speech or tool calls", async () => {
  const status = createVoiceSessionStatus()
  status.started("one")
  const message = status.ended("inactivity")!
  let saved = ""
  const storage = {
    setItem: (_key: string, value: string) => {
      saved = value
    },
    getItem: () => saved,
  }
  assert.equal(
    saveSession(storage, "chat", { messages: [message], model: "test" }),
    true
  )
  const restored = readSession(storage, "chat").messages
  assert.deepEqual(restored, [message])
  const validated = await validateUIMessages({
    messages: restored,
    tools: getTools("test"),
  })
  assert.deepEqual(await convertToModelMessages(validated), [])
})
