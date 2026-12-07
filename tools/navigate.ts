import { tool } from "ai"
import { z } from "zod"

export const destinationsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(80),
      label: z.string().max(120),
      url: z.string().max(2048),
    })
  )
  .max(30)

export function navigationTool(
  destinations: z.infer<typeof destinationsSchema> = []
) {
  return tool({
    description: `Call this tool when the current user request asks to go to, open, visit, or switch to a workspace page. Acknowledging the request does not navigate. Do not call it for historical requests. Use a destination ID from this host-provided list: ${JSON.stringify(destinations.map(({ id, label }) => ({ id, label })))}. If the list is empty, navigation is unavailable.`,
    inputSchema: z.object({
      destination: z
        .string()
        .describe("The exact destination ID from the available list"),
    }),
    outputSchema: z.object({ url: z.string(), status: z.literal("requested") }),
  })
}
