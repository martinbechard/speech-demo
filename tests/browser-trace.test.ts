import assert from "node:assert/strict"
import test from "node:test"
import { createBrowserTrace } from "../lib/browser-trace"

test("trace keeps a bounded ordered history across page loads and clear persists", () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
  const first = createBrowserTrace(storage, () => ({
    page: "/customer.html",
    pageId: "first",
    pageMs: 10,
  }))
  for (let i = 0; i < 605; i++)
    first.record("transcript", { text: "x".repeat(1000), index: i })
  assert.equal(first.events().length, 600)
  assert.equal(first.events()[0].sequence, 6)
  assert.equal(String(first.events()[0].details.text).length, 600)
  const second = createBrowserTrace(storage, () => ({
    page: "/index.xhtml",
    pageId: "second",
    pageMs: 5,
  }))
  second.record("page.loaded")
  assert.equal(second.events().at(-1)?.sequence, 606)
  assert.equal(second.events().at(-2)?.pageId, "first")
  assert.equal(second.events().at(-1)?.pageId, "second")
  first.restore() // A document restored from the back/forward cache sees newer pages.
  first.record("page.show")
  assert.equal(first.events().at(-2)?.pageId, "second")
  assert.equal(first.events().at(-1)?.sequence, 607)
  const copy = second.events()
  copy.length = 0
  assert.equal(second.events().length, 600)
  second.clear()
  assert.deepEqual(
    createBrowserTrace(storage, () => ({
      page: "",
      pageId: "third",
      pageMs: 0,
    })).events(),
    []
  )
})

test("blocked or corrupt trace storage does not affect the caller", () => {
  const trace = createBrowserTrace(
    {
      getItem: () => {
        throw Error("blocked")
      },
      setItem: () => {
        throw Error("blocked")
      },
    },
    () => ({ page: "/", pageId: "p", pageMs: 0 })
  )
  assert.doesNotThrow(() => trace.record("navigation.ready"))
  assert.equal(trace.events().length, 1)
  assert.doesNotThrow(() => trace.clear())
  const corrupt = createBrowserTrace(
    { getItem: () => "{invalid", setItem: () => {} },
    () => ({ page: "/", pageId: "p", pageMs: 0 })
  )
  assert.deepEqual(corrupt.events(), [])
})
