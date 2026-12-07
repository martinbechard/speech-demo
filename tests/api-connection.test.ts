// AI attribution: Generated with AI assistance.
// Responsibility: Verify persisted route settings and URL trust boundaries.
// Design: public/design.html#api-routing
import assert from "node:assert/strict"
import test from "node:test"
import { normalizeNodeOrigin, readApiConnection } from "../lib/api-connection"

test("route defaults to same origin and restores a shared persisted Node choice", () => {
  const page = "http://127.0.0.1:3200"
  assert.deepEqual(readApiConnection({ getItem: () => null }, "chat", page), {
    mode: "quarkus",
    nodeOrigin: "http://127.0.0.1:3100",
  })
  assert.deepEqual(
    readApiConnection(
      {
        getItem: (key) => {
          assert.equal(key, "chat:api-connection")
          return JSON.stringify({
            mode: "node",
            nodeOrigin: "https://AI.example:443/",
          })
        },
      },
      "chat",
      page
    ),
    { mode: "node", nodeOrigin: "https://ai.example" }
  )
})

test("bad or unavailable browser storage preserves a usable same-origin default", () => {
  for (const stored of [
    "{",
    "null",
    "{}",
    '{"mode":"unknown"}',
    JSON.stringify({ mode: "node", nodeOrigin: "javascript:alert(1)" }),
    JSON.stringify({ mode: "node", nodeOrigin: "http://ai.example" }),
  ]) {
    assert.equal(
      readApiConnection(
        { getItem: () => stored },
        "chat",
        "https://app.example"
      ).mode,
      "quarkus"
    )
  }
  assert.equal(
    readApiConnection(
      {
        getItem: () => {
          throw new Error("blocked")
        },
      },
      "chat",
      "https://app.example"
    ).mode,
    "quarkus"
  )
})

test("direct mode accepts only a server origin and prevents mixed-content requests", () => {
  assert.equal(
    normalizeNodeOrigin(" http://localhost:3100/ ", "http://localhost:3200"),
    "http://localhost:3100"
  )
  for (const url of [
    "/api",
    "javascript:alert(1)",
    "ftp://server",
    "https://user:secret@server",
    "https://server/api",
    "https://server?key=secret",
    "https://server#fragment",
  ]) {
    assert.throws(() => normalizeNodeOrigin(url, "http://localhost:3200"))
  }
  assert.throws(
    () => normalizeNodeOrigin("http://ai.example", "https://app.example"),
    /HTTPS/
  )
})
