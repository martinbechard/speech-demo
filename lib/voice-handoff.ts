// A Live session has no response-finished event. Require observed response activity
// followed by quiet playback and captions, rather than navigating on tool completion.
export function createVoiceHandoff(now: number) {
  let lastActivity = now
  let responded = false
  return {
    activity(now: number) {
      responded = true
      lastActivity = now
    },
    ready(now: number) {
      return responded && now - lastActivity >= 1800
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
