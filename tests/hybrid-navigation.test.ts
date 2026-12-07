// AI attribution: Generated with AI assistance.
// Responsibility: Verify assistant handoffs between approved React and Faces routes.
import assert from "node:assert/strict"
import test from "node:test"
import {
  HYBRID_DESTINATIONS,
  navigateHybridPage,
} from "../lib/hybrid-navigation"
import { resolveDestination } from "../lib/chat-session"

test("the assistant can hand off from Faces to Customer and back on the same origin", () => {
  const visited: string[] = []
  const location = {
    origin: "http://127.0.0.1:3200",
    assign: (url: string) => {
      visited.push(url)
    },
  }
  for (const id of ["customer", "overview", "projects"]) {
    navigateHybridPage(
      resolveDestination(id, HYBRID_DESTINATIONS, location.origin),
      location
    )
  }
  assert.deepEqual(visited, [
    "http://127.0.0.1:3200/customer.html",
    "http://127.0.0.1:3200/index.xhtml",
    "http://127.0.0.1:3200/index.xhtml?view=projects",
  ])
})

test("the handoff rejects other ports, unknown routes, and injected query parameters", () => {
  const location = {
    origin: "http://127.0.0.1:3200",
    assign: () => assert.fail("must not navigate"),
  }
  for (const url of [
    "http://127.0.0.1:3100/customer.html",
    "https://example.com/customer.html",
    "/missing",
    "/customer.html?redirect=https://example.com",
    "javascript:alert(1)",
  ]) {
    assert.throws(() => navigateHybridPage(url, location), /not available/)
  }
})
