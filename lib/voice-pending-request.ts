// Keep a delegated request alive when captions arrive late. Reconcile against
// fresh text before applying effects; never require a second Live delegation.
export function createPendingVoiceRequest(
  run: (id: string, current: () => boolean) => Promise<boolean>,
  settleMs = 350,
  observe: (
    event: string,
    details: Record<string, string | number | boolean | null>
  ) => void = () => {}
) {
  const trace = (event: string) => {
    try {
      observe(event, {
        revision,
        delegationId: latest ?? null,
        running,
        stopped,
        settleMs,
      })
    } catch {
      /* Observers cannot affect requests. */
    }
  }
  let revision = 0
  let latest: string | undefined
  let running = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    if (stopped || running || !latest) {
      trace("request.wait")
      return
    }
    trace("request.scheduled")
    timer = setTimeout(() => {
      void execute()
    }, settleMs)
  }
  const execute = async () => {
    if (stopped || running || !latest) return
    const id = latest
    const started = revision
    running = true
    trace("request.execute")
    let hold = false
    try {
      hold = await run(id, () => !stopped && started === revision)
    } finally {
      running = false
      trace(
        started !== revision
          ? "request.reconcile"
          : hold
            ? "request.held"
            : "request.completed"
      )
      if (!stopped && started !== revision) schedule()
      else if (!hold) latest = undefined
    }
  }
  return {
    request(id: string) {
      latest = id
      revision++
      trace("request.received")
      schedule()
    },
    transcriptChanged() {
      revision++
      schedule()
    },
    complete() {
      trace("request.navigation-complete")
      latest = undefined
      clearTimeout(timer)
      revision++
    },
    cancel() {
      trace("request.cancelled")
      stopped = true
      latest = undefined
      revision++
      clearTimeout(timer)
    },
  }
}
