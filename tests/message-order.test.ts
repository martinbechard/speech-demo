import assert from "node:assert/strict"
import test from "node:test"
import { createMessageOrder } from "../lib/message-order"

test("typed messages following voice stay below it while streams update", () => {
  const order = createMessageOrder()
  const voice = [
    { id: "voice-user", text: "Allô" },
    { id: "voice-assistant", text: "Salut" },
  ]
  order.observe(voice)
  const typed = [{ id: "typed-user", text: "ceci est un test" }]
  assert.deepEqual(
    order.merge(typed, voice).map((x) => x.id),
    ["voice-user", "voice-assistant", "typed-user"]
  )
  typed.push({ id: "typed-assistant", text: "Bien reçu" })
  const updated = order.merge(typed, [{ ...voice[0], text: "Allô." }, voice[1]])
  assert.deepEqual(
    updated.map((x) => x.id),
    ["voice-user", "voice-assistant", "typed-user", "typed-assistant"]
  )
  assert.equal(updated[0].text, "Allô.")
  order.observe([{ id: "next-voice" }])
  assert.equal(
    order.merge(typed, [...voice, { id: "next-voice", text: "Merci" }]).at(-1)
      ?.id,
    "next-voice"
  )
})

test("moving voice to chat history deduplicates and preserves order on reload", () => {
  const order = createMessageOrder()
  order.merge([{ id: "initial" }])
  order.observe([{ id: "voice" }])
  order.merge([{ id: "initial" }, { id: "typed" }])
  const saved = order.merge(
    [{ id: "initial" }, { id: "typed" }, { id: "voice" }],
    [{ id: "voice" }]
  )
  assert.deepEqual(
    saved.map((x) => x.id),
    ["initial", "voice", "typed"]
  )
  assert.deepEqual(createMessageOrder().merge(saved), saved)
})
