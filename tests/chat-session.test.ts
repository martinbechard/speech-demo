import assert from "node:assert/strict"
import { test } from "node:test"
import {
  readSession,
  saveSession,
  resolveDestination,
} from "../lib/chat-session"
import type { ChatUIMessage } from "../tools"

test("conversation and model survive storage roundtrip without replaying navigation", () => {
  const entries = new Map<string, string>()
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value)
    },
  }
  const messages: ChatUIMessage[] = [
    {
      id: "a",
      role: "assistant",
      parts: [
        {
          type: "tool-navigate",
          toolCallId: "n",
          input: { destination: "team" },
          state: "output-available",
          output: { url: "http://localhost/team", status: "requested" },
        },
      ],
    },
  ]
  assert.equal(saveSession(storage, "test", { messages, model: "sol" }), true)
  assert.deepEqual(readSession(storage, "test"), { messages, model: "sol" })
  entries.set("bad", "garbage")
  assert.deepEqual(readSession(storage, "bad"), { messages: [], model: "" })
  messages[0].parts = [
    {
      type: "tool-navigate",
      toolCallId: "pending",
      input: { destination: "team" },
      state: "input-available",
    },
  ]
  saveSession(storage, "pending", { messages, model: "sol" })
  const part = readSession(storage, "pending").messages[0].parts[0]
  assert.ok("state" in part && part.state === "output-error")
  assert.equal(
    saveSession(
      {
        setItem() {
          throw new Error("full")
        },
      },
      "test",
      { messages, model: "sol" }
    ),
    false
  )
})

test("navigation resolves only approved same-origin HTTP destinations", () => {
  const origin = "http://localhost"
  assert.equal(
    resolveDestination(
      "team",
      [{ id: "team", label: "Team", url: "/team" }],
      origin
    ),
    `${origin}/team`
  )
  assert.throws(() => resolveDestination("unknown", [], origin))
  for (const url of [
    "https://other.example/",
    "//other.example/",
    "javascript:alert(1)",
  ]) {
    assert.throws(() =>
      resolveDestination("x", [{ id: "x", label: "x", url }], origin)
    )
  }
})
