import type { ChatUIMessage } from "@/tools"

export type ChatSession = { messages: ChatUIMessage[]; model: string }

export function readSession(
  storage: Pick<Storage, "getItem">,
  key: string
): ChatSession {
  try {
    const data = JSON.parse(storage.getItem(key) ?? "null")
    if (
      data?.version !== 1 ||
      !Array.isArray(data.messages) ||
      typeof data.model !== "string"
    )
      return { messages: [], model: "" }
    if (
      !data.messages.every(
        (m: ChatUIMessage) =>
          typeof m?.id === "string" &&
          ["user", "assistant", "system"].includes(m.role) &&
          Array.isArray(m.parts) &&
          m.parts.every((p) => p && typeof p.type === "string")
      )
    )
      return { messages: [], model: "" }
    // Reloading cannot resume a tool or stream. Never replay saved navigation.
    const messages = data.messages.map((message: ChatUIMessage) => ({
      ...message,
      parts: message.parts.flatMap((part) => {
        if (part.type.startsWith("tool-") && "state" in part) {
          if (part.state === "input-streaming") return []
          if (part.state === "input-available" && part.type !== "tool-ask_user")
            return [
              {
                ...part,
                state: "output-error" as const,
                errorText:
                  "Interrupted by page navigation. Ask again to retry.",
              },
            ]
        }
        return [part]
      }),
    })) as ChatUIMessage[]
    return { messages, model: data.model }
  } catch {
    return { messages: [], model: "" }
  }
}

export function saveSession(
  storage: Pick<Storage, "setItem">,
  key: string,
  session: ChatSession
) {
  try {
    storage.setItem(key, JSON.stringify({ version: 1, ...session }))
    return true
  } catch {
    return false
  }
}

export type NavigationDestination = { id: string; label: string; url: string }
export type NavigationOptions = {
  destinations: NavigationDestination[]
  onNavigate: (url: string) => void | Promise<void>
}

export function resolveDestination(
  id: string,
  destinations: NavigationDestination[],
  origin: string
) {
  const destination = destinations.find((item) => item.id === id)
  if (!destination) throw new Error("This destination is not available.")
  const url = new URL(destination.url, origin)
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol))
    throw new Error("Navigation is limited to pages on this site.")
  return url.href
}
