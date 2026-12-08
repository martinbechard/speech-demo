import assert from "node:assert/strict"
import test from "node:test"
import {
  readDelegationSettings,
  resolveDelegationSettings,
} from "../lib/delegation-settings"

test("delegation defaults follow chat, explicit settings override and persist", () => {
  const defaults = readDelegationSettings({ getItem: () => null }, "chat")
  assert.deepEqual(resolveDelegationSettings(defaults, "openai/gpt-6-astra"), {
    model: "openai/gpt-6-astra",
    reasoningEffort: undefined,
  })
  const selected = readDelegationSettings(
    {
      getItem: (key) => {
        assert.equal(key, "chat:delegation")
        return JSON.stringify({ model: "openai/gpt-6.2-sol", thinking: "high" })
      },
    },
    "chat"
  )
  assert.deepEqual(resolveDelegationSettings(selected, "openai/gpt-6-luna"), {
    model: "openai/gpt-6.2-sol",
    reasoningEffort: "high",
  })
})

test("invalid or unavailable stored settings safely retain previous default behavior", () => {
  for (const value of [
    "bad json",
    '{"model":"unknown","thinking":"high"}',
    '{"model":"chat","thinking":"extreme"}',
  ]) {
    assert.deepEqual(readDelegationSettings({ getItem: () => value }, "chat"), {
      model: "chat",
      thinking: "default",
    })
  }
  assert.equal(
    readDelegationSettings(
      {
        getItem: () => {
          throw Error("blocked")
        },
      },
      "chat"
    ).model,
    "chat"
  )
})
