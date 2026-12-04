import { StatusIcon } from "@/components/status-icon"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"
import {
  TraceCollapsible,
  TraceCollapsibleTrigger,
  TraceCollapsibleContent,
  TraceLine,
  TraceIcon,
  TraceTitle,
} from "@/components/ui/trace"

// Adapted from shadcn/ui's Tool example; input stays inspectable while running.
export function ToolDetails({
  title,
  input,
  output,
  error,
  running,
}: {
  title: string
  input: unknown
  output?: unknown
  error?: string
  running?: boolean
}) {
  const status = error ? "error" : running ? "running" : undefined
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={status}>
          <TraceIcon>
            <StatusIcon status={status} />
          </TraceIcon>
          <TraceTitle>{title}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <p className="mb-2 text-xs font-medium">Input</p>
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-48 overflow-auto">
            {JSON.stringify(input ?? {}, null, 2)}
          </CodeBlockContent>
        </CodeBlock>
        <p className="my-2 text-xs font-medium">{error ? "Error" : "Result"}</p>
        <CodeBlock size="sm" variant={error ? "destructive" : undefined}>
          <CodeBlockContent wrap className="max-h-64 overflow-auto">
            {error ??
              (output === undefined
                ? "Waiting for the tool result…"
                : JSON.stringify(output, null, 2))}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
