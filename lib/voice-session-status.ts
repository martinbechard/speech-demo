import type { ChatUIMessage } from "@/tools"

export type VoiceEndReason = "stopped" | "inactivity"

/** Emit one local status entry per started session, even if close events repeat. */
export function createVoiceSessionStatus() {
  let session: string | null = null
  return {
    started(id: string) {
      session = id
    },
    ended(reason: VoiceEndReason): ChatUIMessage | null {
      if (!session) return null
      const id = `voice-ended-${session}`
      session = null
      return {
        id,
        role: "assistant",
        parts: [{ type: "data-voiceEnded", data: { reason } }],
      }
    },
  }
}
