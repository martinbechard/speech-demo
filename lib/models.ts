// OpenAI models available through the server's OPENAI_API_KEY.
export const MODELS = [
  { id: "openai/gpt-6-luna", name: "Luna 6" },
  { id: "openai/gpt-6.2-sol", name: "Sol 6.2" },
  { id: "openai/gpt-6-astra", name: "Astra 6" },
]

export const DEFAULT_MODEL = MODELS[0].id

export interface ChatModel {
  id: string
  name: string
}

export function isModelAllowed(id: string) {
  return MODELS.some((model) => model.id === id)
}
