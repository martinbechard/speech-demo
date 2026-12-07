import { customerFieldsSchema, readCustomerForm } from "./customer-form"
import { z } from "zod"

export const pageContextSchema = z.object({
  title: z.string().max(300),
  path: z.string().max(2048),
  text: z.string().max(16000),
  capturedAt: z.string().max(40),
  customerForm: z.object({ fields: customerFieldsSchema }).optional(),
})
export type PageContext = z.infer<typeof pageContextSchema>

// Only the host-designated workspace is readable. Never include the assistant,
// hidden content, editable values, scripts, or unrelated document surfaces.
export function readPageContext(): PageContext {
  const root = document.querySelector("[data-assistant-page]")
  const pieces: string[] = []
  if (root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node: Node | null
    let length = 0
    while ((node = walker.nextNode()) && length < 16000) {
      const parent = node.parentElement
      if (
        !parent ||
        parent.closest(
          'script,style,noscript,input,textarea,select,[contenteditable],[hidden],[aria-hidden="true"],[data-assistant-private]'
        )
      )
        continue
      let visible = true
      for (
        let element: Element | null = parent;
        element;
        element = element.parentElement
      ) {
        const style = getComputedStyle(element)
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.visibility === "collapse"
        ) {
          visible = false
          break
        }
        if (element === root) break
      }
      const text = node.textContent?.trim()
      if (visible && text) {
        pieces.push(text)
        length += text.length + 1
      }
    }
  }
  return {
    title: document.title.slice(0, 300),
    path: (location.pathname + location.search).slice(0, 2048),
    text: pieces.join("\n").slice(0, 16000),
    capturedAt: new Date().toISOString(),
    ...(readCustomerForm() ? { customerForm: readCustomerForm() } : {}),
  }
}

export const liveContextSchema = z
  .object({
    page: pageContextSchema.pick({ title: true, path: true }),
    history: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          text: z.string().max(6000),
        })
      )
      .max(64),
  })
  .refine(
    (value) =>
      value.history.reduce((sum, item) => sum + item.text.length, 0) <= 6000
  )

export function buildLiveContext(
  page: PageContext,
  messages: { role: string; text: string }[]
) {
  let remaining = 6000
  const history: { role: "user" | "assistant"; text: string }[] = []
  for (const message of messages.slice(-64).reverse()) {
    if (remaining <= 0) break
    if (message.role !== "user" && message.role !== "assistant") continue
    const text = message.text.slice(-remaining)
    if (text) {
      history.unshift({ role: message.role, text })
      remaining -= text.length
    }
  }
  return { page: { title: page.title, path: page.path }, history }
}
