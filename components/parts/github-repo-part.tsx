import { type GithubRepoToolPart } from "@/tools"
import { ToolDetails } from "./tool-details"

export function GithubRepoPart({
  part,
  isStreaming,
}: {
  part: GithubRepoToolPart
  isStreaming: boolean
}) {
  const complete = part.state === "output-available"
  const output = complete ? part.output : undefined
  const error =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : !complete && !isStreaming
          ? "Lookup did not complete."
          : undefined
  const repo = part.input?.repo ?? "repository"
  return (
    <ToolDetails
      title={`${error ? "Failed to look up" : complete ? "Looked up" : "Looking up"} ${repo}`}
      input={part.input}
      output={output}
      error={error}
      running={!complete && isStreaming}
    />
  )
}
