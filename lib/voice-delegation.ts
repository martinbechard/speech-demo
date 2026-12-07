// Live delegation and transcript events may arrive in either order. Keep early
// requests until fresh user text exists, without executing restored history.
export function createVoiceDelegations(run: (id: string) => void) {
  let ready = false
  const pending = new Set<string>()
  const seen = new Set<string>()
  return {
    receive(id: string) {
      if (seen.has(id)) return
      seen.add(id)
      if (ready) run(id)
      else pending.add(id)
    },
    transcriptReady() {
      ready = true
      for (const id of pending) run(id)
      pending.clear()
    },
  }
}
