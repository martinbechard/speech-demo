import { openai } from "@ai-sdk/openai"

export function getWebSearch(modelId: string) {
  return modelId.startsWith("openai/") ? openai.tools.webSearch() : undefined
}
