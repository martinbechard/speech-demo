import assert from "node:assert/strict"
import test from "node:test"
import { buildVoiceAgentContext } from "../lib/voice-agent-context"

test("current request stays explicit after acknowledgement, without duplicating live history", () => {
  const result = buildVoiceAgentContext(
    [
      {
        session: "s",
        speaker: "user",
        delta: "Open Customer",
        start: 0,
        end: 100,
      },
      {
        session: "s",
        speaker: "assistant",
        delta: "Okay.",
        start: 200,
        end: 300,
      },
    ],
    [
      { id: "prior", role: "user", text: "Open Projects" },
      { id: "voice-s-user-0", role: "user", text: "Open Customer" },
      { id: "voice-s-assistant-200", role: "assistant", text: "Okay." },
    ],
    ["Navigation requested to projects."]
  )
  assert.equal(result.currentRequest, "Open Customer")
  assert.match(result.transcript, /assistant: Okay/)
  assert.match(result.history, /Open Projects/)
  assert.doesNotMatch(result.history, /Open Customer|Okay/)
})

test("assistant-only history cannot become a fresh request", () => {
  assert.equal(
    buildVoiceAgentContext(
      [],
      [{ role: "assistant", text: "Opening Projects" }],
      []
    ).currentRequest,
    ""
  )
})
