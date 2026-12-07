"use client"

// AI attribution: Modified with AI assistance.
// Responsibility: Manage text and voice conversation state across workspace pages.
// Design: public/design.html#api-routing
import * as React from "react"
import { runCustomerFormAction } from "@/lib/customer-form"
import { useApiBase } from "@/lib/api-context"
import { useChat } from "@ai-sdk/react"
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai"

import {
  readSession,
  saveSession,
  resolveDestination,
  type NavigationOptions,
} from "@/lib/chat-session"

import { createMessageOrder } from "@/lib/message-order"
import { useCosts } from "@/lib/cost-context"
import { readPageContext } from "@/lib/page-context"
import { type ChatModel } from "@/lib/models"
import { type ChatUIMessage } from "@/tools"
import { ChatMessage } from "@/components/chat-message"
import { groupVoiceTranscript, type VoiceFragment } from "@/lib/live-transcript"
import { LiveConversation } from "@/components/live-conversation"
import { useVoiceProvider } from "@/lib/voice-settings"
import { PromptForm } from "@/components/prompt-form"
import { QuestionCard } from "@/components/question-card"
import { StatusIcon } from "@/components/status-icon"
import { Suggestions } from "@/components/suggestions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Message, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Trace, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"

/** Render and persist the conversation using the selected API route. */
export function Chat({
  models,
  active = true,
  navigation,
  storageKey,
}: {
  models: ChatModel[]
  active?: boolean
  navigation?: NavigationOptions
  storageKey: string
}) {
  const costs = useCosts()
  const apiBase = useApiBase()
  const transport = React.useMemo(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: `${apiBase}/api/chat`,
        credentials: "same-origin",
      }),
    [apiBase]
  )
  const voiceProvider = useVoiceProvider()
  const [voiceRunning, setVoiceRunning] = React.useState(false)
  const [messageOrder] = React.useState(createMessageOrder)
  const [voiceFragments, setVoiceFragments] = React.useState<VoiceFragment[]>(
    []
  )
  const onVoiceFragment = React.useCallback(
    (fragment: VoiceFragment) => {
      setVoiceFragments((current) => {
        const next = [...current, fragment]
        messageOrder.observe(groupVoiceTranscript(next))
        return next
      })
    },
    [messageOrder]
  )
  const voiceTurns = groupVoiceTranscript(voiceFragments)
  const [initial] = React.useState(() => {
    try {
      return readSession(sessionStorage, storageKey)
    } catch {
      return { messages: [], model: "" }
    }
  })
  const [model, setModel] = React.useState(initial.model || models[0]?.id || "")
  const pendingNavigation = React.useRef<{ id: string; url: string } | null>(
    null
  )
  const [navigationError, setNavigationError] = React.useState("")

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    status,
    stop,
    error,
    addToolOutput,
  } = useChat<ChatUIMessage>({
    transport,
    messages: initial.messages,
    // Navigation waits for the current stream to finish, then leaves the page.
    sendAutomaticallyWhen: (options) =>
      !options.messages
        .at(-1)
        ?.parts.some((part) => part.type === "tool-navigate") &&
      lastAssistantMessageIsCompleteWithToolCalls(options),
    onToolCall: ({ toolCall }) => {
      if (!toolCall.dynamic && toolCall.toolName === "customer_form") {
        try {
          void addToolOutput({
            tool: "customer_form",
            toolCallId: toolCall.toolCallId,
            output: runCustomerFormAction(toolCall.input),
          })
        } catch (error) {
          void addToolOutput({
            tool: "customer_form",
            toolCallId: toolCall.toolCallId,
            state: "output-error",
            errorText:
              error instanceof Error
                ? error.message
                : "Customer form action failed.",
          })
        }
        return
      }
      if (toolCall.dynamic || toolCall.toolName !== "navigate") return
      try {
        if (!navigation)
          throw new Error("Navigation is not configured by this host.")
        if (pendingNavigation.current)
          throw new Error("A navigation request is already pending.")
        const url = resolveDestination(
          toolCall.input.destination,
          navigation.destinations,
          location.origin
        )
        pendingNavigation.current = { id: toolCall.toolCallId, url }
        setNavigationError("")
        void addToolOutput({
          tool: "navigate",
          toolCallId: toolCall.toolCallId,
          output: { url, status: "requested" },
        })
      } catch (error) {
        void addToolOutput({
          tool: "navigate",
          toolCallId: toolCall.toolCallId,
          state: "output-error",
          errorText:
            error instanceof Error ? error.message : "Navigation failed.",
        })
      }
    },
  })

  // A route change ends the old stream; it never replays a request on another server.
  React.useEffect(
    () => () => {
      void stop()
    },
    [apiBase, stop]
  )

  const onVoiceEnded = React.useCallback(
    (message: ChatUIMessage) => {
      messageOrder.observe([message])
      setMessages((current) => messageOrder.merge(current, [message]))
    },
    [messageOrder, setMessages]
  )

  const timeline = messageOrder.merge<ChatUIMessage>(
    messages,
    voiceTurns.map((turn) => ({
      id: turn.id,
      role: turn.role,
      parts: [{ type: "text", text: turn.text }],
    }))
  )

  React.useEffect(() => {
    if (voiceProvider === "live" || voiceTurns.length === 0) return
    setMessages((current) =>
      messageOrder.merge<ChatUIMessage>(
        current,
        voiceTurns.map((turn) => ({
          id: turn.id,
          role: turn.role,
          parts: [{ type: "text" as const, text: turn.text }],
        }))
      )
    )
    setVoiceFragments([])
  }, [voiceProvider, voiceTurns, setMessages, messageOrder])

  React.useEffect(() => {
    for (const message of messages)
      for (const [id, cost] of Object.entries(
        message.metadata?.costEvents ?? {}
      )) {
        costs.record(cost.connection, id, "Assistant reply", cost.usd)
      }
  }, [messages, costs.record])

  const latestSession = React.useRef({ messages, model })
  latestSession.current = { messages: timeline, model }
  React.useEffect(() => {
    try {
      saveSession(sessionStorage, storageKey, { messages: timeline, model })
    } catch {
      /* Storage may be unavailable. */
    }
  }, [timeline, model, storageKey])
  React.useEffect(() => {
    const save = () => {
      try {
        saveSession(sessionStorage, storageKey, latestSession.current)
      } catch {
        /* Keep in-memory chat usable. */
      }
    }
    window.addEventListener("pagehide", save)
    return () => window.removeEventListener("pagehide", save)
  }, [storageKey])
  React.useEffect(() => {
    const pending = pendingNavigation.current
    if (!pending || status === "streaming" || status === "submitted") return
    const part = messages
      .flatMap((message) => message.parts)
      .find(
        (part) =>
          part.type === "tool-navigate" && part.toolCallId === pending.id
      )
    if (!part || !("state" in part) || part.state !== "output-available") return
    pendingNavigation.current = null
    const navigate = async () => {
      try {
        if (
          !saveSession(sessionStorage, storageKey, {
            messages: timeline,
            model,
          })
        )
          throw new Error(
            "Could not save this conversation. Navigation was cancelled."
          )
        await navigation?.onNavigate(pending.url)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Navigation failed."
        setNavigationError(message)
        void addToolOutput({
          tool: "navigate",
          toolCallId: pending.id,
          state: "output-error",
          errorText: message,
        })
      }
    }
    void navigate()
  }, [messages, timeline, model, status, navigation, storageKey, addToolOutput])

  const resolvedModel = models.some((m) => m.id === model)
    ? model
    : (models[0]?.id ?? "")

  const isBusy = status === "submitted" || status === "streaming"

  const lastMessage = messages.at(-1)
  const pendingQuestion =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.find(
          (part): part is Extract<typeof part, { type: "tool-ask_user" }> =>
            part.type === "tool-ask_user" &&
            (part.state === "input-streaming" ||
              part.state === "input-available")
        )
      : undefined

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col">
      {messages.length === 0 &&
      voiceTurns.length === 0 &&
      voiceProvider !== "live" ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>What can I help with?</EmptyTitle>
              <EmptyDescription>
                Ask a question, read the current page, or navigate the
                workspace.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Suggestions
                onSelect={(prompt) =>
                  sendMessage(
                    { text: prompt },
                    {
                      body: {
                        model: resolvedModel,
                        destinations: navigation?.destinations ?? [],
                        pageContext: readPageContext(),
                        costConnection: costs.current(),
                        voiceHistory: voiceTurns
                          .map((turn) => `${turn.role}: ${turn.text}`)
                          .join("\n")
                          .slice(-30000),
                      },
                    }
                  )
                }
              />
            </EmptyContent>
          </Empty>
        </div>
      ) : (
        <MessageScrollerProvider>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport>
              <MessageScrollerContent className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-4">
                {timeline.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={
                      message.id ===
                      timeline.findLast((item) => item.role === "user")?.id
                    }
                  >
                    <ChatMessage
                      message={message}
                      isStreaming={isBusy && message.id === lastMessage?.id}
                      onRetry={
                        !isBusy && message.id === lastMessage?.id
                          ? () =>
                              regenerate({
                                messageId: message.id,
                                body: {
                                  model: resolvedModel,
                                  destinations: navigation?.destinations ?? [],
                                  pageContext: readPageContext(),
                                  costConnection: costs.current(),
                                  voiceHistory: voiceTurns
                                    .map((turn) => `${turn.role}: ${turn.text}`)
                                    .join("\n")
                                    .slice(-30000),
                                },
                              })
                          : undefined
                      }
                    />
                  </MessageScrollerItem>
                ))}
                {status === "submitted" && (
                  <MessageScrollerItem messageId="thinking">
                    <Message>
                      <MessageContent>
                        <Trace>
                          <TraceLine status="running">
                            <TraceIcon>
                              <StatusIcon status="running" />
                            </TraceIcon>
                            <TraceTitle>Thinking</TraceTitle>
                          </TraceLine>
                        </Trace>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                )}
              </MessageScrollerContent>
              {pendingQuestion && (
                <QuestionCard
                  part={pendingQuestion}
                  onAnswer={(toolCallId, answer) =>
                    addToolOutput({
                      tool: "ask_user",
                      toolCallId,
                      output: answer,
                      options: {
                        body: {
                          model: resolvedModel,
                          destinations: navigation?.destinations ?? [],
                          pageContext: readPageContext(),
                          costConnection: costs.current(),
                          voiceHistory: voiceTurns
                            .map((turn) => `${turn.role}: ${turn.text}`)
                            .join("\n")
                            .slice(-30000),
                        },
                      },
                    })
                  }
                />
              )}
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      <div className="mx-auto flex w-full max-w-2xl shrink-0 flex-col gap-2 px-4 pb-4">
        {navigationError && (
          <Alert variant="destructive">
            <AlertTitle>Navigation failed</AlertTitle>
            <AlertDescription>{navigationError}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertTitle>Request failed</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
        <div>
          <PromptForm
            storageKey={storageKey}
            active={active}
            voiceRunning={voiceRunning}
            voiceControl={
              voiceProvider === "live"
                ? (dictating) => (
                    <LiveConversation
                      storageKey={storageKey}
                      active={active}
                      disabled={dictating}
                      onRunningChange={setVoiceRunning}
                      onFragment={onVoiceFragment}
                      onEnded={onVoiceEnded}
                      onActionResult={onVoiceEnded}
                      navigation={navigation}
                      model={resolvedModel}
                      historyMessages={timeline.map((message) => ({
                        id: message.id,
                        role: message.role,
                        text: message.parts
                          .filter((part) => part.type === "text")
                          .map((part) => part.text)
                          .join(""),
                      }))}
                      history={timeline
                        .map(
                          (message) =>
                            `${message.role}: ${message.parts
                              .filter((part) => part.type === "text")
                              .map((part) => part.text)
                              .join("")}`
                        )
                        .join("\n")}
                    />
                  )
                : undefined
            }
            models={models}
            model={resolvedModel}
            onModelChange={setModel}
            isBusy={isBusy}
            onSubmit={(text) =>
              sendMessage(
                { text },
                {
                  body: {
                    model: resolvedModel,
                    destinations: navigation?.destinations ?? [],
                    pageContext: readPageContext(),
                    costConnection: costs.current(),
                    voiceHistory: voiceTurns
                      .map((turn) => `${turn.role}: ${turn.text}`)
                      .join("\n")
                      .slice(-30000),
                  },
                }
              )
            }
            onStop={() => stop()}
          />
        </div>
      </div>
    </div>
  )
}
