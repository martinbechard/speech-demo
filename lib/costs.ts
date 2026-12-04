import type { LanguageModelUsage } from "ai"

// Standard USD rates, verified 2026-12-04 against OpenAI API pricing.
// Estimates exclude taxes and account-specific discounts.
const rates: Record<string, [number, number, number]> = {
  "gpt-6-luna": [0.1, 0.5, 0.01],
  "gpt-6.2-sol": [2, 10, 0.1],
  "gpt-6-astra": [10, 50, 1],
}
export function estimateModelCost(
  model: string,
  usage: LanguageModelUsage,
  searches = 0
) {
  const rate = rates[model.replace(/^openai\//, "")]
  if (
    !rate ||
    usage.inputTokens === undefined ||
    usage.outputTokens === undefined
  )
    return undefined
  const long = usage.inputTokens > 272000
  const inputRate = rate[0] * (long ? 2 : 1)
  const outputRate = rate[1] * (long ? 1.5 : 1)
  const cachedRate = rate[2] * (long ? 2 : 1)
  const cached = usage.inputTokenDetails.cacheReadTokens ?? 0
  return (
    ((usage.inputTokens - cached) * inputRate +
      cached * cachedRate +
      usage.outputTokens * outputRate) /
      1000000 +
    searches * 0.01
  )
}
export function audioCost(
  model: "live" | "realtime" | "whisper",
  seconds: number
) {
  return (
    (Math.max(0, seconds) / 60) *
    { live: 0.05, realtime: 0.017, whisper: 0.006 }[model]
  )
}
export type CostEntry = { id: string; label: string; usd: number }
export type CostState = { connection: string; entries: CostEntry[] }
export function recordCost(
  state: CostState,
  connection: string,
  entry: CostEntry
): CostState {
  if (
    connection !== state.connection ||
    !Number.isFinite(entry.usd) ||
    entry.usd < 0
  )
    return state
  const existing = state.entries.find((item) => item.id === entry.id)
  if (existing?.usd === entry.usd && existing.label === entry.label)
    return state
  return {
    ...state,
    entries: existing
      ? state.entries.map((item) => (item.id === entry.id ? entry : item))
      : [...state.entries, entry],
  }
}
