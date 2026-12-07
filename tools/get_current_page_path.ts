import { tool } from "ai"
import { z } from "zod"
import type { PageContext } from "@/lib/page-context"

export function currentPagePathTool(snapshot?: Pick<PageContext, "path">) {
  return tool({
    description:
      "Get the current workspace page path, including its query string, captured at the start of this request. Use this to check which page the user is on without reading page content. Use it when the user asks about their current location.",
    inputSchema: z.object({}),
    outputSchema: z.union([
      z.object({ path: z.string() }),
      z.object({ error: z.string() }),
    ]),
    execute: async () =>
      snapshot
        ? { path: snapshot.path }
        : { error: "The host did not supply the current page path." },
  })
}
