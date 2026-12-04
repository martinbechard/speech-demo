// Only transcript activity refreshes this deadline; usage and tool events do not.
export function createInactivityTimer(seconds: number, onIdle: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  return {
    cancel,
    touch() {
      cancel()
      if (seconds > 0) timer = setTimeout(onIdle, seconds * 1000)
    },
  }
}
