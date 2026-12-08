// A Live session has no response-finished event. Wait for quiet playback and
// captions, even when the acknowledgement finished before navigation was queued.
export function createVoiceHandoff(now: number) {
  let lastActivity = now
  return {
    activity(now: number) {
      lastActivity = now
    },
    snapshot(now: number) {
      return {
        quietForMs: Math.round(Math.max(0, now - lastActivity)),
        requiredQuietMs: 1800,
      }
    },
    ready(now: number, quiet = true) {
      if (!quiet) lastActivity = now
      return quiet && now - lastActivity >= 1800
    },
  }
}

export function setVoiceActive(storage: Storage, key: string, active: boolean) {
  if (active) storage.setItem(`${key}:live-active`, "true")
  else storage.removeItem(`${key}:live-active`)
}

// Consume before attempting reconnect so failed starts cannot create reload loops.
export function consumeVoiceActive(storage: Storage, key: string) {
  const active = storage.getItem(`${key}:live-active`) === "true"
  setVoiceActive(storage, key, false)
  return active
}
