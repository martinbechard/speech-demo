// AI attribution: Generated with AI assistance.
// Responsibility: Keep composer state synchronized with tab-scoped draft storage.
import { useCallback, useEffect, useState } from "react"
import { readDraft, saveDraft } from "@/lib/chat-draft"

function restore(chatKey: string) {
  try {
    return readDraft(window.sessionStorage, chatKey)
  } catch {
    return ""
  }
}

/** Preserve edits immediately and reload saved text when a cached page becomes active again. */
export function useChatDraft(chatKey: string) {
  const [input, setInput] = useState(() => restore(chatKey))
  const update = useCallback(
    (text: string) => {
      setInput(text)
      try {
        saveDraft(window.sessionStorage, chatKey, text)
      } catch {
        // Browser policy can deny access to sessionStorage itself; typing still works.
      }
    },
    [chatKey]
  )
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setInput(restore(chatKey))
    }
    window.addEventListener("pageshow", onPageShow)
    return () => window.removeEventListener("pageshow", onPageShow)
  }, [chatKey])
  return [input, update] as const
}
