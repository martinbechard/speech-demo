import assert from "node:assert/strict"
import test from "node:test"
import { createInactivityTimer } from "../lib/voice-inactivity"

test("transcript activity postpones timeout; expiry fires once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  let expired = 0
  const timer = createInactivityTimer(60, () => expired++)
  timer.touch()
  t.mock.timers.tick(59000)
  assert.equal(expired, 0)
  timer.touch()
  t.mock.timers.tick(59000)
  assert.equal(expired, 0)
  t.mock.timers.tick(1000)
  assert.equal(expired, 1)
  t.mock.timers.tick(60000)
  assert.equal(expired, 1)
})

test("stop/unmount cancels timeout and zero disables it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  let expired = 0
  const timer = createInactivityTimer(1, () => expired++)
  timer.touch()
  timer.cancel()
  createInactivityTimer(0, () => expired++).touch()
  t.mock.timers.tick(100000)
  assert.equal(expired, 0)
})
