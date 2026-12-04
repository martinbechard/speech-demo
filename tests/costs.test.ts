import assert from "node:assert/strict"
import test from "node:test"
import {
  audioCost,
  estimateModelCost,
  recordCost,
  type CostState,
} from "../lib/costs"
import type { LanguageModelUsage } from "ai"
const usage = (
  inputTokens: number,
  outputTokens: number,
  cached: number
): LanguageModelUsage => ({
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
  inputTokenDetails: {
    noCacheTokens: inputTokens - cached,
    cacheReadTokens: cached,
    cacheWriteTokens: 0,
  },
  outputTokenDetails: { textTokens: outputTokens, reasoningTokens: 0 },
})
test("model costs include discounted cached input and search calls", () => {
  assert.ok(
    Math.abs(
      estimateModelCost("openai/gpt-6.2-sol", usage(1000, 100, 500), 1)! -
        0.01205
    ) < 1e-10
  )
  assert.equal(estimateModelCost("unknown", usage(1, 1, 0)), undefined)
})
test("long context uses the long input and output rates", () => {
  assert.equal(estimateModelCost("gpt-6.2-sol", usage(300000, 1000, 0)), 1.215)
})
test("cumulative usage replaces snapshots, backend charges add, and old connections are ignored", () => {
  let state: CostState = { connection: "a", entries: [] }
  state = recordCost(state, "a", {
    id: "voice",
    label: "Voice",
    usd: audioCost("live", 60),
  })
  state = recordCost(state, "a", { id: "backend", label: "Backend", usd: 0.01 })
  state = recordCost(state, "a", {
    id: "voice",
    label: "Voice",
    usd: audioCost("live", 120),
  })
  assert.equal(state.entries.length, 2)
  assert.equal(
    state.entries.reduce((sum, entry) => sum + entry.usd, 0),
    0.11
  )
  const reset: CostState = { connection: "b", entries: [] }
  assert.equal(
    recordCost(reset, "a", { id: "late", label: "Late", usd: 1 }),
    reset
  )
  assert.equal(reset.entries.length, 0)
})
test("audio rates exclude primed idle time when no audio duration is reported", () => {
  assert.equal(audioCost("realtime", 0), 0)
  assert.equal(audioCost("realtime", 60), 0.017)
  assert.equal(audioCost("whisper", 60), 0.006)
})
