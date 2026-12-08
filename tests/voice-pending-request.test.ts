import assert from "node:assert/strict"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { createPendingVoiceRequest } from "../lib/voice-pending-request"

async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await delay(2)
  assert.ok(check(), "expected request transition")
}

test("late caption retains the request and reconciles without another delegation", async () => {
  const calls: string[] = []
  let release!: () => void
  let valid!: () => boolean
  const queue = createPendingVoiceRequest(async (id, current) => {
    calls.push(id)
    if (calls.length === 1) {
      valid = current
      await new Promise<void>((resolve) => {
        release = resolve
      })
    }
    return true
  }, 0)
  queue.request("first")
  await until(() => calls.length === 1)
  queue.transcriptChanged()
  assert.equal(valid(), false)
  release()
  await until(() => calls.length === 2)
  assert.deepEqual(calls, ["first", "first"])
  // A caption arriving while the action waits for quiet must also reconcile.
  queue.transcriptChanged()
  await until(() => calls.length === 3)
  queue.complete()
  queue.transcriptChanged()
  await delay(10)
  assert.equal(calls.length, 3)
  queue.cancel()
})

test("new delegation supersedes old work and stopping prevents retries", async () => {
  const calls: string[] = []
  let release!: () => void
  const queue = createPendingVoiceRequest(async (id) => {
    calls.push(id)
    if (calls.length === 1)
      await new Promise<void>((resolve) => {
        release = resolve
      })
    return false
  }, 0)
  queue.request("old")
  await until(() => calls.length === 1)
  queue.transcriptChanged()
  queue.request("new")
  release()
  await until(() => calls.length === 2)
  assert.deepEqual(calls, ["old", "new"])
  queue.transcriptChanged()
  await delay(10)
  assert.equal(calls.length, 2, "completed form or answer must not replay")
  queue.request("stopped")
  queue.cancel()
  await delay(10)
  assert.equal(calls.length, 2)
})

test("tracing observes reconciliation and a broken observer cannot stop execution", async () => {
  let calls = 0
  const events: string[] = []
  const queue = createPendingVoiceRequest(
    async () => {
      calls++
      return true
    },
    0,
    (event) => {
      events.push(event)
      throw Error("observer failed")
    }
  )
  queue.request("test")
  await until(() => calls === 1)
  queue.transcriptChanged()
  await until(() => calls === 2)
  assert.ok(events.includes("request.scheduled"))
  assert.ok(events.includes("request.held"))
  queue.cancel()
})
