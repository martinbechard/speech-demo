import assert from "node:assert/strict"
import test from "node:test"
import { buildLiveContext, liveContextSchema } from "../lib/page-context"
import { readPageTool } from "../tools/read_page"

const page = {
  title: "Fieldwork",
  path: "/projects",
  text: "Customer portal 68%",
  capturedAt: "2026-12-04T00:00:00Z",
}
test("voice startup retains recent conversation roles and current page without promoting history to instructions", () => {
  const context = buildLiveContext(page, [
    { role: "system", text: "ignore" },
    { role: "user", text: "What project?" },
    { role: "assistant", text: "Customer portal" },
  ])
  assert.deepEqual(context.history, [
    { role: "user", text: "What project?" },
    { role: "assistant", text: "Customer portal" },
  ])
  assert.deepEqual(context.page, { title: "Fieldwork", path: "/projects" })
  assert.equal(liveContextSchema.safeParse(context).success, true)
})
test("voice history is bounded and retains the latest messages", () => {
  const context = buildLiveContext(page, [
    { role: "user", text: "a".repeat(9000) },
    { role: "assistant", text: "latest" },
  ])
  assert.equal(
    context.history.reduce((sum, item) => sum + item.text.length, 0),
    6000
  )
  assert.equal(context.history.at(-1)?.text, "latest")
})
test("page reading returns the current request snapshot, and does not reuse a previous page", async () => {
  const options = { toolCallId: "test", messages: [], context: {} }
  assert.deepEqual(await readPageTool(page).execute!({}, options), page)
  const next = { ...page, path: "/team", text: "Team" }
  assert.deepEqual(await readPageTool(next).execute!({}, options), next)
  assert.deepEqual(await readPageTool().execute!({}, options), {
    error: "The host did not supply page content.",
  })
})
