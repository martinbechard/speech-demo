import assert from "node:assert/strict"
import test from "node:test"
import {
  parseVoiceAgentReply,
  createVoiceRequestVersion,
} from "../lib/voice-agent-reply"

test("final navigation action and ordinary reply are distinct", () => {
  assert.equal(
    parseVoiceAgentReply({ text: "", navigation: { destination: "customer" } })
      .destination,
    "customer"
  )
  assert.equal(
    parseVoiceAgentReply({ text: "Four.", navigation: null }).destination,
    undefined
  )
  assert.equal(
    parseVoiceAgentReply({ text: "", destination: "team" }).destination,
    "team"
  )
})

test("rejects malformed actions rather than falling back to legacy navigation", () => {
  for (const navigation of [
    { url: "/customer.html" },
    { destination: "customer", url: "/other" },
    "customer",
    {},
  ]) {
    assert.throws(() => parseVoiceAgentReply({ text: "", navigation }))
  }
  assert.throws(() =>
    parseVoiceAgentReply({
      text: "",
      navigation: null,
      destination: "customer",
    })
  )
})

test("new user speech supersedes a pending navigation even before another delegation", () => {
  const versions = createVoiceRequestVersion()
  const first = versions.advance()
  assert.equal(versions.current(first), true)
  versions.advance() // user corrects the destination while the response is in flight
  assert.equal(versions.current(first), false)
  const correction = versions.advance()
  assert.equal(versions.current(correction), true)
})
