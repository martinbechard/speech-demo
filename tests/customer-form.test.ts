import assert from "node:assert/strict"
import test from "node:test"
import {
  createCustomerForm,
  registerCustomerForm,
  readCustomerForm,
  runCustomerFormAction,
  type CustomerFormAction,
} from "../lib/customer-form"
import { parseVoiceAgentReply } from "../lib/voice-agent-reply"
const patch = (fields = {}, submit = false): CustomerFormAction => ({
  fields: { name: null, company: null, city: null, email: null, ...fields },
  submit,
})
const memory = () => {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) || null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

test("assistant fills visible fields, manual edits are preserved, and Add persists once", () => {
  const storage = memory(),
    form = createCustomerForm(storage, [])
  form.apply(patch({ name: "Jamie Lane", company: "Studio" }))
  assert.equal(form.getSnapshot().rows.length, 0)
  assert.equal(form.getSnapshot().draft.name, "Jamie Lane")
  form.edit("email", "jamie@example.com")
  const result = form.apply(patch({}, true))
  assert.equal(result.status, "added")
  assert.equal(result.customer?.company, "Studio")
  assert.equal(form.getSnapshot().draft.name, "")
  assert.equal(createCustomerForm(storage, []).getSnapshot().rows.length, 1)
  assert.equal(
    form.apply(patch({ name: "Jamie Lane", email: "JAMIE@example.com" }, true))
      .status,
    "invalid"
  )
  assert.equal(form.getSnapshot().rows.length, 1)
})

test("invalid email, missing name, malformed actions, and storage failures cannot add", () => {
  const form = createCustomerForm(memory(), [])
  assert.equal(
    form.apply(patch({ name: "Jamie", email: "bad" }, true)).status,
    "invalid"
  )
  assert.equal(
    form.apply(patch({ name: "", email: "a@example.com" }, true)).status,
    "invalid"
  )
  assert.throws(() =>
    form.apply({
      fields: { password: "x" },
      submit: true,
    } as unknown as CustomerFormAction)
  )
  assert.equal(form.getSnapshot().rows.length, 0)
  const blocked = createCustomerForm(
    {
      getItem: () => null,
      setItem: () => {
        throw Error("storage blocked")
      },
    },
    []
  )
  assert.equal(
    blocked.apply(patch({ name: "Jamie", email: "a@example.com" }, true))
      .status,
    "invalid"
  )
  assert.equal(blocked.getSnapshot().rows.length, 0)
  assert.equal(blocked.getSnapshot().draft.name, "Jamie")
})

test("form controls are exposed only while Customers is mounted", () => {
  assert.equal(runCustomerFormAction(patch()).status, "unavailable")
  const form = createCustomerForm(memory(), [])
  const dispose = registerCustomerForm(form)
  try {
    assert.equal(
      runCustomerFormAction(patch({ city: "Ottawa" })).status,
      "filled"
    )
    assert.equal(readCustomerForm()?.fields.city, "Ottawa")
  } finally {
    dispose()
  }
  assert.equal(readCustomerForm(), undefined)
})

test("voice action cannot combine page navigation and form submission", () => {
  assert.throws(() =>
    parseVoiceAgentReply({
      text: "",
      navigation: { destination: "customer" },
      customerForm: patch({}, true),
    })
  )
  assert.equal(
    parseVoiceAgentReply({
      text: "",
      navigation: null,
      customerForm: patch({ name: "Jamie" }),
    }).customerForm?.fields.name,
    "Jamie"
  )
})

test("dialog opens for assistant edits, stays open for errors, and closes after save", () => {
  const form = createCustomerForm(memory(), [])
  assert.equal(form.getSnapshot().dialogOpen, false)
  form.open()
  form.edit("name", "Jamie")
  form.close()
  assert.equal(form.getSnapshot().draft.name, "Jamie")
  form.apply(patch({}, true))
  assert.equal(form.getSnapshot().dialogOpen, true)
  form.apply(patch({ email: "jamie@example.com" }, true))
  assert.equal(form.getSnapshot().dialogOpen, false)
})

test("deleting seeded and added customers persists and accepts legacy saved rows", () => {
  const storage = memory()
  const seed = { id: "C001", name: "Seed", company: "", city: "", email: "seed@example.com" }
  const saved = { ...seed, id: "C002", name: "Saved", email: "saved@example.com" }
  storage.setItem("fieldwork:customers:v1", JSON.stringify([saved]))
  const form = createCustomerForm(storage, [seed])
  assert.equal(form.remove(seed.id), true)
  assert.deepEqual(createCustomerForm(storage, [seed]).getSnapshot().rows, [saved])
  assert.equal(form.remove(saved.id), true)
  assert.deepEqual(createCustomerForm(storage, [seed]).getSnapshot().rows, [])
  assert.equal(form.remove("missing"), false)
  assert.equal(form.apply(patch({ name: "New", email: "new@example.com" }, true)).status, "added")
  assert.equal(createCustomerForm(storage, [seed]).getSnapshot().rows.length, 1)
})

test("failed storage writes do not remove customers", () => {
  const seed = { id: "C001", name: "Seed", company: "", city: "", email: "seed@example.com" }
  const form = createCustomerForm({ getItem: () => null, setItem: () => { throw Error("blocked") } }, [seed])
  assert.equal(form.remove(seed.id), false)
  assert.deepEqual(form.getSnapshot().rows, [seed])
})
