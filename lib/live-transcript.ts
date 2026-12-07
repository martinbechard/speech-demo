export type VoiceFragment = {
  session: string
  speaker: "user" | "assistant"
  delta: string
  start: number
  end: number
}

// Live has no turn IDs. Group by speaker and pauses on the audio timeline,
// rather than network arrival gaps, which can reflect delayed delivery.
export function groupVoiceTranscript(fragments: VoiceFragment[]) {
  const sessions = [...new Set(fragments.map((part) => part.session))]
  const turns: {
    id: string
    role: "user" | "assistant"
    text: string
    start: number
    end: number
    session: string
  }[] = []
  for (const session of sessions) {
    const ordered = fragments
      .filter((part) => part.session === session)
      .sort((a, b) => a.start - b.start)
    for (const part of ordered) {
      const previous = turns.findLast(
        (turn) => turn.session === session && turn.role === part.speaker
      )
      // A completed reply between fragments marks a new exchange. Overlapping
      // backchannels must not split the sentence that was still being spoken.
      const interveningReply =
        previous &&
        turns.some(
          (turn) =>
            turn.session === session &&
            turn.role !== part.speaker &&
            turn.start >= previous.end &&
            turn.end <= part.start
        )
      if (
        previous &&
        previous.session === session &&
        previous.role === part.speaker &&
        !interveningReply &&
        part.start - previous.end < 1500
      ) {
        previous.text += part.delta
        previous.end = Math.max(previous.end, part.end)
      } else {
        turns.push({
          id: `voice-${session}-${part.speaker}-${part.start}`,
          role: part.speaker,
          text: part.delta,
          start: part.start,
          end: part.end,
          session,
        })
      }
    }
  }
  return turns
}
