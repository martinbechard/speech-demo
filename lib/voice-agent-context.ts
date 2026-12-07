import { groupVoiceTranscript, type VoiceFragment } from "./live-transcript"

// Keep the active request explicit: the newest caption may be an assistant
// acknowledgement, and the rendered timeline already includes live captions.
export function buildVoiceAgentContext(
  fragments: VoiceFragment[],
  messages: { id?: string; role: string; text: string }[],
  outcomes: string[],
  currentRequestStart?: number
) {
  const turns = groupVoiceTranscript(fragments)
  const liveIds = new Set(turns.map((turn) => turn.id))
  return {
    currentRequest: (currentRequestStart === undefined
      ? turns.findLast((turn) => turn.role === "user")?.text || ""
      : turns
          .filter(
            (turn) => turn.role === "user" && turn.start >= currentRequestStart
          )
          .map((turn) => turn.text)
          .join(" ")
    ).slice(-6000),
    transcript: turns
      .map((turn) => `${turn.role}: ${turn.text}`)
      .join("\n")
      .slice(-60000),
    history: (
      messages
        .filter((message) => !message.id || !liveIds.has(message.id))
        .map((message) => `${message.role}: ${message.text}`)
        .join("\n") +
      "\nPrevious backend results (context only; do not repeat actions):\n" +
      outcomes.join("\n")
    ).slice(-30000),
  }
}
