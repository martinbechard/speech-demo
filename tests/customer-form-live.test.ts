import assert from "node:assert/strict"
import test from "node:test"
const enabled = process.env.RUN_LIVE_CUSTOMER_TESTS === "1"
const base = process.env.CUSTOMER_TEST_BASE_URL || "http://127.0.0.1:3100"
const pageContext = {
  title: "Customers",
  path: "/customer.html",
  text: "Add a customer. Name and email required.",
  capturedAt: new Date().toISOString(),
  customerForm: { fields: { name: "", company: "", city: "", email: "" } },
}
for (const [request, submit] of [
  [
    "Fill the customer form with Jamie Lane, company Sample Labs, city Ottawa, email jamie.lane@example.com. Do not save yet.",
    false,
  ],
  [
    "Add a customer named Jamie Lane at Sample Labs in Ottawa with email jamie.lane@example.com.",
    true,
  ],
] as const) {
  test(
    `real customer action: submit=${submit}`,
    { skip: !enabled, timeout: 90000 },
    async () => {
      const response = await fetch(`${base}/api/speech/agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai/gpt-6-luna",
          currentRequest: request,
          transcript: `user: ${request}`,
          page: "/customer.html",
          pageContext,
          destinations: [],
        }),
        signal: AbortSignal.timeout(85000),
      })
      assert.equal(response.status, 200, await response.clone().text())
      const result = await response.json()
      assert.equal(result.navigation, null)
      assert.equal(result.customerForm.submit, submit)
      assert.equal(result.customerForm.fields.name, "Jamie Lane")
      assert.equal(result.customerForm.fields.email, "jamie.lane@example.com")
    }
  )
}
