import { DEFAULT_MODEL, isModelAllowed } from "./models"

export const THINKING_LEVELS = ["default", "low", "medium", "high"] as const
export type ThinkingLevel = (typeof THINKING_LEVELS)[number]
export type DelegationSettings = { model: string; thinking: ThinkingLevel }
export const DEFAULT_DELEGATION: DelegationSettings = {
  model: "chat",
  thinking: "default",
}

export function readDelegationSettings(
  storage: Pick<Storage, "getItem">,
  key: string
): DelegationSettings {
  try {
    const value = JSON.parse(storage.getItem(`${key}:delegation`) || "null")
    if (
      value &&
      (value.model === "chat" || isModelAllowed(value.model)) &&
      THINKING_LEVELS.includes(value.thinking)
    )
      return { model: value.model, thinking: value.thinking }
  } catch {
    /* Use the existing chat-model behavior when preferences are unavailable. */
  }
  return { ...DEFAULT_DELEGATION }
}
export function resolveDelegationSettings(
  settings: DelegationSettings,
  chatModel: string
) {
  const selected = settings.model === "chat" ? chatModel : settings.model
  return {
    model: isModelAllowed(selected) ? selected : DEFAULT_MODEL,
    reasoningEffort:
      settings.thinking === "default" ? undefined : settings.thinking,
  }
}
