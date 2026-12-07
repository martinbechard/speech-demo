import assert from "node:assert/strict"
import test from "node:test"
import { readPageContext } from "../lib/page-context"
import { getTools } from "../tools"
import { currentPagePathTool } from "../tools/get_current_page_path"

const options = { toolCallId: "path-test", messages: [], context: {} }

test("page path tool returns only the current path including the Faces view", async () => {
  const snapshot = {
    title: "Projects",
    path: "/index.xhtml?view=projects",
    text: "Full page content must not be returned",
    capturedAt: "now",
  }
  const tools = getTools("openai/gpt-4o", [], snapshot)
  assert.deepEqual(await tools.get_current_page_path.execute!({}, options), {
    path: "/index.xhtml?view=projects",
  })
  assert.deepEqual(
    await currentPagePathTool({ path: "/customer.html" }).execute!({}, options),
    {
      path: "/customer.html",
    }
  )
  assert.deepEqual(await currentPagePathTool().execute!({}, options), {
    error: "The host did not supply the current page path.",
  })
})

test("browser snapshot distinguishes query-based pages and excludes the fragment", () => {
  const names = ["document", "location"] as const
  const previous = names.map((name) =>
    Object.getOwnPropertyDescriptor(globalThis, name)
  )
  try {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        title: "Projects",
        querySelector: () => null,
      },
    })
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: {
        pathname: "/index.xhtml",
        search: "?view=projects",
        hash: "#private",
      },
    })
    assert.equal(readPageContext().path, "/index.xhtml?view=projects")
  } finally {
    names.forEach((name, i) => {
      const descriptor = previous[i]
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
})
