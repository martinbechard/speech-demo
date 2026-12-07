// Keep a delegated request alive when captions arrive late. Reconcile against
// fresh text before applying effects; never require a second Live delegation.
export function createPendingVoiceRequest(
  run: (id: string, current: () => boolean) => Promise<boolean>,
  settleMs = 350
) {
  let revision = 0
  let latest: string | undefined
  let running = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    if (stopped || running || !latest) return
    timer = setTimeout(() => {
      void execute()
    }, settleMs)
  }
  const execute = async () => {
    if (stopped || running || !latest) return
    const id = latest
    const started = revision
    running = true
    let hold = false
    try {
      hold = await run(id, () => !stopped && started === revision)
    } finally {
      running = false
      if (!stopped && started !== revision) schedule()
      else if (!hold) latest = undefined
    }
  }
  return {
    request(id: string) {
      latest = id
      revision++
      schedule()
    },
    transcriptChanged() {
      revision++
      schedule()
    },
    complete() {
      latest = undefined
      clearTimeout(timer)
      revision++
    },
    cancel() {
      stopped = true
      latest = undefined
      revision++
      clearTimeout(timer)
    },
  }
}
