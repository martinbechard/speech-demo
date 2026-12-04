import { type InferUITools, type UIDataTypes, type UIMessage } from "ai"

import { readPageTool } from "./read_page"
import type { PageContext } from "@/lib/page-context"
import { navigationTool } from "./navigate"
import type { NavigationDestination } from "@/lib/chat-session"

import { askUser } from "./ask_user"
import { githubRepo } from "./github_repo"
import { getWebSearch } from "./web_search"

const baseTools = {
  github_repo: githubRepo,
  ask_user: askUser,
  navigate: navigationTool(),
  read_page: readPageTool(),
}

export function getTools(
  modelId: string,
  destinations: NavigationDestination[] = [],
  pageContext?: PageContext
) {
  const tools = {
    ...baseTools,
    navigate: navigationTool(destinations),
    read_page: readPageTool(pageContext),
  }
  const webSearch = getWebSearch(modelId)
  return webSearch ? { ...tools, web_search: webSearch } : tools
}

export type ChatUIMessage = UIMessage<
  {
    // Milliseconds per reasoning part, keyed by its index in the message.
    reasoningDurations?: Record<number, number>
    costEvents?: Record<string, { connection: string; usd: number }>
  },
  UIDataTypes,
  InferUITools<typeof baseTools> & {
    web_search: {
      input: { query?: string }
      output: unknown
    }
  }
>

export type ChatMessagePart = ChatUIMessage["parts"][number]

export type TextMessagePart = Extract<ChatMessagePart, { type: "text" }>

export type ReasoningMessagePart = Extract<
  ChatMessagePart,
  { type: "reasoning" }
>

export type SourceUrlPart = Extract<ChatMessagePart, { type: "source-url" }>

export type GithubRepoToolPart = Extract<
  ChatMessagePart,
  { type: "tool-github_repo" }
>

export type AskUserToolPart = Extract<
  ChatMessagePart,
  { type: "tool-ask_user" }
>

export type WebSearchToolPart = Extract<
  ChatMessagePart,
  { type: "tool-web_search" }
>
