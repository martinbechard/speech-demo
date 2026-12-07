import assert from "node:assert/strict"
import test from "node:test"
import {
  groupVoiceTranscript,
  type VoiceFragment,
} from "../lib/live-transcript"

const part = (
  speaker: VoiceFragment["speaker"],
  delta: string,
  start: number,
  end: number,
  session = "one"
): VoiceFragment => ({ speaker, delta, start, end, session })

test("live transcript separates exchanges instead of accumulating one paragraph per speaker", () => {
  const turns = groupVoiceTranscript([
    part("user", "Hello", 0, 200),
    part("assistant", "Hi", 400, 600),
    part("user", "Next question", 800, 1200),
    part("assistant", "Next answer", 1400, 1600),
  ])
  assert.deepEqual(
    turns.map(({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi" },
      { role: "user", text: "Next question" },
      { role: "assistant", text: "Next answer" },
    ]
  )
})

test("delayed packets use audio timing and preserve spaces and repeated words", () => {
  const turns = groupVoiceTranscript([
    part("assistant", "Hi", 500, 600),
    part("user", "Hello", 0, 100),
    part("user", " hello", 100, 200),
  ])
  assert.deepEqual(
    turns.map(({ text }) => text),
    ["Hello hello", "Hi"]
  )
})

test("pauses and new sessions create separate transcript bubbles", () => {
  const turns = groupVoiceTranscript([
    part("user", "First", 0, 100),
    part("user", "Second", 2000, 2200),
    part("user", "New session", 0, 100, "two"),
  ])
  assert.equal(turns.length, 3)
  assert.equal(new Set(turns.map(({ id }) => id)).size, 3)
})

test("overlapping backchannels do not split either speaker's sentence", () => {
  const turns = groupVoiceTranscript([
    part("user", "Navigue à la page", 0, 1100),
    part("assistant", "D’accord", 1000, 1400),
    part("user", " principale", 1200, 1500),
    part("assistant", ", j’y vais.", 1500, 1800),
  ])
  assert.deepEqual(
    turns.map(({ text }) => text),
    ["Navigue à la page principale", "D’accord, j’y vais."]
  )
})
