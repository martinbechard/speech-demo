import assert from "node:assert/strict"
import test from "node:test"
import { createVoiceDelegations } from "../lib/voice-delegation"

test("delegation before fresh transcript waits and executes once when text arrives", () => {
  const calls: string[] = []
  const queue = createVoiceDelegations((id) => calls.push(id))
  queue.receive("first")
  queue.receive("first")
  assert.deepEqual(calls, [])
  queue.transcriptReady()
  queue.transcriptReady()
  queue.receive("first")
  assert.deepEqual(calls, ["first"])
})

test("transcript before delegation executes immediately and a new session waits again", () => {
  const calls: string[] = []
  const queue = createVoiceDelegations((id) => calls.push(id))
  queue.transcriptReady()
  queue.receive("first")
  queue.receive("next")
  const reconnected = createVoiceDelegations((id) => calls.push(id))
  reconnected.receive("restored")
  assert.deepEqual(calls, ["first", "next"])
})

test("trace distinguishes waiting and duplicate delegation without changing execution", () => {
  const events: string[] = []
  const calls: string[] = []
  const queue = createVoiceDelegations(
    (id) => calls.push(id),
    (event) => {
      events.push(event)
      throw Error("observer failed")
    }
  )
  queue.receive("one")
  queue.receive("one")
  queue.transcriptReady()
  assert.deepEqual(calls, ["one"])
  assert.deepEqual(events, [
    "delegation.waiting-for-transcript",
    "delegation.duplicate-ignored",
  ])
})
