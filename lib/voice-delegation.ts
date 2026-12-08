// Live delegation and transcript events may arrive in either order. Keep early
// requests until fresh user text exists, without executing restored history.
export function createVoiceDelegations(
  run: (id: string) => void,
  observe: (
    event: string,
    details: Record<string, string | number | boolean | null>
  ) => void = () => {}
) {
  const trace = (event: string, id: string) => {
    try {
      observe(event, { delegationId: id })
    } catch {
      /* Diagnostics cannot affect delegation. */
    }
  }
  let ready = false
  const pending = new Set<string>()
  const seen = new Set<string>()
  return {
    receive(id: string) {
      if (seen.has(id)) {
        trace("delegation.duplicate-ignored", id)
        return
      }
      seen.add(id)
      if (ready) run(id)
      else {
        pending.add(id)
        trace("delegation.waiting-for-transcript", id)
      }
    },
    transcriptReady() {
      ready = true
      for (const id of pending) run(id)
      pending.clear()
    },
  }
}
