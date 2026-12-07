import { z } from "zod"
import { customerFormActionSchema } from "./customer-form"

const common = {
  costUsd: z.number().nonnegative().optional(),
  tools: z.array(z.string()).optional(),
}
const replySchema = z.union([
  z
    .object({
      ...common,
      text: z.string(),
      customerForm: customerFormActionSchema.nullable().optional(),
      navigation: z
        .object({ destination: z.string().min(1) })
        .strict()
        .nullable(),
    })
    .strict(),
  // The deferred Node implementation still returns the older shape.
  z
    .object({
      ...common,
      text: z.string().optional(),
      destination: z.string().min(1).optional(),
    })
    .strict(),
])

export function parseVoiceAgentReply(value: unknown) {
  const reply = replySchema.parse(value)
  if ("navigation" in reply && reply.navigation && reply.customerForm)
    throw new Error("Cannot navigate and update a form in the same reply.")
  return {
    text: reply.text || "",
    costUsd: reply.costUsd,
    customerForm: "customerForm" in reply ? reply.customerForm : undefined,
    destination:
      "navigation" in reply ? reply.navigation?.destination : reply.destination,
  }
}

// A newer utterance invalidates both in-flight results and queued navigation.
export function createVoiceRequestVersion() {
  let version = 0
  return {
    advance: () => ++version,
    current: (candidate: number) => candidate === version,
  }
}
