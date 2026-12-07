import type {
  CustomerFormAction,
  CustomerFormResult,
} from "@/lib/customer-form"
import { type InferUITools, type UIMessage } from "ai"

import { readPageTool } from "./read_page"
import { currentPagePathTool } from "./get_current_page_path"
import type { PageContext } from "@/lib/page-context"
import { navigationTool } from "./navigate"
import type { NavigationDestination } from "@/lib/chat-session"

import { askUser } from "./ask_user"
import { getWebSearch } from "./web_search"

const baseTools = {
  ask_user: askUser,
  navigate: navigationTool(),
  read_page: readPageTool(),
  get_current_page_path: currentPagePathTool(),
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
    get_current_page_path: currentPagePathTool(pageContext),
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
  {
    voiceEnded: { reason: "stopped" | "inactivity" }
    customerAction: { message: string }
  },
  InferUITools<typeof baseTools> & {
    customer_form: { input: CustomerFormAction; output: CustomerFormResult }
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

export type AskUserToolPart = Extract<
  ChatMessagePart,
  { type: "tool-ask_user" }
>

export type WebSearchToolPart = Extract<
  ChatMessagePart,
  { type: "tool-web_search" }
>
