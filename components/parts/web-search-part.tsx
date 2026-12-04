import { type WebSearchToolPart } from "@/tools"
import { ToolDetails } from "./tool-details"

export function WebSearchPart({
  part,
  isStreaming,
}: {
  part: WebSearchToolPart
  isStreaming: boolean
}) {
  const complete = part.state === "output-available"
  const error =
    part.state === "output-error"
      ? part.errorText
      : !complete && !isStreaming
        ? "Search did not complete."
        : undefined
  return (
    <ToolDetails
      title={
        error
          ? "Web search failed"
          : complete
            ? "Searched the web"
            : "Searching the web"
      }
      input={part.input}
      output={complete ? part.output : undefined}
      error={error}
      running={!complete && isStreaming}
    />
  )
}
