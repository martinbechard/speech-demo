// AI attribution: Generated with AI assistance.
// Responsibility: Verify draft fidelity, clearing, isolation, and unavailable-storage behavior.
import assert from "node:assert/strict"
import test from "node:test"
import { readDraft, saveDraft } from "../lib/chat-draft"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  }
}

test("draft survives page handoff with whitespace, newlines, and Unicode intact", () => {
  const storage = memoryStorage()
  const text = "  Customer notes\nUnfinished: café 👋  "
  assert.equal(saveDraft(storage, "hybrid", text), true)
  assert.equal(readDraft(storage, "hybrid"), text)
  assert.equal(readDraft(storage, "another-chat"), "")
})

test("sending or New chat clears the draft without altering submitted history", () => {
  const storage = memoryStorage()
  storage.setItem("hybrid", "conversation")
  saveDraft(storage, "hybrid", "unsent")
  saveDraft(storage, "hybrid", "")
  assert.equal(storage.getItem("hybrid:draft"), null)
  assert.equal(readDraft(storage, "hybrid"), "")
  assert.equal(storage.getItem("hybrid"), "conversation")
})

test("restoring an older page reads the newest draft or cleared value", () => {
  const storage = memoryStorage()
  saveDraft(storage, "hybrid", "before navigation")
  saveDraft(storage, "hybrid", "edited on Customer")
  assert.equal(readDraft(storage, "hybrid"), "edited on Customer")
  saveDraft(storage, "hybrid", "")
  assert.equal(readDraft(storage, "hybrid"), "")
})

test("blocked or full storage does not throw into the composer", () => {
  const fail = () => {
    throw new Error("storage denied")
  }
  const storage = { getItem: fail, setItem: fail, removeItem: fail }
  assert.equal(readDraft(storage, "hybrid"), "")
  assert.equal(saveDraft(storage, "hybrid", "draft"), false)
  assert.equal(saveDraft(storage, "hybrid", ""), false)
})
