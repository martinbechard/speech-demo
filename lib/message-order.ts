// Remember first appearance so streaming updates and voice-to-text transfers
// keep their position. IDs survive moving between the two message sources.
export function createMessageOrder() {
  const positions = new Map<string, number>()
  return {
    observe(messages: { id: string }[]) {
      for (const message of messages) {
        if (!positions.has(message.id))
          positions.set(message.id, positions.size)
      }
    },
    merge<T extends { id: string }>(...sources: T[][]): T[] {
      const unique = new Map(
        sources.flat().map((message) => [message.id, message])
      )
      for (const id of unique.keys()) {
        if (!positions.has(id)) positions.set(id, positions.size)
      }
      return [...unique.values()].sort(
        (a, b) => positions.get(a.id)! - positions.get(b.id)!
      )
    },
  }
}
