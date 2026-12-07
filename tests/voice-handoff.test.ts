import assert from "node:assert/strict"
import test from "node:test"
import {
  createVoiceHandoff,
  consumeVoiceActive,
  setVoiceActive,
} from "../lib/voice-handoff"

test("navigation waits for a quiet interval after its final activity", () => {
  const gate = createVoiceHandoff(0)
  assert.equal(gate.ready(1799), false)
  gate.activity(31000)
  assert.equal(gate.ready(32799), false)
  gate.activity(32500) // More audio or captions postpone the handoff.
  assert.equal(gate.ready(33000), false)
  assert.equal(gate.ready(34300), true)
})

test("active voice reconnects once in the same widget session; manual stop clears it", () => {
  const entries = new Map<string, string>()
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  } as unknown as Storage
  setVoiceActive(storage, "hybrid", true)
  assert.equal(consumeVoiceActive(storage, "other"), false)
  assert.equal(consumeVoiceActive(storage, "hybrid"), true)
  assert.equal(consumeVoiceActive(storage, "hybrid"), false)
  setVoiceActive(storage, "hybrid", true)
  setVoiceActive(storage, "hybrid", false)
  assert.equal(consumeVoiceActive(storage, "hybrid"), false)
})

test("navigation proceeds after quiet even when acknowledgement finished before queueing", () => {
  const gate = createVoiceHandoff(1000)
  assert.equal(gate.ready(2799), false)
  assert.equal(gate.ready(2800), true)
})

test("speech, blocked playback, and backend work restart the quiet interval", () => {
  const gate = createVoiceHandoff(0)
  assert.equal(gate.ready(3000, false), false)
  assert.equal(gate.ready(4799, true), false)
  assert.equal(gate.ready(4800, true), true)
})
