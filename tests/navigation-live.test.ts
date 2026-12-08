import assert from "node:assert/strict"
import test from "node:test"

// Opt-in: this exercises the configured service and makes billable model calls.
// It verifies reasoning/final action selection, not microphone delegation or page loading.
const enabled = process.env.RUN_LIVE_NAVIGATION_TESTS === "1"
const base = process.env.NAVIGATION_TEST_BASE_URL || "http://127.0.0.1:3100"
const destinations = [
  { id: "overview", label: "Overview", url: "/index.xhtml" },
  { id: "projects", label: "Projects", url: "/index.xhtml?view=projects" },
  { id: "customer", label: "Customer", url: "/customer.html" },
  { id: "team", label: "Team", url: "/index.xhtml?view=team" },
]
for (const [request, expected] of [
  ["Navigate to the team page", "team"],
  ["Navigate to the customer page", "customer"],
  ["Navigue à la page principale", "overview"],
  ["Try it again", "team"],
  ["Take me to the customer screen", "customer"],
  ["What is two plus two?", null],
  ["No, go to Customer instead", "customer"],
  ["Cancel that navigation", null],
  ["Open the payroll page", null],
]) {
  test(
    `real model navigation: ${request}`,
    { skip: !enabled, timeout: 90000 },
    async () => {
      const response = await fetch(`${base}/api/speech/agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(85000),
        body: JSON.stringify({
          model: process.env.NAVIGATION_TEST_MODEL || "openai/gpt-6.2-sol",
          ...(process.env.NAVIGATION_TEST_THINKING
            ? { reasoningEffort: process.env.NAVIGATION_TEST_THINKING }
            : {}),
          currentRequest: request,
          transcript: `user: Navigate to the team page\nassistant: Sure.\nuser: ${request}\nassistant: Okay.`,
          history:
            request === "Try it again"
              ? "user: Navigate to the team page\nassistant: Okay."
              : "user: Open Projects\nassistant: Heading to Projects.\nPrevious backend results: Navigation requested to projects.",
          page: "/index.xhtml?view=projects",
          pageContext: {
            title: "Projects",
            path: "/index.xhtml?view=projects",
            text: "Projects workspace",
            capturedAt: new Date().toISOString(),
          },
          destinations,
        }),
      })
      assert.equal(response.status, 200, await response.clone().text())
      const result = await response.json()
      if (expected === null) {
        assert.ok(
          result.navigation === null,
          "Historical navigation must not be replayed"
        )
        return
      }
      assert.ok(
        result.navigation,
        `Missing final navigation action: ${JSON.stringify(result)}`
      )
      assert.equal(result.navigation.destination, expected)
      assert.ok(
        !result.tools?.includes("navigate"),
        "Navigation must not use a tool"
      )
      assert.equal(result.text, "")
    }
  )
}
